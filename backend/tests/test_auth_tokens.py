from app.core.security import (
    create_session_token,
    decode_session_token,
    hash_password,
    verify_password,
)


def test_argon2id_password_hashing():
    pw = "SuperSecurePassword123!"
    hashed = hash_password(pw)
    assert hashed != pw
    assert verify_password(pw, hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_jwt_session_token_claims():
    user_id = "user_64f9b87a123"
    token = create_session_token(user_id)
    claims = decode_session_token(token)

    assert claims is not None
    assert claims["sub"] == user_id
    assert "exp" in claims
    assert "iat" in claims
    assert "jti" in claims
    # CodingRules Section 7: Do NOT put roles, permissions, or tenant IDs in the token
    assert "role" not in claims
    assert "permissions" not in claims


def test_jwt_tampered_token_rejected():
    token = create_session_token("valid_user")
    tampered = token[:-4] + "abcd"
    assert decode_session_token(tampered) is None

