import re
from datetime import datetime, timezone
from typing import Any
from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClientSession
from pymongo.errors import BulkWriteError, DuplicateKeyError
from app.core.database import get_database
from app.shared.ids import to_object_id
from app.shared.soft_delete_repo import SoftDeleteRepository, NOT_DELETED


class OrderRepository(SoftDeleteRepository):
    def __init__(self):
        db = get_database()
        super().__init__(db["sales_orders"])

    async def find_row_hashes(self, natural_keys: list[str], org_id: Any = None) -> dict[str, str]:
        """Returns mapping of natural_key -> row_hash for existing non-deleted order lines."""
        if not natural_keys:
            return {}
        query: dict[str, Any] = {"natural_key": {"$in": natural_keys}, **NOT_DELETED}
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)
        cursor = self._collection.find(
            query,
            {"natural_key": 1, "row_hash": 1, "_id": 0},
        )
        results = {}
        async for doc in cursor:
            results[doc["natural_key"]] = doc.get("row_hash", "")
        return results

    async def find_existing_by_keys_or_ids(
        self,
        natural_keys: list[str],
        order_ids: list[str],
        org_id: Any = None,
    ) -> tuple[dict[str, str], dict[str, set[str]]]:
        """
        Returns:
            nk_hashes: mapping of natural_key -> row_hash
            order_hashes: mapping of order_id -> set of row_hashes present in DB for that order_id
        """
        if not natural_keys and not order_ids:
            return {}, {}

        clauses = []
        if natural_keys:
            clauses.append({"natural_key": {"$in": natural_keys}})
        if order_ids:
            clauses.append({"order_id": {"$in": order_ids}})

        query: dict[str, Any] = {"$or": clauses, **NOT_DELETED} if len(clauses) > 1 else {**clauses[0], **NOT_DELETED}
        if org_id is not None:
            query["org_id"] = to_object_id(org_id)

        cursor = self._collection.find(
            query,
            {"natural_key": 1, "order_id": 1, "row_hash": 1, "_id": 0},
        )
        nk_hashes: dict[str, str] = {}
        order_hashes: dict[str, set[str]] = {}

        async for doc in cursor:
            nk = doc.get("natural_key")
            oid = doc.get("order_id")
            h = doc.get("row_hash", "")
            if nk:
                nk_hashes[nk] = h
            if oid:
                if oid not in order_hashes:
                    order_hashes[oid] = set()
                order_hashes[oid].add(h)

        return nk_hashes, order_hashes

    async def store_order_lines(
        self,
        lines: list[dict],
        job_id: str,
        session: AsyncIOMotorClientSession | None = None,
    ) -> int:
        if not lines:
            return 0
        try:
            res = await self._collection.insert_many(lines, ordered=False, session=session)
            return len(res.inserted_ids)
        except BulkWriteError as bwe:
            # If write errors are duplicate keys (code 11000), accept inserted documents without crashing
            write_errors = bwe.details.get("writeErrors", [])
            has_other_errors = any(err.get("code") != 11000 for err in write_errors)
            if has_other_errors:
                raise
            return bwe.details.get("nInserted", 0)
        except DuplicateKeyError:
            return 0

    async def count_orders(self, filters: dict[str, Any], search: str | None = None) -> int:
        query = self._build_query(filters, search=search)
        return await self._collection.count_documents(query)

    def _build_query(
        self,
        filters: dict[str, Any],
        search: str | None = None,
        cursor_data: tuple[datetime, str] | None = None,
    ) -> dict[str, Any]:
        and_conditions: list[dict[str, Any]] = [{**filters, **NOT_DELETED}]

        if search and search.strip():
            escaped = re.escape(search.strip())
            and_conditions.append(
                {
                    "$or": [
                        {"order_id": {"$regex": escaped, "$options": "i"}},
                        {"customer_name": {"$regex": escaped, "$options": "i"}},
                        {"customer_id": {"$regex": escaped, "$options": "i"}},
                        {"product_name": {"$regex": escaped, "$options": "i"}},
                        {"product_sku": {"$regex": escaped, "$options": "i"}},
                        {"natural_key": {"$regex": escaped, "$options": "i"}},
                    ]
                }
            )

        if cursor_data:
            dt, obj_id = cursor_data
            target_id = ObjectId(obj_id) if ObjectId.is_valid(obj_id) else obj_id
            and_conditions.append(
                {
                    "$or": [
                        {"ordered_at": {"$lt": dt}},
                        {"ordered_at": dt, "_id": {"$lt": target_id}},
                    ]
                }
            )

        if len(and_conditions) == 1:
            return and_conditions[0]
        return {"$and": and_conditions}

    async def search_orders(
        self,
        filters: dict[str, Any],
        search: str | None = None,
        cursor_data: tuple[datetime, str] | None = None,
        limit: int = 50,
    ) -> list[dict]:
        query = self._build_query(filters, search=search, cursor_data=cursor_data)
        cursor = self._collection.find(query).sort([("ordered_at", -1), ("_id", -1)]).limit(limit)
        return await cursor.to_list(length=limit)

