from typing import Any
from bson import ObjectId
from app.core.database import get_database
from app.shared.ids import to_object_id
from app.shared.soft_delete_repo import SoftDeleteRepository, coerce_object_ids


class OrganizationRepository(SoftDeleteRepository):
    def __init__(self):
        db = get_database()
        super().__init__(db["organizations"])

    async def get_by_id(self, org_id: Any) -> dict | None:
        try:
            oid = to_object_id(org_id)
            return await self.find_one({"_id": oid})
        except Exception:
            return None

    async def get_by_name(self, name: str) -> dict | None:
        return await self.find_one({"name": name.strip()})

    async def set_owner(self, org_id: Any, owner_user_id: Any) -> bool:
        oid = to_object_id(org_id)
        owner_oid = to_object_id(owner_user_id)
        res = await self._collection.update_one(
            {"_id": oid},
            {"$set": {"owner_user_id": owner_oid}},
        )
        return res.modified_count == 1


class UserRepository(SoftDeleteRepository):
    def __init__(self):
        db = get_database()
        super().__init__(db["users"])

    async def get_by_id(self, user_id: Any) -> dict | None:
        try:
            oid = to_object_id(user_id)
            return await self.find_one({"_id": oid})
        except Exception:
            return None

    async def get_by_email(self, email: str) -> dict | None:
        normalized = email.strip().lower()
        return await self.find_one({"email_normalized": normalized})

    async def update_user(self, user_id: Any, fields: dict) -> bool:
        oid = to_object_id(user_id)
        clean_fields = coerce_object_ids(fields)
        result = await self._collection.update_one(
            {"_id": oid, "is_deleted": False},
            {"$set": clean_fields},
        )
        return result.modified_count == 1
