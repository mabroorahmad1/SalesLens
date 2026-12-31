from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from app.features.auth.dependencies import require_permission
from app.features.reports.service import ReportService

router = APIRouter(
    prefix="/reports",
    tags=["Reports"],
    dependencies=[Depends(require_permission("report:read"))],
)


def get_report_service() -> ReportService:
    return ReportService()


@router.get("/kpis")
async def get_kpis(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    region: str | None = None,
    channel: str | None = None,
    category: str | None = None,
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> dict:
    return await service.get_kpis(date_from, date_to, region, channel, category, org_id=current_user.get("org_id"))


@router.get("/trend")
async def get_sales_trend(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    granularity: str = Query(default="day", pattern="^(day|week|month)$"),
    region: str | None = None,
    channel: str | None = None,
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_sales_trend(
        date_from, date_to, granularity, region, channel, org_id=current_user.get("org_id")
    )


@router.get("/products")
async def get_top_products(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    limit: int = Query(default=10, ge=1, le=100),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_top_products(date_from, date_to, limit, org_id=current_user.get("org_id"))


@router.get("/customers")
async def get_top_customers(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    limit: int = Query(default=10, ge=1, le=100),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_top_customers(date_from, date_to, limit, org_id=current_user.get("org_id"))


@router.get("/regions")
async def get_regional_breakdown(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_regional_breakdown(date_from, date_to, org_id=current_user.get("org_id"))


@router.get("/channels")
async def get_channel_breakdown(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_channel_breakdown(date_from, date_to, org_id=current_user.get("org_id"))


@router.get("/status")
async def get_status_breakdown(
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> list[dict]:
    return await service.get_status_breakdown(date_from, date_to, org_id=current_user.get("org_id"))


@router.get(
    "/export.csv",
    dependencies=[Depends(require_permission("report:export"))],
)
async def export_report_csv(
    report_type: str = Query(default="products", pattern="^(products|trend|regions|channels|status)$"),
    date_from: datetime = Query(default_factory=lambda: datetime.now(timezone.utc) - timedelta(days=30)),
    date_to: datetime = Query(default_factory=lambda: datetime.now(timezone.utc)),
    service: ReportService = Depends(get_report_service),
    current_user: dict = Depends(require_permission("report:export")),
) -> StreamingResponse:
    stream = service.stream_report_csv(report_type, date_from, date_to, org_id=current_user.get("org_id"))
    return StreamingResponse(
        stream,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="report_{report_type}.csv"'},
    )

