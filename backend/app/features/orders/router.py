from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from app.features.auth.dependencies import require_permission
from app.features.orders.repository import OrderRepository
from app.features.orders.schemas import OrderLineOut
from app.features.orders.service import OrderService
from app.shared.pagination import CursorPage

router = APIRouter(
    prefix="/orders",
    tags=["Orders"],
    dependencies=[Depends(require_permission("report:read"))],
)


def get_order_service(repo: OrderRepository = Depends()) -> OrderService:
    return OrderService(repo)


@router.get("/export.csv", dependencies=[Depends(require_permission("report:export"))])
async def export_orders_csv(
    region: str | None = None,
    channel: str | None = None,
    status: str | None = None,
    search: str | None = None,
    limit: int = Query(default=10000, ge=1, le=50000),
    service: OrderService = Depends(get_order_service),
    current_user: dict = Depends(require_permission("report:export")),
) -> StreamingResponse:
    stream = service.stream_orders_csv(
        region=region,
        channel=channel,
        status=status,
        search=search,
        limit=limit,
        org_id=current_user.get("org_id"),
    )
    return StreamingResponse(
        stream,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="orders_export.csv"'},
    )


@router.get("", response_model=CursorPage[OrderLineOut])
async def list_orders(
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    order_id: str | None = None,
    customer_id: str | None = None,
    product_sku: str | None = None,
    region: str | None = None,
    channel: str | None = None,
    status: str | None = None,
    search: str | None = None,
    service: OrderService = Depends(get_order_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> CursorPage[OrderLineOut]:
    # Return cursor paginated orders with total count scoped to the user's organization
    return await service.list_orders(
        cursor=cursor,
        limit=limit,
        order_id=order_id,
        customer_id=customer_id,
        product_sku=product_sku,
        region=region,
        channel=channel,
        status=status,
        search=search,
        org_id=current_user.get("org_id"),
    )


@router.get("/{order_id}", response_model=OrderLineOut)
async def get_order_detail(
    order_id: str,
    service: OrderService = Depends(get_order_service),
    current_user: dict = Depends(require_permission("report:read")),
) -> OrderLineOut:
    return await service.get_order_by_id(order_id, org_id=current_user.get("org_id"))

