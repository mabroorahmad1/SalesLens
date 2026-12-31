import pytest
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import (
    create_session_token,
    decode_session_token,
    should_refresh_token,
    refresh_session_token,
    is_suspicious_input,
)
from app.core.security_middleware import check_injection_in_url


def test_sliding_window_rate_limiter():
    limiter = SlidingWindowRateLimiter(requests_limit=3, window_seconds=2)
    client_ip = "192.168.1.100"

    # First 3 requests must be allowed
    allowed, rem, retry = limiter.check_limit(client_ip)
    assert allowed is True
    assert rem == 2

    allowed, rem, retry = limiter.check_limit(client_ip)
    assert allowed is True
    assert rem == 1

    allowed, rem, retry = limiter.check_limit(client_ip)
    assert allowed is True
    assert rem == 0

    # 4th request must be rejected with 429 retry-after
    allowed, rem, retry = limiter.check_limit(client_ip)
    assert allowed is False
    assert rem == 0
    assert retry >= 1


def test_suspicious_injection_patterns_detected():
    # XSS attempts
    assert is_suspicious_input("<script>alert(1)</script>") is True
    assert is_suspicious_input("javascript:evil()") is True
    assert is_suspicious_input("<img src=x onerror=alert(1)>") is True

    # NoSQL injection attempts
    assert is_suspicious_input("$where") is True
    assert is_suspicious_input("$gt") is True
    assert is_suspicious_input("$ne") is True

    # SQL injection attempts
    assert is_suspicious_input("' or 1=1--") is True
    assert is_suspicious_input("union select") is True
    assert is_suspicious_input("; drop table users") is True

    # Clean input
    assert is_suspicious_input("normal-search-query") is False
    assert is_suspicious_input("ORD-2026-1002") is False
    assert is_suspicious_input("john.doe@company.com") is False


def test_url_injection_checker():
    assert check_injection_in_url("/orders?search=%24where") is True
    assert check_injection_in_url("/orders?search=%3Cscript%3E") is True
    assert check_injection_in_url("/orders?search=union%20select") is True
    assert check_injection_in_url("/orders?search=valid-query") is False


def test_auto_refreshing_session_token():
    user_id = "user_64f9b87a999"
    token = create_session_token(user_id)
    claims = decode_session_token(token)
    assert claims is not None
    assert claims["sub"] == user_id

    # Refresh session token
    refreshed = refresh_session_token(token)
    assert refreshed is not None
    assert refreshed != token  # New token has unique jti and fresh timestamp

    refreshed_claims = decode_session_token(refreshed)
    assert refreshed_claims is not None
    assert refreshed_claims["sub"] == user_id
    assert refreshed_claims["jti"] != claims["jti"]

