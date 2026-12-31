from datetime import datetime, timedelta, timezone
import re
from uuid import uuid4
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from app.core.config import settings

_hasher = PasswordHasher()

INJECTION_PATTERNS = [
    # Mongo / NoSQL operators
    re.compile(r"(\$(?:gt|gte|lt|lte|ne|eq|in|nin|or|and|not|nor|where|regex|expr|mod|all|size|elemMatch))", re.IGNORECASE),
    re.compile(r"(tojson\(|sleep\(|db\.)", re.IGNORECASE),
    # SQL injection comments and union attacks
    re.compile(r"(--|/\*|\*/|;\s*drop\b|;\s*delete\b|;\s*insert\b|union\s+select|'\s*or\s*['\d]|\"\s*or\s*[\"\d])", re.IGNORECASE),
    # XSS script execution attempts
    re.compile(r"(<script|javascript:|onload=|onerror=|<iframe|<svg)", re.IGNORECASE),
]


def validate_injection_proof_password(password: str) -> str:
    """
    Enforces strict injection-proof validation:
    1. Must be a primitive string (prevents NoSQL dictionary payload injection).
    2. Length between 8 and 128 characters (prevents hash/DoS exhaustion).
    3. Rejects null bytes and ASCII control characters (0-31, 127).
    4. Rejects NoSQL injection operators, JavaScript evaluation triggers, SQL injection comments, and script tags.
    """
    if not isinstance(password, str):
        raise ValueError("Password must be a valid string.")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(password) > 128:
        raise ValueError("Password exceeds maximum allowed length of 128 characters.")

    for ch in password:
        code = ord(ch)
        if code < 32 or code == 127:
            raise ValueError("Password contains forbidden control or null characters.")

    for pattern in INJECTION_PATTERNS:
        if pattern.search(password):
            raise ValueError("Password contains suspicious characters or injection keywords.")

    return password


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return _hasher.verify(hashed_password, plain_password)
    except VerifyMismatchError:
        return False


def create_session_token(user_id: str) -> str:
    now_utc = datetime.now(timezone.utc)
    lifetime = timedelta(hours=settings.session_hours)
    claims = {
        "sub": str(user_id),
        "iat": now_utc,
        "exp": now_utc + lifetime,
        "jti": uuid4().hex,
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm="HS256")


def decode_session_token(token: str) -> dict | None:
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["sub", "exp", "iat", "jti"]},
        )
    except jwt.PyJWTError:
        return None


def is_suspicious_input(val: str) -> bool:
    """Inspects arbitrary string inputs for XSS, SQL injection, and NoSQL injection attempts."""
    if not isinstance(val, str):
        return False
    for pattern in INJECTION_PATTERNS:
        if pattern.search(val):
            return True
    return False


def should_refresh_token(claims: dict, refresh_window_seconds: int = 900) -> bool:
    """
    Determines if a valid session token should be refreshed automatically.
    Refreshes if the token was issued more than `refresh_window_seconds` (default 15 minutes) ago.
    """
    iat = claims.get("iat")
    if not iat:
        return True
    if isinstance(iat, (int, float)):
        issued_at = datetime.fromtimestamp(iat, tz=timezone.utc)
    elif isinstance(iat, datetime):
        issued_at = iat if iat.tzinfo else iat.replace(tzinfo=timezone.utc)
    else:
        return True

    now_utc = datetime.now(timezone.utc)
    return (now_utc - issued_at).total_seconds() >= refresh_window_seconds


def refresh_session_token(token: str) -> str | None:
    """Validates an active session token and re-issues a new token with an extended expiration and new jti."""
    claims = decode_session_token(token)
    if not claims or "sub" not in claims:
        return None
    return create_session_token(claims["sub"])


