from fastapi import APIRouter, Depends, Response, status
from app.features.auth.dependencies import get_current_user
from app.features.auth.schemas import (
    LoginRequest,
    LoginResponse,
    RegisterOrganizationRequest,
    UserSummary,
)
from app.features.auth.service import AuthService
from app.features.users.repository import OrganizationRepository, UserRepository
from app.core.config import settings
from app.shared.ids import to_str_id

router = APIRouter(prefix="/auth", tags=["Auth"])


def get_auth_service(
    user_repo: UserRepository = Depends(),
    org_repo: OrganizationRepository = Depends(),
) -> AuthService:
    return AuthService(user_repo, org_repo)


@router.post("/login", response_model=LoginResponse)
async def login(
    req: LoginRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
) -> LoginResponse:
    login_resp, token = await service.login(req)
    response.set_cookie(
        key="session",
        value=token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        samesite="strict",
        secure=settings.app_env == "production",
    )
    return login_resp


@router.post("/register-organization", response_model=LoginResponse, status_code=status.HTTP_201_CREATED)
async def register_organization(
    req: RegisterOrganizationRequest,
    response: Response,
    service: AuthService = Depends(get_auth_service),
) -> LoginResponse:
    login_resp, token = await service.register_organization(req)
    response.set_cookie(
        key="session",
        value=token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        samesite="strict",
        secure=settings.app_env == "production",
    )
    return login_resp


@router.post("/logout")
async def logout(response: Response) -> dict:
    response.delete_cookie(key="session")
    return {"message": "Logged out successfully."}


@router.post("/refresh")
async def refresh_session(
    response: Response,
    current_user: dict = Depends(get_current_user),
) -> dict:
    from app.core.security import create_session_token
    new_token = create_session_token(str(current_user["_id"]))
    response.set_cookie(
        key="session",
        value=new_token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        samesite="strict",
        secure=settings.app_env == "production",
    )
    return {
        "access_token": new_token,
        "token_type": "bearer",
        "expires_in": settings.session_hours * 3600,
    }


@router.get("/me", response_model=UserSummary)
async def get_me(
    current_user: dict = Depends(get_current_user),
    org_repo: OrganizationRepository = Depends(),
) -> UserSummary:
    org_name = None
    org_id = current_user.get("org_id")
    if org_id:
        try:
            org = await org_repo.get_by_id(org_id)
            if org:
                org_name = org.get("name")
        except Exception:
            pass

    return UserSummary(
        id=str(current_user["_id"]),
        email=current_user["email_normalized"],
        display_name=current_user.get("display_name", current_user["email_normalized"]),
        role=current_user.get("role", "analyst"),
        is_active=current_user.get("is_active", True),
        org_id=to_str_id(org_id),
        is_owner=current_user.get("is_owner", current_user.get("role") == "owner"),
        org_name=org_name,
    )


