import csv
from datetime import datetime, timezone
import hashlib
import io
from typing import Any, AsyncIterator
from uuid import uuid4
from bson import ObjectId
from app.core.config import settings
from app.features.imports.csv_contract import validate_csv_header
from app.features.imports.repository import ImportErrorRepository, ImportJobRepository
from app.features.imports.schemas import ImportErrorOut, ImportJobOut, UploadResponse
from app.shared.errors import ConflictError, NotFoundError, PayloadTooLargeError, StructureValidationError
from app.shared.file_storage import get_file_storage
from app.shared.ids import to_object_id, to_str_id


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class ImportService:
    def __init__(self, job_repo: ImportJobRepository, error_repo: ImportErrorRepository):
        self.job_repo = job_repo
        self.error_repo = error_repo
        self.storage = get_file_storage()

    async def handle_upload(
        self,
        filename: str,
        content_stream: AsyncIterator[bytes],
        user_id: Any,
        org_id: Any = None,
    ) -> UploadResponse:
        hasher = hashlib.sha256()
        total_bytes = 0
        temp_key = f"tmp/{uuid4().hex}.csv"

        header_bytes = bytearray()
        HEADER_SAMPLE_SIZE = 64 * 1024  # 64 KB

        async def chunk_generator() -> AsyncIterator[bytes]:
            nonlocal total_bytes, header_bytes
            async for chunk in content_stream:
                total_bytes += len(chunk)
                if total_bytes > settings.max_file_bytes:
                    raise PayloadTooLargeError(
                        f"File exceeds maximum allowed size of {settings.max_file_bytes // (1024*1024)} MB."
                    )
                hasher.update(chunk)
                if len(header_bytes) < HEADER_SAMPLE_SIZE:
                    header_bytes.extend(chunk[: HEADER_SAMPLE_SIZE - len(header_bytes)])
                yield chunk

        try:
            await self.storage.save(temp_key, chunk_generator())
        except Exception:
            raise

        # 1. Immediate Structure Validation from first bytes
        # Find newline in header bytes
        first_newline = header_bytes.find(b"\n")
        if first_newline == -1:
            raise StructureValidationError("NO_DATA_ROWS", "CSV must contain a header and at least one data row.")
        header_line = bytes(header_bytes[:first_newline])
        header_result = validate_csv_header(header_line)

        # 2. File-level Duplicate Detection (SHA-256) scoped to organization
        file_hash = hasher.hexdigest()
        existing = await self.job_repo.find_active_by_hash(file_hash, org_id=org_id)
        if existing:
            return UploadResponse(
                job_id=str(existing["_id"]),
                filename=existing.get("original_filename", filename),
                status=existing.get("status", "queued"),
                is_duplicate=True,
                message="File has already been uploaded and is being processed or completed.",
            )

        # 3. Create Import Job
        now_utc = datetime.now(timezone.utc)
        job_doc = {
            "original_filename": filename,
            "size_bytes": total_bytes,
            "file_sha256": file_hash,
            "active_file_hash": file_hash,
            "status": "queued",
            "phase": "queued",
            "conflict_policy": "reject",
            "total_rows": 0,
            "rows_read": 0,
            "rows_imported": 0,
            "rows_duplicate": 0,
            "rows_failed": 0,
            "errors_truncated": False,
            "warnings": [f"Unknown column ignored: {c}" for c in header_result.unknown_columns],
            "attempts": 0,
            "lease_owner": None,
            "lease_until": None,
            "heartbeat_at": None,
            "created_by": to_object_id(user_id),
            "org_id": to_object_id(org_id),
            "started_at": None,
            "finished_at": None,
        }
        res = await self.job_repo.insert(job_doc)
        job_id = str(res.inserted_id)

        # 4. Promote file to permanent storage key
        permanent_key = f"imports/{job_id}/source.csv"
        await self.storage.move(temp_key, permanent_key)
        await self.job_repo.update_job(job_id, {"storage_key": permanent_key})

        return UploadResponse(
            job_id=job_id,
            filename=filename,
            status="queued",
            is_duplicate=False,
            message="CSV uploaded successfully and queued for background ingestion.",
        )

    async def get_job_detail(self, job_id: str, org_id: Any = None) -> ImportJobOut:
        job = await self.job_repo.get_job(job_id, org_id=org_id)
        if not job:
            raise NotFoundError("Import job", job_id)

        total = job.get("total_rows", 0)
        read = job.get("rows_read", 0)
        percent = int((read / total) * 100) if total > 0 else 0

        started = _ensure_utc(job.get("started_at"))
        finished = _ensure_utc(job.get("finished_at"))
        created_at = _ensure_utc(job.get("created_at")) or datetime.now(timezone.utc)
        duration = None
        rate = None
        if started:
            end_time = finished or datetime.now(timezone.utc)
            duration = max(0.1, (end_time - started).total_seconds())
            if read > 0:
                rate = round(read / duration, 1)

        return ImportJobOut(
            id=str(job["_id"]),
            original_filename=job.get("original_filename", "orders.csv"),
            status=job.get("status", "queued"),
            phase=job.get("phase", "queued"),
            total_rows=total,
            rows_read=read,
            rows_imported=job.get("rows_imported", 0),
            rows_duplicate=job.get("rows_duplicate", 0),
            rows_failed=job.get("rows_failed", 0),
            percentage=percent,
            duration_seconds=round(duration, 2) if duration else None,
            rows_per_second=rate,
            failure_code=job.get("failure_code"),
            failure_message=job.get("failure_message"),
            warnings=job.get("warnings", []),
            created_at=created_at.isoformat(),
            finished_at=finished.isoformat() if finished else None,
        )

    async def list_jobs(self, limit: int = 50, org_id: Any = None) -> list[ImportJobOut]:
        org_oid = to_object_id(org_id)
        if not org_oid:
            return []
        jobs = await self.job_repo.find({"org_id": org_oid}, sort=[("created_at", -1)], limit=limit)
        results = []
        for job in jobs:
            total = job.get("total_rows", 0)
            read = job.get("rows_read", 0)
            percent = int((read / total) * 100) if total > 0 else 0
            results.append(
                ImportJobOut(
                    id=str(job["_id"]),
                    original_filename=job.get("original_filename", "orders.csv"),
                    status=job.get("status", "queued"),
                    phase=job.get("phase", "queued"),
                    total_rows=total,
                    rows_read=read,
                    rows_imported=job.get("rows_imported", 0),
                    rows_duplicate=job.get("rows_duplicate", 0),
                    rows_failed=job.get("rows_failed", 0),
                    percentage=percent,
                    warnings=job.get("warnings", []),
                    created_at=job.get("created_at", datetime.now(timezone.utc)).isoformat(),
                    finished_at=job.get("finished_at").isoformat() if job.get("finished_at") else None,
                )
            )
        return results

    async def get_job_errors(
        self,
        job_id: str,
        code: str | None = None,
        column: str | None = None,
        skip: int = 0,
        limit: int = 50,
        org_id: Any = None,
    ) -> list[ImportErrorOut]:
        # Verify the job belongs to the caller's organization
        await self.get_job_detail(job_id, org_id=org_id)
        errors = await self.error_repo.get_errors(
            job_id, code=code, column=column, skip=skip, limit=limit, org_id=org_id
        )
        return [
            ImportErrorOut(
                row_number=e["row_number"],
                column=e["column"],
                code=e["code"],
                message=e["message"],
                raw_row=e.get("raw_row", ""),
            )
            for e in errors
        ]

    async def stream_errors_csv(self, job_id: str, org_id: Any = None) -> AsyncIterator[str]:
        """Yields CSV lines for row errors with formula injection protection."""
        # Verify the job belongs to the caller's organization before streaming
        await self.get_job_detail(job_id, org_id=org_id)
        output = io.StringIO()
        writer = csv.writer(output)

        # UTF-8 BOM for Excel compatibility
        yield "\ufeff"

        writer.writerow(["row_number", "column", "code", "message", "raw_row"])
        yield output.getvalue()
        output.seek(0)
        output.truncate(0)

        skip = 0
        BATCH = 500
        while True:
            errors = await self.error_repo.get_errors(job_id, skip=skip, limit=BATCH, org_id=org_id)
            if not errors:
                break
            for err in errors:
                raw = err.get("raw_row", "")
                # Formula injection safe: neutralise =, +, -, @, \t, \r
                if raw and raw[0] in ("=", "+", "-", "@", "\t", "\r"):
                    raw = f"'{raw}"
                writer.writerow([err["row_number"], err["column"], err["code"], err["message"], raw])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)
            skip += len(errors)

    async def retry_job(self, job_id: str, org_id: Any = None) -> ImportJobOut:
        job = await self.job_repo.get_job(job_id, org_id=org_id)
        if not job:
            raise NotFoundError("Import job", job_id)
        if job.get("status") != "failed":
            raise ConflictError(
                f"Only failed jobs can be retried. Current status is '{job.get('status')}'.",
                code="IMPORT_NOT_RETRYABLE",
            )
        # Clear previous error records so the retried job gets a clean error report
        await self.error_repo.delete_by_job_id(job_id)
        await self.job_repo.reset_for_retry(job_id)
        return await self.get_job_detail(job_id, org_id=org_id)

