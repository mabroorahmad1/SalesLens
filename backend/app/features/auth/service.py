from datetime import datetime, timezone
from bson import ObjectId
from app.core.security import create_session_token, hash_password, verify_password
from app.features.auth.schemas import (
    LoginRequest,
    LoginResponse,
    RegisterOrganizationRequest,
    UserSummary,
)
from app.features.users.repository import OrganizationRepository, UserRepository
from app.shared.errors import ConflictError, UnauthorizedError
from app.shared.ids import to_object_id, to_str_id


class AuthService:
    def __init__(self, user_repo: UserRepository, org_repo: OrganizationRepository | None = None):
        self.user_repo = user_repo
        self.org_repo = org_repo or OrganizationRepository()

    async def login(self, req: LoginRequest) -> tuple[LoginResponse, str]:
        user = await self.user_repo.get_by_email(req.email)
        if not user or not user.get("is_active", True) or user.get("is_deleted", False):
            raise UnauthorizedError("Invalid email or password.")

        if not verify_password(req.password, user.get("password_hash", "")):
            raise UnauthorizedError("Invalid email or password.")

        user_id = str(user["_id"])
        token = create_session_token(user_id)
        org_name = None
        if user.get("org_id"):
            try:
                org = await self.org_repo.get_by_id(user["org_id"])
                if org:
                    org_name = org.get("name")
            except Exception:
                pass

        summary = UserSummary(
            id=user_id,
            email=user["email_normalized"],
            display_name=user.get("display_name", user["email_normalized"]),
            role=user.get("role", "analyst"),
            is_active=user.get("is_active", True),
            org_id=to_str_id(user.get("org_id")),
            is_owner=user.get("is_owner", False),
            org_name=org_name,
        )
        return LoginResponse(access_token=token, user=summary), token

    async def register_organization(self, req: RegisterOrganizationRequest) -> tuple[LoginResponse, str]:
        normalized_email = req.email.strip().lower()
        existing = await self.user_repo.get_by_email(normalized_email)
        if existing:
            raise ConflictError("An account with this email address already exists.")

        now_utc = datetime.now(timezone.utc)

        # 1. Create Organization
        org_doc = {
            "name": req.org_name.strip(),
            "created_at": now_utc,
            "updated_at": now_utc,
            "is_deleted": False,
            "deleted_at": None,
        }
        org_res = await self.org_repo.insert(org_doc)
        org_oid = to_object_id(org_res.inserted_id)

        # 2. Create Owner User with org_id stored strictly as BSON ObjectId
        user_doc = {
            "email_normalized": normalized_email,
            "password_hash": hash_password(req.password),
            "display_name": req.display_name.strip(),
            "role": "owner",
            "is_owner": True,
            "org_id": org_oid,
            "is_active": True,
            "created_at": now_utc,
            "updated_at": now_utc,
            "is_deleted": False,
            "deleted_at": None,
        }
        user_res = await self.user_repo.insert(user_doc)
        user_oid = to_object_id(user_res.inserted_id)

        # 3. Associate owner_user_id with org stored strictly as BSON ObjectId
        await self.org_repo._collection.update_one(
            {"_id": org_oid},
            {"$set": {"owner_user_id": user_oid, "updated_at": now_utc}},
        )

        user_id = str(user_oid)
        token = create_session_token(user_id)
        summary = UserSummary(
            id=user_id,
            email=normalized_email,
            display_name=user_doc["display_name"],
            role="owner",
            is_active=True,
            org_id=str(org_oid),
            is_owner=True,
            org_name=req.org_name.strip(),
        )
        return LoginResponse(access_token=token, user=summary), token


