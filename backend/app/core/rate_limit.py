import time
from collections import defaultdict
from fastapi import Request, Response, status
from fastapi.responses import JSONResponse


class SlidingWindowRateLimiter:
    def __init__(self, requests_limit: int, window_seconds: int):
        self.requests_limit = requests_limit
        self.window_seconds = window_seconds
        # client_ip -> list of epoch timestamps
        self.records: dict[str, list[float]] = defaultdict(list)
        self.last_cleanup = time.time()

    def _cleanup(self, now: float) -> None:
        """Periodically purges expired entries to prevent memory growth."""
        if now - self.last_cleanup < 30:
            return
        self.last_cleanup = now
        expired_before = now - self.window_seconds
        keys_to_delete = []
        for key, timestamps in self.records.items():
            valid_stamps = [t for t in timestamps if t > expired_before]
            if valid_stamps:
                self.records[key] = valid_stamps
            else:
                keys_to_delete.append(key)
        for key in keys_to_delete:
            del self.records[key]

    def check_limit(self, client_key: str) -> tuple[bool, int, int]:
        """
        Returns (is_allowed, remaining_requests, retry_after_seconds).
        """
        now = time.time()
        self._cleanup(now)

        window_start = now - self.window_seconds
        stamps = [t for t in self.records[client_key] if t > window_start]
        self.records[client_key] = stamps

        if len(stamps) >= self.requests_limit:
            oldest_in_window = stamps[0]
            retry_after = max(1, int(self.window_seconds - (now - oldest_in_window)))
            return False, 0, retry_after

        # Record this request
        stamps.append(now)
        self.records[client_key] = stamps
        remaining = max(0, self.requests_limit - len(stamps))
        return True, remaining, 0


# Auth limiter: 10 attempts per minute per IP
auth_limiter = SlidingWindowRateLimiter(requests_limit=10, window_seconds=60)

# General API limiter: 240 requests per minute per IP
api_limiter = SlidingWindowRateLimiter(requests_limit=240, window_seconds=60)


def get_client_ip(request: Request) -> str:
    # Check X-Forwarded-For header if behind reverse proxy
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    return request.client.host if request.client else "127.0.0.1"


async def rate_limit_middleware(request: Request, call_next):
    # Only rate limit API requests
    path = request.url.path
    if not path.startswith("/api/v1/"):
        return await call_next(request)

    client_ip = get_client_ip(request)

    # Auth endpoints have strict limit against brute-force attacks
    if path in ("/api/v1/auth/login", "/api/v1/auth/register-organization"):
        allowed, remaining, retry_after = auth_limiter.check_limit(f"auth:{client_ip}")
        if not allowed:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": "10",
                    "X-RateLimit-Remaining": "0",
                },
                content={
                    "error": {
                        "code": "RATE_LIMIT_EXCEEDED",
                        "message": f"Too many authentication attempts. Please wait {retry_after} seconds before retrying.",
                        "details": {"retry_after": retry_after},
                    }
                },
            )
    else:
        # General API routes
        allowed, remaining, retry_after = api_limiter.check_limit(f"api:{client_ip}")
        if not allowed:
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": "240",
                    "X-RateLimit-Remaining": "0",
                },
                content={
                    "error": {
                        "code": "RATE_LIMIT_EXCEEDED",
                        "message": f"Request rate limit exceeded. Please wait {retry_after} seconds.",
                        "details": {"retry_after": retry_after},
                    }
                },
            )

    response: Response = await call_next(request)
    return response

