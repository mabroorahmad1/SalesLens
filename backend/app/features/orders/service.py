import csv
import io
from typing import Any, AsyncIterator
from app.features.orders.repository import OrderRepository
from app.features.orders.schemas import OrderLineOut
from app.shared.errors import NotFoundError
from app.shared.ids import to_object_id
from app.shared.money import minor_units_to_decimal
from app.shared.pagination import CursorPage, decode_cursor, encode_cursor


class OrderService:
    def __init__(self, repo: OrderRepository):
        self.repo = repo

    def _to_out(self, d: dict) -> OrderLineOut:
        return OrderLineOut(
            id=str(d["_id"]),
            natural_key=d["natural_key"],
            order_id=d["order_id"],
            line_number=d["line_number"],
            ordered_at=d["ordered_at"].isoformat() if hasattr(d["ordered_at"], "isoformat") else str(d["ordered_at"]),
            customer_id=d.get("customer_id", ""),
            customer_name=d.get("customer_name", ""),
            product_sku=d.get("product_sku", ""),
            product_name=d.get("product_name", ""),
            category=d.get("category", "Uncategorized"),
            quantity=d["quantity"],
            unit_price=float(minor_units_to_decimal(d.get("unit_price_minor", 0))),
            discount=float(minor_units_to_decimal(d.get("discount_minor", 0))),
            line_total=float(minor_units_to_decimal(d.get("line_total_minor", 0))),
            region=d.get("region", "Unknown"),
            channel=d.get("channel", "online"),
            status=d.get("status", "completed"),
        )

    async def get_order_by_id(self, order_id: str, org_id: Any = None) -> OrderLineOut:
        doc = await self.repo.get_by_id(order_id)
        if not doc or doc.get("is_deleted"):
            raise NotFoundError("Order line", order_id)
        if org_id is not None and to_object_id(doc.get("org_id")) != to_object_id(org_id):
            raise NotFoundError("Order line", order_id)
        return self._to_out(doc)

    async def list_orders(
        self,
        cursor: str | None = None,
        limit: int = 50,
        order_id: str | None = None,
        customer_id: str | None = None,
        product_sku: str | None = None,
        region: str | None = None,
        channel: str | None = None,
        status: str | None = None,
        search: str | None = None,
        org_id: Any = None,
    ) -> CursorPage[OrderLineOut]:
        org_oid = to_object_id(org_id)
        if not org_oid:
            return CursorPage(items=[], next_cursor=None, has_more=False, total_count=0)

        filters: dict = {"org_id": org_oid}
        if order_id:
            filters["order_id"] = order_id.strip()
        if customer_id:
            filters["customer_id"] = customer_id.strip()
        if product_sku:
            filters["product_sku"] = product_sku.strip()
        if region:
            filters["region"] = region.strip()
        if channel:
            filters["channel"] = channel.strip().lower()
        if status:
            filters["status"] = status.strip().lower()

        cursor_data = decode_cursor(cursor) if cursor else None
        # Fetch limit + 1 to know if there's a next page
        docs = await self.repo.search_orders(
            filters,
            search=search,
            cursor_data=cursor_data,
            limit=limit + 1,
        )

        has_more = len(docs) > limit
        items_to_return = docs[:limit]
        out_items = [self._to_out(d) for d in items_to_return]

        next_cursor = None
        if has_more and items_to_return:
            last_item = items_to_return[-1]
            next_cursor = encode_cursor(last_item["ordered_at"], str(last_item["_id"]))

        total_count = await self.repo.count_orders(filters, search=search)

        return CursorPage(
            items=out_items,
            next_cursor=next_cursor,
            has_more=has_more,
            total_count=total_count,
        )

    async def stream_orders_csv(
        self,
        region: str | None = None,
        channel: str | None = None,
        status: str | None = None,
        search: str | None = None,
        limit: int = 5000,
        org_id: Any = None,
    ) -> AsyncIterator[str]:
        output = io.StringIO()
        writer = csv.writer(output)

        # UTF-8 BOM for Excel
        yield "\ufeff"

        writer.writerow(
            [
                "order_id",
                "line_number",
                "ordered_at",
                "customer_id",
                "customer_name",
                "product_sku",
                "product_name",
                "category",
                "quantity",
                "unit_price",
                "discount",
                "line_total",
                "region",
                "channel",
                "status",
            ]
        )
        yield output.getvalue()
        output.seek(0)
        output.truncate(0)

        page = await self.list_orders(
            limit=limit,
            region=region,
            channel=channel,
            status=status,
            search=search,
            org_id=org_id,
        )

        for ord in page.items:
            oid = ord.order_id
            if oid and oid[0] in ("=", "+", "-", "@", "\t", "\r"):
                oid = f"'{oid}"
            sku = ord.product_sku
            if sku and sku[0] in ("=", "+", "-", "@", "\t", "\r"):
                sku = f"'{sku}"

            writer.writerow(
                [
                    oid,
                    ord.line_number,
                    ord.ordered_at,
                    ord.customer_id,
                    ord.customer_name,
                    sku,
                    ord.product_name,
                    ord.category,
                    ord.quantity,
                    ord.unit_price,
                    ord.discount,
                    ord.line_total,
                    ord.region,
                    ord.channel,
                    ord.status,
                ]
            )
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

