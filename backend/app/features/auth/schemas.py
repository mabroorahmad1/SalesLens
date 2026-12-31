from pydantic import BaseModel, EmailStr, Field, field_validator, ValidationInfo
from app.core.security import validate_injection_proof_password


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_safety(cls, v: str) -> str:
        return validate_injection_proof_password(v)


class RegisterOrganizationRequest(BaseModel):
    org_name: str = Field(min_length=2, max_length=100)
    display_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def check_password_safety(cls, v: str) -> str:
        return validate_injection_proof_password(v)

    @field_validator("confirm_password")
    @classmethod
    def check_confirm_password(cls, v: str, info: ValidationInfo) -> str:
        if info.data and "password" in info.data and v != info.data["password"]:
            raise ValueError("Confirm password does not match.")
        return v


class UserSummary(BaseModel):
    id: str
    email: str
    display_name: str
    role: str
    is_active: bool
    org_id: str | None = None
    is_owner: bool = False
    org_name: str | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserSummary


