from datetime import datetime, timezone
from typing import Any
from motor.motor_asyncio import AsyncIOMotorCollection, AsyncIOMotorClientSession
from app.shared.ids import to_object_id

NOT_DELETED = {"is_deleted": False}

ID_REFERENCE_FIELDS = {
    "_id",
    "org_id",
    "owner_user_id",
    "user_id",
    "created_by",
    "import_job_id",
}


def coerce_object_ids(data: Any) -> Any:
    """
    Recursively or shallowly traverses dicts and coerces all known ID reference
    fields from 24-char hex strings into BSON ObjectIds.
    """
    if isinstance(data, dict):
        cleaned = {}
        for key, value in data.items():
            if key in ID_REFERENCE_FIELDS and value is not None:
                cleaned[key] = to_object_id(value)
            elif isinstance(value, dict):
                cleaned[key] = coerce_object_ids(value)
            elif isinstance(value, list):
                cleaned[key] = [coerce_object_ids(item) for item in value]
            else:
                cleaned[key] = value
        return cleaned
    return data


class SoftDeleteRepository:
    def __init__(self, collection: AsyncIOMotorCollection):
        self._collection = collection

    async def get_by_id(self, entity_id: Any) -> dict | None:
        oid = to_object_id(entity_id)
        return await self.find_one({"_id": oid})

    async def find_one(self, query: dict, **kwargs) -> dict | None:
        merged_query = {**coerce_object_ids(query), **NOT_DELETED}
        return await self._collection.find_one(merged_query, **kwargs)

    async def find(self, query: dict, **kwargs) -> list[dict]:
        merged_query = {**coerce_object_ids(query), **NOT_DELETED}
        cursor = self._collection.find(merged_query, **kwargs)
        return await cursor.to_list(length=None)

    async def count(self, query: dict, **kwargs) -> int:
        merged_query = {**coerce_object_ids(query), **NOT_DELETED}
        return await self._collection.count_documents(merged_query, **kwargs)

    async def insert(self, document: dict, session: AsyncIOMotorClientSession | None = None) -> Any:
        now_utc = datetime.now(timezone.utc)
        normalized = coerce_object_ids(document)
        payload = {
            **normalized,
            "is_deleted": False,
            "deleted_at": None,
            "created_at": normalized.get("created_at", now_utc),
            "updated_at": normalized.get("updated_at", now_utc),
        }
        return await self._collection.insert_one(payload, session=session)

    async def soft_delete(self, entity_id: Any, session: AsyncIOMotorClientSession | None = None) -> bool:
        now_utc = datetime.now(timezone.utc)
        oid = to_object_id(entity_id)
        result = await self._collection.update_one(
            {"_id": oid, **NOT_DELETED},
            {
                "$set": {
                    "is_deleted": True,
                    "deleted_at": now_utc,
                    "updated_at": now_utc,
                }
            },
            session=session,
        )
        return result.modified_count == 1
