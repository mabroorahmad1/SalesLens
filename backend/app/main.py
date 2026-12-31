from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from app.core.config import settings
from app.core.database import close_client, get_database
from app.features.auth.router import router as auth_router
from app.features.imports.router import router as imports_router
from app.features.orders.router import router as orders_router
from app.features.reports.router import router as reports_router
from app.features.users.router import router as users_router
from app.shared.errors import AppError


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Startup: ensure MongoDB indexes and schema validators exist
    try:
        from scripts.ensure_indexes import ensure_indexes
        await ensure_indexes(close_on_finish=False)
    except Exception:
        pass

    # Startup: background ingestion worker with auto-restart supervision
    import asyncio
    from app.features.imports.worker import ImportWorker

    stop_event = asyncio.Event()
    active_worker: ImportWorker | None = None

    async def supervised_worker_loop() -> None:
        nonlocal active_worker
        while not stop_event.is_set():
            active_worker = ImportWorker()
            try:
                await active_worker.run(install_signal_handlers=False)
            except asyncio.CancelledError:
                break
            except Exception:
                pass
            if not stop_event.is_set():
                await asyncio.sleep(1.0)

    worker_task = asyncio.create_task(supervised_worker_loop())
    try:
        yield
    finally:
        stop_event.set()
        if active_worker is not None:
            active_worker.is_running = False
        worker_task.cancel()
        close_client()


app = FastAPI(
    title="SalesLens API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=r"^https://.*\.onrender\.com$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Session-Token", "X-RateLimit-Limit", "X-RateLimit-Remaining", "Retry-After"],
)

from app.core.rate_limit import rate_limit_middleware
from app.core.security_middleware import security_headers_and_injection_middleware

# Rate Limiting & URL Tampering / Injection / Security Headers Middleware
app.middleware("http")(security_headers_and_injection_middleware)
app.middleware("http")(rate_limit_middleware)


from fastapi.exceptions import RequestValidationError

# Exception handler for domain errors
@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": exc.code,
                "message": exc.message,
                "details": exc.details,
            }
        },
    )


# Exception handler for input validation errors (FastAPI / Pydantic)
@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    messages = []
    for err in exc.errors():
        msg = err.get("msg", "Invalid value")
        if "Value error," in msg:
            clean_msg = msg.replace("Value error,", "").strip()
        else:
            clean_msg = msg
        messages.append(clean_msg)

    primary_message = messages[0] if messages else "Invalid input provided. Please check all fields."
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": primary_message,
                "details": None,
            }
        },
    )


from pymongo.errors import PyMongoError, OperationFailure

# Database exception handler: cleanly explains database issues without exposing internal stack traces or vendors
@app.exception_handler(PyMongoError)
async def pymongo_error_handler(_: Request, exc: PyMongoError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={
            "error": {
                "code": "DATABASE_ERROR",
                "message": "Database service is temporarily unavailable. Please try again shortly.",
                "details": None,
            }
        },
    )


# Fallback exception handler: never exposes system internals or system stack traces
@app.exception_handler(Exception)
async def general_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected error occurred while processing your request. Please try again.",
                "details": None,
            }
        },
    )


# Health & Readiness checks
@app.get("/health", tags=["System"])
async def health_check() -> dict:
    return {"status": "ok", "env": settings.app_env}


@app.get("/ready", tags=["System"])
async def readiness_check(response: Response) -> dict:
    try:
        db = get_database()
        await db.command("ping")
        return {"status": "ready", "database": "connected"}
    except Exception:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {"status": "not_ready", "reason": "Database service is temporarily unavailable."}


# Feature Routers Registration
api_prefix = "/api/v1"
app.include_router(auth_router, prefix=api_prefix)
app.include_router(users_router, prefix=api_prefix)
app.include_router(imports_router, prefix=api_prefix)
app.include_router(orders_router, prefix=api_prefix)
app.include_router(reports_router, prefix=api_prefix)

# SPA Static Files & Client-Side Navigation Fallback
# Multi-location resolution handles local dev, root execution, Docker (/app), and Render paths
candidate_dirs = [
    Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
    Path.cwd() / "frontend" / "dist",
    Path.cwd() / "dist",
    Path("/app/frontend/dist"),
]
dist_dir = next((d for d in candidate_dirs if d.exists() and (d / "index.html").exists()), None)

if dist_dir and dist_dir.exists() and (dist_dir / "index.html").exists():
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        # Exclude API, docs, and system endpoints from catch-all
        if full_path.startswith("api/") or full_path in ("health", "ready", "docs", "redoc", "openapi.json"):
            return JSONResponse(
                status_code=status.HTTP_404_NOT_FOUND,
                content={"error": {"code": "NOT_FOUND", "message": f"Resource '/{full_path}' was not found.", "details": None}},
            )

        # Check for physical static files in dist root (e.g. logo, favicon)
        if full_path:
            static_file = dist_dir / full_path
            if static_file.is_file():
                return FileResponse(str(static_file))

        # Return index.html for all client-side routes
        return FileResponse(str(dist_dir / "index.html"))


