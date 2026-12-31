from collections.abc import Callable
from fastapi import Cookie, Depends, Header
from app.core.security import decode_session_token
from app.features.users.repository import UserRepository
from app.shared.errors import ForbiddenError, UnauthorizedError

PERMISSION_MATRIX = {
    "report:read": {"owner", "admin", "analyst"},
    "report:export": {"owner", "admin", "analyst"},
    "import:read": {"owner", "admin", "analyst"},
    "import:create": {"owner", "admin", "analyst"},
    "import:retry": {"owner", "admin", "analyst"},
    "user:manage": {"owner", "admin"},
    "org:manage": {"owner"},
}


async def get_current_user(
    authorization: str | None = Header(default=None),
    session: str | None = Cookie(default=None),
    user_repo: UserRepository = Depends(),
) -> dict:
    token: str | None = None
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
    elif session:
        token = session.strip()

    if not token:
        raise UnauthorizedError("Missing authentication token or session cookie.")

    claims = decode_session_token(token)
    if not claims or "sub" not in claims:
        raise UnauthorizedError("Session has expired or is invalid.")

    user = await user_repo.get_by_id(claims["sub"])
    if not user or not user.get("is_active", True) or user.get("is_deleted", False):
        raise UnauthorizedError("User is inactive or deleted.")

    return user


def require_permission(permission: str) -> Callable:
    async def permission_dependency(current_user: dict = Depends(get_current_user)) -> dict:
        role = current_user.get("role", "analyst")
        allowed_roles = PERMISSION_MATRIX.get(permission, set())
        if role not in allowed_roles:
            raise ForbiddenError(f"Role '{role}' cannot perform action '{permission}'.")
        return current_user

    return permission_dependency

