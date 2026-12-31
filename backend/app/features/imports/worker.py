import asyncio
import csv
import io
import os
import signal
from typing import Any
from uuid import uuid4
from motor.motor_asyncio import AsyncIOMotorClientSession
from app.core.config import settings
from app.core.database import run_transaction
from app.features.imports.csv_contract import validate_row
from app.features.imports.repository import ImportErrorRepository, ImportJobRepository
from app.features.orders.repository import OrderRepository
from app.shared.errors import LeaseLostError
from app.shared.file_storage import get_file_storage
from app.shared.ids import to_object_id


class ImportWorker:
    def __init__(self, worker_id: str | None = None):
        self.worker_id = worker_id or f"worker_{os.getpid()}_{uuid4().hex[:8]}"
        self.job_repo = ImportJobRepository()
        self.error_repo = ImportErrorRepository()
        self.order_repo = OrderRepository()
        self.storage = get_file_storage()
        self.is_running = True
        self.current_job_id = None

    def handle_sigterm(self, *_):
        self.is_running = False

    async def run(self, install_signal_handlers: bool = False):
        # Only register OS signal handlers when running as a standalone worker process.
        # When running inside FastAPI/Uvicorn lifespan, Uvicorn owns SIGINT/SIGTERM for --reload and shutdown.
        if install_signal_handlers:
            try:
                if hasattr(signal, "SIGTERM"):
                    signal.signal(signal.SIGTERM, self.handle_sigterm)
                signal.signal(signal.SIGINT, self.handle_sigterm)
            except (ValueError, AttributeError):
                pass

        while self.is_running:
            try:
                job = await self.job_repo.claim_next_job(self.worker_id)
                if not job:
                    await asyncio.sleep(2.0)
                    continue

                self.current_job_id = job["_id"]
                heartbeat_task = asyncio.create_task(self._heartbeat_loop(self.current_job_id))
                try:
                    await self._process_job(job)
                except Exception:
                    await self.job_repo.fail_job(
                        self.current_job_id,
                        failure_code="WORKER_EXCEPTION",
                        failure_message="An unexpected error occurred while processing this import file. Please check the file format and try again.",
                    )
                finally:
                    heartbeat_task.cancel()
                    self.current_job_id = None
            except Exception as outer_err:
                await asyncio.sleep(2.0)

    async def _heartbeat_loop(self, job_id):
        while True:
            await asyncio.sleep(settings.heartbeat_seconds)
            extended = await self.job_repo.heartbeat(job_id, self.worker_id)
            if not extended:
                # Fencing: lease was lost, stop immediately
                raise LeaseLostError(f"Worker {self.worker_id} lost lease on job {job_id}")

    async def _process_job(self, job: dict):
        job_id = job["_id"]
        storage_key = job.get("storage_key", f"imports/{job_id}/source.csv")

        # Open streaming read
        try:
            raw_stream = self.storage.open_read(storage_key)
        except Exception:
            await self.job_repo.fail_job(
                job_id,
                "STORAGE_UNAVAILABLE",
                "The uploaded file could not be accessed from storage. Please try re-uploading the file.",
            )
            return

        text_stream = io.TextIOWrapper(raw_stream, encoding="utf-8-sig", errors="replace")
        try:
            csv_reader = csv.reader(text_stream)

            # 1. Header
            header = next(csv_reader, None)
            if not header:
                await self.job_repo.fail_job(job_id, "EMPTY_FILE", "File has no headers.")
                return
            col_names = [c.strip().lower() for c in header]

            # 2. Scan Phase (Skip if already checkpointed)
            total_rows = job.get("total_rows", 0)
            checkpoint = job.get("rows_read", 0)

            if total_rows == 0:
                count = 0
                for _ in csv_reader:
                    count += 1
                    if count > 2_000_000:
                        await self.job_repo.fail_job(
                            job_id, "TOO_MANY_ROWS", "File exceeds maximum supported 2,000,000 rows."
                        )
                        return
                total_rows = count
                await self.job_repo.set_scan_result(job_id, self.worker_id, total_rows)

                # Rewind stream for import phase
                text_stream.seek(0)
                csv_reader = csv.reader(text_stream)
                next(csv_reader, None)  # Skip header

            # Fast forward past already-committed checkpoint
            if checkpoint > 0:
                for _ in range(checkpoint):
                    next(csv_reader, None)

            # 3. Import Phase in Chunks of 1,000
            current_read = checkpoint
            chunk_rows = []
            chunk_line_num = checkpoint

            org_id = to_object_id(job.get("org_id"))

            for row in csv_reader:
                if not self.is_running:
                    # Interrupted: return job to queue with checkpoint preserved
                    await self.job_repo.requeue_job(job_id)
                    return

                chunk_line_num += 1
                row_dict = {col_names[i]: row[i] for i in range(min(len(col_names), len(row)))}
                chunk_rows.append((chunk_line_num, row_dict))

                if len(chunk_rows) >= settings.chunk_size:
                    await self._process_chunk(job_id, chunk_rows, org_id=org_id)
                    current_read += len(chunk_rows)
                    chunk_rows = []

                    # Fail-fast Guard: if > 50% errors after 1000 rows
                    refreshed_job = await self.job_repo.get_job(str(job_id))
                    if refreshed_job and refreshed_job.get("rows_read", 0) >= 1000:
                        f_read = refreshed_job["rows_read"]
                        f_err = refreshed_job.get("rows_failed", 0)
                        if (f_err / f_read) > 0.5:
                            await self.job_repo.fail_job(
                                job_id,
                                "TOO_MANY_ERRORS",
                                f"Over 50% of rows failed validation ({f_err}/{f_read}). Ingestion aborted.",
                            )
                            return

            # Process trailing rows
            if chunk_rows:
                await self._process_chunk(job_id, chunk_rows, org_id=org_id)

            # 4. Finish
            final_job = await self.job_repo.get_job(str(job_id))
            if final_job:
                total_failed = final_job.get("rows_failed", 0)
                total_imported = final_job.get("rows_imported", 0)
                total_scanned = final_job.get("rows_read", 0)

                # Unstructured / Corrupted Data Rule:
                # If rows failed validation AND (0 rows imported or >50% failed),
                # transfer the job directly to "failed" (not completed or stuck in queue).
                # Note: if total_failed == 0 and total_duplicate > 0 (e.g. retry of existing orders), it is completed.
                if total_scanned > 0 and total_failed > 0 and (total_imported == 0 or (total_failed / total_scanned) > 0.5):
                    pct = min(100, int((total_failed / total_scanned) * 100)) if total_scanned > 0 else 100
                    await self.job_repo.fail_job(
                        job_id,
                        failure_code="UNSTRUCTURED_DATA_FAILED",
                        failure_message=f"Ingestion failed: {total_failed} errors across {total_scanned} rows ({pct}%) failed validation due to unstructured/corrupt data.",
                    )
                elif total_failed > 0:
                    await self.job_repo.finish_job(job_id, self.worker_id, "completed_with_errors")
                else:
                    await self.job_repo.finish_job(job_id, self.worker_id, "completed")
        finally:
            try:
                text_stream.close()
            except Exception:
                pass

    async def _process_chunk(self, job_id, chunk_rows: list[tuple[int, dict]], org_id: Any = None):
        valid_lines = []
        errors_to_store = []

        for row_num, row_dict in chunk_rows:
            line, row_errors = validate_row(
                row_dict, row_num, business_timezone=settings.business_timezone
            )
            if row_errors:
                for err in row_errors:
                    errors_to_store.append(err.to_dict(to_object_id(job_id), org_id=org_id))
            elif line:
                valid_lines.append(line)

        # Check existing orders by natural_key and primary key order_id within the same organization
        natural_keys = [l.natural_key for l in valid_lines]
        order_ids = [l.order_id for l in valid_lines]
        existing_nk_hashes, existing_order_hashes = await self.order_repo.find_existing_by_keys_or_ids(
            natural_keys, order_ids, org_id=org_id
        )

        new_order_docs = []
        duplicates_count = 0
        conflicts_count = 0

        # Handle intra-file duplicate natural keys and order IDs
        seen_nks: dict[str, str] = {}
        seen_order_hashes: dict[str, set[str]] = {}

        for line in valid_lines:
            nk = line.natural_key
            oid = line.order_id
            h = line.row_hash

            # 1. Check against DB existing records by natural_key
            if nk in existing_nk_hashes:
                stored_hash = existing_nk_hashes[nk]
                if stored_hash == h:
                    # BR-03: Duplicate identical row in DB -> skip
                    duplicates_count += 1
                    continue
                else:
                    # BR-04: Conflict with existing in DB
                    conflicts_count += 1
                    errors_to_store.append(
                        {
                            "import_job_id": to_object_id(job_id),
                            "org_id": to_object_id(org_id),
                            "row_number": line.row_number,
                            "column": "natural_key",
                            "code": "CONFLICTS_WITH_EXISTING",
                            "message": f"Order line '{nk}' exists in database with different data.",
                            "raw_row": nk,
                        }
                    )
                    continue

            # Also check by primary key order_id against DB
            if oid in existing_order_hashes:
                if h in existing_order_hashes[oid]:
                    # Same order_id with identical data already in DB -> skip
                    duplicates_count += 1
                    continue
                else:
                    conflicts_count += 1
                    errors_to_store.append(
                        {
                            "import_job_id": to_object_id(job_id),
                            "org_id": to_object_id(org_id),
                            "row_number": line.row_number,
                            "column": "order_id",
                            "code": "CONFLICTS_WITH_EXISTING",
                            "message": f"Order '{oid}' already exists in database with different data.",
                            "raw_row": oid,
                        }
                    )
                    continue

            # 2. Check against duplicates seen earlier in this chunk/batch
            if nk in seen_nks:
                if seen_nks[nk] == h:
                    # BR-05: Duplicate within same file -> skip
                    duplicates_count += 1
                    continue
                else:
                    conflicts_count += 1
                    errors_to_store.append(
                        {
                            "import_job_id": to_object_id(job_id),
                            "org_id": to_object_id(org_id),
                            "row_number": line.row_number,
                            "column": "natural_key",
                            "code": "CONFLICTS_WITH_BATCH",
                            "message": f"Duplicate natural key '{nk}' with conflicting data in same file.",
                            "raw_row": nk,
                        }
                    )
                    continue

            if oid in seen_order_hashes:
                if h in seen_order_hashes[oid]:
                    # Same order_id with identical data earlier in batch -> skip
                    duplicates_count += 1
                    continue
                else:
                    conflicts_count += 1
                    errors_to_store.append(
                        {
                            "import_job_id": to_object_id(job_id),
                            "org_id": to_object_id(org_id),
                            "row_number": line.row_number,
                            "column": "order_id",
                            "code": "CONFLICTS_WITH_BATCH",
                            "message": f"Duplicate order ID '{oid}' with conflicting data in same file.",
                            "raw_row": oid,
                        }
                    )
                    continue

            # Distinct new order line
            seen_nks[nk] = h
            if oid not in seen_order_hashes:
                seen_order_hashes[oid] = set()
            seen_order_hashes[oid].add(h)
            new_order_docs.append(line.to_dict(to_object_id(job_id), org_id=org_id))

        failed_count = len(errors_to_store)
        imported_count = len(new_order_docs)
        rows_read_count = len(chunk_rows)

        # Atomic commit in a single transaction fenced by lease_owner
        async def txn_callback(session: AsyncIOMotorClientSession):
            if new_order_docs:
                await self.order_repo.store_order_lines(new_order_docs, str(job_id), session=session)
            if errors_to_store:
                await self.error_repo.insert_errors(str(job_id), errors_to_store, session=session)
            committed = await self.job_repo.commit_chunk(
                job_id,
                self.worker_id,
                rows_read_inc=rows_read_count,
                rows_imported_inc=imported_count,
                rows_duplicate_inc=duplicates_count,
                rows_failed_inc=failed_count,
                session=session,
            )
            if not committed:
                raise LeaseLostError(f"Lease lost by {self.worker_id} on {job_id}")

        await run_transaction(txn_callback)

