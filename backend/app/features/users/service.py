from datetime import datetime, timezone
from typing import Any
from bson import ObjectId
from app.core.security import hash_password
from app.features.users.repository import UserRepository
from app.features.users.schemas import UserCreate, UserOut, UserUpdate
from app.shared.errors import ConflictError, ForbiddenError, NotFoundError
from app.shared.ids import to_object_id, to_str_id


class UserService:
    def __init__(self, repo: UserRepository):
        self.repo = repo

    async def list_users(self, org_id: Any = None) -> list[UserOut]:
        oid = to_object_id(org_id)
        if not oid:
            return []
        query = {"org_id": oid}
        users = await self.repo.find(query)
        return [
            UserOut(
                id=str(u["_id"]),
                email=u["email_normalized"],
                display_name=u.get("display_name", u["email_normalized"]),
                role=u.get("role", "analyst"),
                is_active=u.get("is_active", True),
                org_id=to_str_id(u.get("org_id")),
                is_owner=u.get("is_owner", u.get("role") == "owner"),
                created_at=u.get("created_at", datetime.now(timezone.utc)).isoformat(),
            )
            for u in users
        ]

    async def create_user(
        self,
        req: UserCreate,
        org_id: Any = None,
        current_user: dict | None = None,
    ) -> UserOut:
        normalized_email = req.email.strip().lower()
        existing = await self.repo.get_by_email(normalized_email)
        now_utc = datetime.now(timezone.utc)
        target_org = org_id or (current_user.get("org_id") if current_user else None) or req.org_id
        target_org_oid = to_object_id(target_org) if target_org else None

        if existing:
            existing_org_oid = to_object_id(existing.get("org_id"))
            if target_org_oid and existing_org_oid and existing_org_oid != target_org_oid:
                raise ConflictError("An account with this email address already belongs to another organization.")

            # Prevent hijacking or modifying the organization owner via member creation
            if existing.get("is_owner") is True or existing.get("role") == "owner":
                raise ForbiddenError("Organization owner account cannot be modified via member creation.")

            # If overwrite flag is not set, reject with refined clear English error
            if not req.overwrite_if_exists:
                raise ConflictError("This user is already a member of your team.")

            # Overwrite current password if user is already present without changing user id
            user_id = str(existing["_id"])
            update_data = {
                "password_hash": hash_password(req.password),
                "display_name": req.display_name.strip(),
                "role": req.role,
                "is_active": True,
                "is_deleted": False,
                "deleted_at": None,
                "updated_at": now_utc,
            }
            if target_org_oid and not existing.get("org_id"):
                update_data["org_id"] = target_org_oid

            await self.repo._collection.update_one(
                {"_id": existing["_id"]},
                {"$set": update_data},
            )

            updated = await self.repo.get_by_id(user_id)
            assert updated is not None
            return UserOut(
                id=user_id,
                email=updated["email_normalized"],
                display_name=updated["display_name"],
                role=updated["role"],
                is_active=updated.get("is_active", True),
                org_id=to_str_id(updated.get("org_id")),
                is_owner=updated.get("is_owner", False),
                created_at=updated.get("created_at", now_utc).isoformat(),
            )

        user_doc = {
            "email_normalized": normalized_email,
            "password_hash": hash_password(req.password),
            "display_name": req.display_name.strip(),
            "role": req.role,
            "org_id": target_org_oid,
            "is_owner": req.role == "owner",
            "is_active": True,
            "created_at": now_utc,
            "updated_at": now_utc,
            "is_deleted": False,
            "deleted_at": None,
        }
        res = await self.repo.insert(user_doc)
        user_id = str(res.inserted_id)

        return UserOut(
            id=user_id,
            email=user_doc["email_normalized"],
            display_name=user_doc["display_name"],
            role=user_doc["role"],
            is_active=True,
            org_id=to_str_id(user_doc["org_id"]),
            is_owner=user_doc["is_owner"],
            created_at=now_utc.isoformat(),
        )

    async def update_user(self, user_id: str, req: UserUpdate, current_user: dict | None = None) -> UserOut:
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise NotFoundError("User", user_id)

        # Enforce strict organization isolation
        actor_org_oid = to_object_id(current_user.get("org_id")) if current_user else None
        target_org_oid = to_object_id(user.get("org_id"))
        if actor_org_oid and target_org_oid != actor_org_oid:
            raise NotFoundError("User", user_id)

        # Requirement 1: Organization owner cannot delete himself or change his role
        is_target_owner = user.get("is_owner") is True or user.get("role") == "owner"
        is_actor_target = current_user and str(current_user["_id"]) == str(user["_id"])

        org_scope = {"org_id": target_org_oid} if target_org_oid else {}

        if req.role is not None:
            if is_target_owner and req.role != "owner":
                raise ForbiddenError("Organization owner cannot change their role.")
            if is_actor_target and current_user.get("is_owner") and req.role != "owner":
                raise ForbiddenError("Organization owner cannot change their role.")

            # Admin checks within organization
            if user.get("role") == "admin" and req.role != "admin":
                admin_count = await self.repo.count({"role": "admin", "is_active": True, **org_scope})
                if admin_count <= 1:
                    raise ForbiddenError("Cannot demote the last remaining active admin.")

        if req.is_active is not None:
            if is_target_owner and not req.is_active:
                raise ForbiddenError("Organization owner cannot be deactivated.")
            if is_actor_target and current_user.get("is_owner") and not req.is_active:
                raise ForbiddenError("Organization owner cannot deactivate their own account.")

            if user.get("role") == "admin" and not req.is_active:
                admin_count = await self.repo.count({"role": "admin", "is_active": True, **org_scope})
                if admin_count <= 1:
                    raise ForbiddenError("Cannot deactivate the last remaining active admin.")

        update_fields: dict = {}
        if req.display_name is not None:
            update_fields["display_name"] = req.display_name.strip()
        if req.role is not None:
            update_fields["role"] = req.role
        if req.is_active is not None:
            update_fields["is_active"] = req.is_active

        if update_fields:
            update_fields["updated_at"] = datetime.now(timezone.utc)
            await self.repo.update_user(user_id, update_fields)

        updated = await self.repo.get_by_id(user_id)
        assert updated is not None
        return UserOut(
            id=str(updated["_id"]),
            email=updated["email_normalized"],
            display_name=updated.get("display_name", updated["email_normalized"]),
            role=updated.get("role", "analyst"),
            is_active=updated.get("is_active", True),
            org_id=to_str_id(updated.get("org_id")),
            is_owner=updated.get("is_owner", updated.get("role") == "owner"),
            created_at=updated.get("created_at", datetime.now(timezone.utc)).isoformat(),
        )

    async def delete_user(self, user_id: str, current_user: dict | None = None) -> None:
        user = await self.repo.get_by_id(user_id)
        if not user:
            return  # Idempotent delete

        # Enforce strict organization isolation
        actor_org_oid = to_object_id(current_user.get("org_id")) if current_user else None
        target_org_oid = to_object_id(user.get("org_id"))
        if actor_org_oid and target_org_oid != actor_org_oid:
            raise NotFoundError("User", user_id)

        # Requirement 1: Organization owner cannot delete himself or change his role
        is_target_owner = user.get("is_owner") is True or user.get("role") == "owner"
        is_actor_target = current_user and str(current_user["_id"]) == str(user["_id"])

        if is_target_owner:
            raise ForbiddenError("Organization owner cannot be deleted.")
        if is_actor_target and current_user.get("is_owner"):
            raise ForbiddenError("Organization owner cannot delete themselves.")

        org_scope = {"org_id": target_org_oid} if target_org_oid else {}
        if user.get("role") == "admin":
            admin_count = await self.repo.count({"role": "admin", "is_active": True, **org_scope})
            if admin_count <= 1:
                raise ForbiddenError("Cannot delete the last remaining active admin.")

        # Requirement 2: Soft delete marks is_deleted with timestamp and hides from user queries
        await self.repo.soft_delete(ObjectId(user_id) if ObjectId.is_valid(user_id) else user_id)
