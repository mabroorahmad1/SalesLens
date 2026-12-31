from fastapi import APIRouter, Depends, File, UploadFile, status
from fastapi.responses import StreamingResponse
from app.features.auth.dependencies import require_permission
from app.features.imports.repository import ImportErrorRepository, ImportJobRepository
from app.features.imports.schemas import ImportErrorOut, ImportJobOut, UploadResponse
from app.features.imports.service import ImportService

router = APIRouter(prefix="/imports", tags=["Imports"])


def get_import_service(
    job_repo: ImportJobRepository = Depends(),
    error_repo: ImportErrorRepository = Depends(),
) -> ImportService:
    return ImportService(job_repo, error_repo)


@router.post(
    "",
    response_model=UploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(require_permission("import:create"))],
)
@router.post(
    "/upload",
    response_model=UploadResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(require_permission("import:create"))],
)
async def upload_csv(
    file: UploadFile = File(...),
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:create")),
) -> UploadResponse:
    async def chunk_stream():
        while chunk := await file.read(1024 * 1024):  # 1MB chunks
            yield chunk

    return await service.handle_upload(
        filename=file.filename or "upload.csv",
        content_stream=chunk_stream(),
        user_id=current_user["_id"],
        org_id=current_user.get("org_id"),
    )


@router.get(
    "",
    response_model=list[ImportJobOut],
    dependencies=[Depends(require_permission("import:read"))],
)
async def list_imports(
    limit: int = 50,
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:read")),
) -> list[ImportJobOut]:
    return await service.list_jobs(limit=limit, org_id=current_user.get("org_id"))


@router.get(
    "/{job_id}",
    response_model=ImportJobOut,
    dependencies=[Depends(require_permission("import:read"))],
)
async def get_import_detail(
    job_id: str,
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:read")),
) -> ImportJobOut:
    return await service.get_job_detail(job_id, org_id=current_user.get("org_id"))


@router.get(
    "/{job_id}/errors",
    response_model=list[ImportErrorOut],
    dependencies=[Depends(require_permission("import:read"))],
)
async def get_import_errors(
    job_id: str,
    code: str | None = None,
    column: str | None = None,
    skip: int = 0,
    limit: int = 50,
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:read")),
) -> list[ImportErrorOut]:
    return await service.get_job_errors(
        job_id,
        code=code,
        column=column,
        skip=skip,
        limit=limit,
        org_id=current_user.get("org_id"),
    )


@router.get(
    "/{job_id}/errors.csv",
    dependencies=[Depends(require_permission("import:read"))],
)
async def download_errors_csv(
    job_id: str,
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:read")),
) -> StreamingResponse:
    # Verify organization ownership eagerly so a 404 is returned before streaming starts
    await service.get_job_detail(job_id, org_id=current_user.get("org_id"))
    csv_stream = service.stream_errors_csv(job_id, org_id=current_user.get("org_id"))
    return StreamingResponse(
        csv_stream,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="errors_{job_id}.csv"'},
    )


@router.post(
    "/{job_id}/retry",
    response_model=ImportJobOut,
    dependencies=[Depends(require_permission("import:retry"))],
)
async def retry_import(
    job_id: str,
    service: ImportService = Depends(get_import_service),
    current_user: dict = Depends(require_permission("import:retry")),
) -> ImportJobOut:
    return await service.retry_job(job_id, org_id=current_user.get("org_id"))

