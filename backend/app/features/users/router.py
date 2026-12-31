from fastapi import APIRouter, Depends, status
from app.features.auth.dependencies import get_current_user, require_permission
from app.features.users.repository import UserRepository
from app.features.users.schemas import UserCreate, UserOut, UserUpdate
from app.features.users.service import UserService

router = APIRouter(
    prefix="/users",
    tags=["Users"],
    dependencies=[Depends(require_permission("user:manage"))],
)


def get_user_service(repo: UserRepository = Depends()) -> UserService:
    return UserService(repo)


@router.get("", response_model=list[UserOut])
async def list_users(
    service: UserService = Depends(get_user_service),
    current_user: dict = Depends(get_current_user),
) -> list[UserOut]:
    org_id = current_user.get("org_id")
    return await service.list_users(org_id=org_id)


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
async def create_user(
    req: UserCreate,
    service: UserService = Depends(get_user_service),
    current_user: dict = Depends(get_current_user),
) -> UserOut:
    org_id = current_user.get("org_id")
    return await service.create_user(req, org_id=org_id)


@router.patch("/{user_id}", response_model=UserOut)
async def update_user(
    user_id: str,
    req: UserUpdate,
    service: UserService = Depends(get_user_service),
    current_user: dict = Depends(get_current_user),
) -> UserOut:
    return await service.update_user(user_id, req, current_user=current_user)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: str,
    service: UserService = Depends(get_user_service),
    current_user: dict = Depends(get_current_user),
) -> None:
    await service.delete_user(user_id, current_user=current_user)


