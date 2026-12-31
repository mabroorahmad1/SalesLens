import pytest
from app.core.security import validate_injection_proof_password
from app.features.users.service import UserService
from app.features.users.schemas import UserUpdate
from app.shared.errors import ForbiddenError


def test_injection_proof_password_valid():
    # Valid strong passwords
    assert validate_injection_proof_password("AdminPass12345!") == "AdminPass12345!"
    assert validate_injection_proof_password("MySecureP@ssw0rd2026") == "MySecureP@ssw0rd2026"


def test_injection_proof_password_rejects_injections():
    # Rejects null bytes
    with pytest.raises(ValueError, match="forbidden control or null characters"):
        validate_injection_proof_password("Password123\x00")

    # Rejects NoSQL injection operators
    with pytest.raises(ValueError, match="suspicious characters or injection keywords"):
        validate_injection_proof_password("Password$ne123")

    with pytest.raises(ValueError, match="suspicious characters or injection keywords"):
        validate_injection_proof_password("pass$where123")

    # Rejects SQL injection operators
    with pytest.raises(ValueError, match="suspicious characters or injection keywords"):
        validate_injection_proof_password("admin' OR '1'='1")

    with pytest.raises(ValueError, match="suspicious characters or injection keywords"):
        validate_injection_proof_password("pass; DROP TABLE users;--")

    # Rejects script injection
    with pytest.raises(ValueError, match="suspicious characters or injection keywords"):
        validate_injection_proof_password("pass<script>alert(1)</script>")

    # Rejects short password
    with pytest.raises(ValueError, match="at least 8 characters"):
        validate_injection_proof_password("short")


class DummyUserRepo:
    def __init__(self, users: dict):
        self.users = users
        self.soft_deleted = []

    async def get_by_id(self, user_id: str):
        return self.users.get(user_id)

    async def count(self, query: dict):
        return sum(1 for u in self.users.values() if u.get("role") == query.get("role") and u.get("is_active"))

    async def update_user(self, user_id: str, fields: dict):
        if user_id in self.users:
            self.users[user_id].update(fields)
            return True
        return False

    async def soft_delete(self, user_id):
        self.soft_deleted.append(str(user_id))
        if str(user_id) in self.users:
            self.users[str(user_id)]["is_deleted"] = True
            return True
        return False


@pytest.mark.asyncio
async def test_owner_cannot_change_own_role_or_be_demoted():
    repo = DummyUserRepo({
        "owner_1": {
            "_id": "owner_1",
            "email_normalized": "owner@company.com",
            "role": "owner",
            "is_owner": True,
            "is_active": True,
        }
    })
    service = UserService(repo)
    owner_user = repo.users["owner_1"]

    # Owner attempts to demote own role to analyst -> MUST FAIL
    with pytest.raises(ForbiddenError, match="Organization owner cannot change their role"):
        await service.update_user(
            user_id="owner_1",
            req=UserUpdate(role="analyst"),
            current_user=owner_user,
        )


@pytest.mark.asyncio
async def test_owner_cannot_delete_themselves_or_be_deleted():
    repo = DummyUserRepo({
        "owner_1": {
            "_id": "owner_1",
            "email_normalized": "owner@company.com",
            "role": "owner",
            "is_owner": True,
            "is_active": True,
        }
    })
    service = UserService(repo)
    owner_user = repo.users["owner_1"]

    # Owner attempts to delete themselves -> MUST FAIL
    with pytest.raises(ForbiddenError, match="Organization owner cannot"):
        await service.delete_user(user_id="owner_1", current_user=owner_user)

    # Assert repo never soft deleted the owner
    assert "owner_1" not in repo.soft_deleted


@pytest.mark.asyncio
async def test_soft_delete_preserves_records_with_flag_and_timestamp():
    from app.shared.soft_delete_repo import SoftDeleteRepository
    from datetime import datetime

    class FakeCollection:
        def __init__(self):
            self.docs = {}

        async def insert_one(self, doc, session=None):
            self.docs[doc["_id"]] = doc
            class Res:
                inserted_id = doc["_id"]
            return Res()

        async def update_one(self, filter_q, update_q, session=None):
            doc_id = filter_q.get("_id")
            if doc_id in self.docs:
                if filter_q.get("is_deleted") is False and self.docs[doc_id].get("is_deleted") is True:
                    class EmptyRes:
                        modified_count = 0
                    return EmptyRes()
                for k, v in update_q.get("$set", {}).items():
                    self.docs[doc_id][k] = v
                class OkRes:
                    modified_count = 1
                return OkRes()
            class MissRes:
                modified_count = 0
            return MissRes()

        def find(self, filter_q, **kwargs):
            class FakeCursor:
                def __init__(self, data):
                    self.data = data
                async def to_list(self, length=None):
                    return self.data
            matches = [
                d for d in self.docs.values()
                if (filter_q.get("is_deleted") is None or d.get("is_deleted") == filter_q.get("is_deleted"))
            ]
            return FakeCursor(matches)

    fake_col = FakeCollection()
    repo = SoftDeleteRepository(fake_col)

    # Insert an object
    await repo.insert({"_id": "rec_1", "name": "Active Record"})
    
    # 1. Verify it's initially active and is_deleted is False
    active_items = await repo.find({})
    assert len(active_items) == 1
    assert active_items[0]["is_deleted"] is False
    assert active_items[0]["deleted_at"] is None

    # 2. Soft delete it
    success = await repo.soft_delete("rec_1")
    assert success is True

    # 3. Verify it's hidden from normal find
    active_items_after = await repo.find({})
    assert len(active_items_after) == 0

    # 4. Verify record is STILL PRESERVED in database with is_deleted=True and timestamp
    raw_doc = fake_col.docs["rec_1"]
    assert raw_doc["is_deleted"] is True
    assert isinstance(raw_doc["deleted_at"], datetime)


