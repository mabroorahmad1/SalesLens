from pydantic import BaseModel, EmailStr, Field, field_validator, ValidationInfo
from app.core.security import validate_injection_proof_password


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str | None = Field(default=None, min_length=8, max_length=128)
    display_name: str = Field(min_length=2, max_length=100)
    role: str = Field(default="analyst", pattern="^(owner|admin|analyst)$")
    org_id: str | None = None
    overwrite_if_exists: bool = False

    @field_validator("password")
    @classmethod
    def check_password_safety(cls, v: str) -> str:
        return validate_injection_proof_password(v)

    @field_validator("confirm_password")
    @classmethod
    def check_confirm_password(cls, v: str | None, info: ValidationInfo) -> str | None:
        if v is not None and info.data and "password" in info.data and v != info.data["password"]:
            raise ValueError("Confirm password does not match initial password.")
        return v


class UserUpdate(BaseModel):
    display_name: str | None = None
    role: str | None = Field(default=None, pattern="^(owner|admin|analyst)$")
    is_active: bool | None = None


class UserOut(BaseModel):
    id: str
    email: str
    display_name: str
    role: str
    is_active: bool
    org_id: str | None = None
    is_owner: bool = False
    created_at: str


