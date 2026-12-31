import urllib.parse
from fastapi import Request, Response, status
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.security import (
    decode_session_token,
    create_session_token,
    is_suspicious_input,
    should_refresh_token,
)


SUSPICIOUS_QUERY_PATTERNS = [
    "$where", "$gt", "$gte", "$lt", "$lte", "$ne", "$in", "$nin", "$regex", "$expr",
    "<script", "javascript:", "onerror=", "onload=", "document.cookie",
    "union select", "drop table", "1=1", "sleep("
]


def check_injection_in_url(raw_url: str) -> bool:
    decoded = urllib.parse.unquote(raw_url).lower()
    for pattern in SUSPICIOUS_QUERY_PATTERNS:
        if pattern in decoded:
            return True
    return False


async def security_headers_and_injection_middleware(request: Request, call_next):
    raw_query = request.url.query
    raw_path = request.url.path

    # URL Tampering & Injection Protection: Reject query or path with dangerous injection payloads
    if check_injection_in_url(raw_query) or check_injection_in_url(raw_path):
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={
                "error": {
                    "code": "INJECTION_ATTEMPT_BLOCKED",
                    "message": "Malformed request: injection pattern or suspicious payload detected in URL.",
                    "details": None,
                }
            },
        )

    # Process the request
    response: Response = await call_next(request)

    # 1. Essential Web Security Headers (OWASP Recommended)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"

    # Content Security Policy (allows app resources, fonts, and inline styles while preventing rogue script execution)
    csp = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline'; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com data:; "
        "img-src 'self' data: https:; "
        "connect-src 'self' http: https:; "
        "frame-ancestors 'none'; "
        "object-src 'none'; "
        "base-uri 'self';"
    )
    response.headers["Content-Security-Policy"] = csp

    # Disable caching for sensitive API responses to prevent local disk exposure
    if raw_path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"

    # 2. Sliding Auto-Refresh JWT Session Token
    # Check if incoming request had an active session token that needs refresh
    token: str | None = None
    auth_header = request.headers.get("authorization")
    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
    elif "session" in request.cookies:
        token = request.cookies["session"].strip()

    if token:
        claims = decode_session_token(token)
        if claims and "sub" in claims and should_refresh_token(claims, refresh_window_seconds=900):
            # Issue refreshed token
            refreshed_token = create_session_token(claims["sub"])
            # Provide refreshed token in header
            response.headers["X-Session-Token"] = refreshed_token
            # Slide HttpOnly cookie forward
            response.set_cookie(
                key="session",
                value=refreshed_token,
                max_age=settings.session_hours * 3600,
                httponly=True,
                samesite="strict",
                secure=settings.app_env == "production",
            )

    return response