@pytest.mark.asyncio
async def test_add_member_existing_user_overwrite_rules():
    from app.features.users.schemas import UserCreate
    from app.shared.errors import ConflictError, ForbiddenError
    from app.core.security import verify_password

    class FakeCol:
        def __init__(self, users_dict):
            self.users = users_dict

        async def update_one(self, filter_q, update_q):
            user_id = filter_q.get("_id")
            if user_id in self.users:
                for k, v in update_q.get("$set", {}).items():
                    self.users[user_id][k] = v

    class FakeUserRepo:
        def __init__(self, users_dict):
            self.users = users_dict
            self._collection = FakeCol(self.users)

        async def get_by_email(self, email):
            for u in self.users.values():
                if u["email_normalized"] == email.strip().lower():
                    return u
            return None

        async def get_by_id(self, user_id):
            return self.users.get(user_id)

        async def insert(self, doc):
            new_id = f"usr_{len(self.users) + 1}"
            doc["_id"] = new_id
            self.users[new_id] = doc
            class Res:
                inserted_id = new_id
            return Res()

    existing_user = {
        "_id": "usr_existing_123",
        "email_normalized": "member@company.com",
        "display_name": "Original Member",
        "password_hash": "old_hash",
        "role": "analyst",
        "is_owner": False,
        "is_active": True,
        "is_deleted": False,
    }
    repo = FakeUserRepo({"usr_existing_123": existing_user})
    service = UserService(repo)

    # 1. Without overwrite flag -> MUST raise ConflictError("This user is already a member of your team.")
    with pytest.raises(ConflictError, match="This user is already a member of your team."):
        await service.create_user(
            req=UserCreate(
                email="member@company.com",
                display_name="Updated Member",
                password="NewPass12345!",
                confirm_password="NewPass12345!",
                role="admin",
                overwrite_if_exists=False,
            )
        )

    # 2. With overwrite flag -> MUST preserve exact same _id and update password/details
    result = await service.create_user(
        req=UserCreate(
            email="member@company.com",
            display_name="Updated Member",
            password="NewPass12345!",
            confirm_password="NewPass12345!",
            role="admin",
            overwrite_if_exists=True,
        )
    )
    assert result.id == "usr_existing_123"  # ID did NOT change!
    assert result.display_name == "Updated Member"
    assert result.role == "admin"
    assert verify_password("NewPass12345!", repo.users["usr_existing_123"]["password_hash"])

    # 3. Attempting to overwrite organization owner -> MUST raise ForbiddenError
    repo.users["owner_456"] = {
        "_id": "owner_456",
        "email_normalized": "owner@company.com",
        "display_name": "Org Owner",
        "password_hash": "owner_hash",
        "role": "owner",
        "is_owner": True,
        "is_active": True,
    }
    with pytest.raises(ForbiddenError, match="Organization owner account cannot be modified"):
        await service.create_user(
            req=UserCreate(
                email="owner@company.com",
                display_name="Malicious Hijack",
                password="NewPass12345!",
                confirm_password="NewPass12345!",
                role="admin",
                overwrite_if_exists=True,
            )
        )


@pytest.mark.asyncio
async def test_auth_login_rejects_inactive_user():
    from app.features.auth.service import AuthService
    from app.features.auth.schemas import LoginRequest
    from app.shared.errors import UnauthorizedError

    class MockUserRepo:
        async def get_by_email(self, email: str):
            return {
                "_id": "inactive_1",
                "email_normalized": "inactive@company.com",
                "password_hash": "$argon2id$v=19$m=65536,t=3,p=4$somehash",
                "is_active": False,
                "is_deleted": False,
            }

    service = AuthService(user_repo=MockUserRepo())
    with pytest.raises(UnauthorizedError, match="Invalid email or password"):
        await service.login(LoginRequest(email="inactive@company.com", password="Password123!"))


@pytest.mark.asyncio
async def test_get_current_user_dependency_rejects_unauthenticated():
    from app.features.auth.dependencies import get_current_user
    from app.shared.errors import UnauthorizedError

    class DummyRepo:
        pass

    with pytest.raises(UnauthorizedError, match="Missing authentication token"):
        await get_current_user(authorization=None, session=None, user_repo=DummyRepo())


@pytest.mark.asyncio
async def test_analyst_permissions_allow_csv_upload():
    from app.features.auth.dependencies import require_permission
    from app.shared.errors import ForbiddenError

    analyst_user = {"_id": "usr_analyst", "role": "analyst", "display_name": "Data Analyst"}

    # Analyst MUST be allowed to create imports (upload CSV), read imports, and retry imports
    perm_create = require_permission("import:create")
    res = await perm_create(current_user=analyst_user)
    assert res["role"] == "analyst"

    perm_read = require_permission("import:read")
    res_read = await perm_read(current_user=analyst_user)
    assert res_read["role"] == "analyst"

    perm_retry = require_permission("import:retry")
    res_retry = await perm_retry(current_user=analyst_user)
    assert res_retry["role"] == "analyst"

    # Analyst MUST NOT be allowed to manage users
    perm_user_manage = require_permission("user:manage")
    with pytest.raises(ForbiddenError, match="Role 'analyst' cannot perform action 'user:manage'"):
        await perm_user_manage(current_user=analyst_user)




