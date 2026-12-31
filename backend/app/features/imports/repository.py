from datetime import datetime, timezone
from typing import Any
from bson import ObjectId
from pymongo import ReturnDocument
from motor.motor_asyncio import AsyncIOMotorClientSession
from app.core.config import settings
from app.core.database import get_database
from app.shared.ids import to_object_id
from app.shared.soft_delete_repo import SoftDeleteRepository, NOT_DELETED


class ImportJobRepository(SoftDeleteRepository):
    def __init__(self):
        db = get_database()
        super().__init__(db["import_jobs"])

    async def find_active_by_hash(self, file_sha256: str, org_id: Any = None) -> dict | None:
        query: dict[str, Any] = {
            "active_file_hash": file_sha256,
            "status": {"$ne": "failed"},
        }
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)
        return await self.find_one(query)

    async def get_job(self, job_id: str, org_id: Any = None) -> dict | None:
        oid = ObjectId(job_id) if ObjectId.is_valid(job_id) else job_id
        query: dict[str, Any] = {"_id": oid}
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)
        return await self.find_one(query)

    async def get_by_id(self, job_id: str, org_id: Any = None) -> dict | None:
        return await self.get_job(job_id, org_id=org_id)

    async def update_job(self, job_id: Any, fields: dict) -> bool:
        oid = ObjectId(job_id) if ObjectId.is_valid(job_id) else job_id
        res = await self._collection.update_one(
            {"_id": oid, "is_deleted": False},
            {"$set": fields},
        )
        return res.modified_count == 1

    async def claim_next_job(self, worker_id: str) -> dict | None:
        now_dt = datetime.now(timezone.utc)
        return await self._collection.find_one_and_update(
            {
                "is_deleted": False,
                "attempts": {"$lt": settings.max_attempts},
                "$or": [
                    {"status": "queued"},
                    {"status": "running", "$expr": {"$lt": ["$lease_until", "$$NOW"]}},
                ],
            },
            [
                {
                    "$set": {
                        "status": "running",
                        "lease_owner": worker_id,
                        "lease_until": {
                            "$dateAdd": {
                                "startDate": "$$NOW",
                                "unit": "second",
                                "amount": settings.lease_seconds,
                            }
                        },
                        "attempts": {"$add": ["$attempts", 1]},
                        "started_at": {"$ifNull": ["$started_at", "$$NOW"]},
                        "updated_at": "$$NOW",
                        "heartbeat_at": "$$NOW",
                    }
                }
            ],
            sort=[("created_at", 1)],
            return_document=ReturnDocument.AFTER,
        )

    async def heartbeat(self, job_id: Any, worker_id: str) -> bool:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        res = await self._collection.update_one(
            {"_id": oid, "lease_owner": worker_id, "is_deleted": False},
            [
                {
                    "$set": {
                        "lease_until": {
                            "$dateAdd": {
                                "startDate": "$$NOW",
                                "unit": "second",
                                "amount": settings.lease_seconds,
                            }
                        },
                        "heartbeat_at": "$$NOW",
                        "updated_at": "$$NOW",
                    }
                }
            ],
        )
        return res.matched_count == 1

    async def set_scan_result(self, job_id: Any, worker_id: str, total_rows: int) -> bool:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        res = await self._collection.update_one(
            {"_id": oid, "lease_owner": worker_id},
            {
                "$set": {
                    "total_rows": total_rows,
                    "phase": "importing",
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )
        return res.matched_count == 1

    async def commit_chunk(
        self,
        job_id: Any,
        worker_id: str,
        rows_read_inc: int,
        rows_imported_inc: int,
        rows_duplicate_inc: int,
        rows_failed_inc: int,
        session: AsyncIOMotorClientSession | None = None,
    ) -> bool:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        now_utc = datetime.now(timezone.utc)
        res = await self._collection.update_one(
            {"_id": oid, "lease_owner": worker_id},
            {
                "$inc": {
                    "rows_read": rows_read_inc,
                    "rows_imported": rows_imported_inc,
                    "rows_duplicate": rows_duplicate_inc,
                    "rows_failed": rows_failed_inc,
                },
                "$set": {
                    "heartbeat_at": now_utc,
                    "updated_at": now_utc,
                },
            },
            session=session,
        )
        return res.matched_count == 1

    async def finish_job(self, job_id: Any, worker_id: str, final_status: str) -> None:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        now_utc = datetime.now(timezone.utc)
        await self._collection.update_one(
            {"_id": oid, "lease_owner": worker_id},
            {
                "$set": {
                    "status": final_status,
                    "phase": "done",
                    "lease_owner": None,
                    "finished_at": now_utc,
                    "updated_at": now_utc,
                }
            },
        )

    async def fail_job(self, job_id: Any, failure_code: str, failure_message: str) -> None:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        now_utc = datetime.now(timezone.utc)
        await self._collection.update_one(
            {"_id": oid},
            {
                "$set": {
                    "status": "failed",
                    "phase": "failed",
                    "failure_code": failure_code,
                    "failure_message": failure_message,
                    "active_file_hash": None,  # unset so file can be uploaded again
                    "lease_owner": None,
                    "finished_at": now_utc,
                    "updated_at": now_utc,
                }
            },
        )

    async def requeue_job(self, job_id: Any) -> None:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        await self._collection.update_one(
            {"_id": oid},
            {
                "$set": {
                    "status": "queued",
                    "phase": "queued",
                    "lease_owner": None,
                    "lease_until": None,
                    "failure_code": None,
                    "failure_message": None,
                    "updated_at": datetime.now(timezone.utc),
                }
            },
        )

    async def reset_for_retry(self, job_id: Any) -> bool:
        oid = ObjectId(job_id) if ObjectId.is_valid(str(job_id)) else job_id
        now_utc = datetime.now(timezone.utc)
        job = await self._collection.find_one({"_id": oid})
        file_hash = job.get("file_sha256") if job else None

        res = await self._collection.update_one(
            {"_id": oid},
            {
                "$set": {
                    "status": "queued",
                    "phase": "queued",
                    "lease_owner": None,
                    "lease_until": None,
                    "failure_code": None,
                    "failure_message": None,
                    "active_file_hash": file_hash,
                    "total_rows": 0,
                    "rows_read": 0,
                    "rows_imported": 0,
                    "rows_duplicate": 0,
                    "rows_failed": 0,
                    "attempts": 0,
                    "heartbeat_at": None,
                    "started_at": None,
                    "finished_at": None,
                    "updated_at": now_utc,
                }
            },
        )
        return res.matched_count == 1


class ImportErrorRepository:
    def __init__(self):
        db = get_database()
        self._collection = db["import_errors"]

    async def delete_by_job_id(
        self,
        job_id: str,
        session: AsyncIOMotorClientSession | None = None,
    ) -> int:
        oid = to_object_id(job_id)
        res = await self._collection.delete_many(
            {"import_job_id": {"$in": [oid, str(job_id)]}},
            session=session,
        )
        return res.deleted_count

    async def insert_errors(
        self,
        job_id: str,
        errors: list[dict],
        session: AsyncIOMotorClientSession | None = None,
    ) -> int:
        if not errors:
            return 0
        res = await self._collection.insert_many(errors, ordered=False, session=session)
        return len(res.inserted_ids)

    async def get_errors(
        self,
        job_id: str,
        code: str | None = None,
        column: str | None = None,
        skip: int = 0,
        limit: int = 50,
        org_id: Any = None,
    ) -> list[dict]:
        oid = to_object_id(job_id)
        query: dict[str, Any] = {"import_job_id": {"$in": [oid, str(job_id)]}}
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)
        if code:
            query["code"] = code
        if column:
            query["column"] = column
        cursor = self._collection.find(query).sort("row_number", 1).skip(skip).limit(limit)
        return await cursor.to_list(length=limit)

    async def count_errors(self, job_id: str, org_id: Any = None) -> int:
        oid = to_object_id(job_id)
        query: dict[str, Any] = {"import_job_id": {"$in": [oid, str(job_id)]}}
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)
        return await self._collection.count_documents(query)

