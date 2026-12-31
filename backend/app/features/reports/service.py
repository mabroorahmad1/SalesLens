import csv
from datetime import datetime, timezone
import io
from typing import Any, AsyncIterator
from app.core.config import settings
from app.core.database import get_database
from app.features.reports import pipelines
from app.shared.errors import StructureValidationError
from app.shared.money import minor_units_to_decimal


class ReportService:
    def __init__(self):
        db = get_database()
        self.collection = db["sales_orders"]

    async def get_kpis(
        self,
        date_from: datetime,
        date_to: datetime,
        region: str | None = None,
        channel: str | None = None,
        category: str | None = None,
        org_id: Any = None,
    ) -> dict:
        if date_from > date_to:
            raise StructureValidationError("INVALID_DATE_RANGE", "date_from cannot be later than date_to.")

        match = pipelines.build_base_match(date_from, date_to, region, channel, category, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.kpis_pipeline(match))
        results = await cursor.to_list(length=1)
        raw = results[0] if results else {}

        rev_minor = raw.get("revenue_minor", 0)
        orders_count = raw.get("distinct_orders_count", 0)
        aov = (rev_minor / orders_count / 100) if orders_count > 0 else 0.0

        return {
            "revenue": float(minor_units_to_decimal(rev_minor)),
            "distinct_orders": orders_count,
            "total_units": raw.get("total_units", 0),
            "average_order_value": round(aov, 2),
            "refunds": float(minor_units_to_decimal(raw.get("refunds_minor", 0))),
            "cancelled_lines": raw.get("cancelled_lines", 0),
        }

    async def get_sales_trend(
        self,
        date_from: datetime,
        date_to: datetime,
        granularity: str = "day",
        region: str | None = None,
        channel: str | None = None,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, region, channel, org_id=org_id)
        cursor = self.collection.aggregate(
            pipelines.sales_trend_pipeline(match, settings.business_timezone, granularity)
        )
        docs = await cursor.to_list(length=500)
        return [
            {
                "period": d["period"].isoformat() if hasattr(d["period"], "isoformat") else str(d["period"]),
                "revenue": float(minor_units_to_decimal(d.get("revenue_minor", 0))),
                "units": d.get("units", 0),
                "distinct_orders": d.get("distinct_orders", 0),
            }
            for d in docs
        ]

    async def get_top_products(
        self,
        date_from: datetime,
        date_to: datetime,
        limit: int = 10,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.top_products_pipeline(match, limit=limit))
        docs = await cursor.to_list(length=limit)
        return [
            {
                "product_sku": d["product_sku"],
                "product_name": d.get("product_name", ""),
                "category": d.get("category", ""),
                "units": d.get("units", 0),
                "revenue": float(minor_units_to_decimal(d.get("revenue_minor", 0))),
            }
            for d in docs
        ]

    async def get_top_customers(
        self,
        date_from: datetime,
        date_to: datetime,
        limit: int = 10,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.top_customers_pipeline(match, limit=limit))
        docs = await cursor.to_list(length=limit)
        return [
            {
                "customer_id": d["customer_id"],
                "customer_name": d.get("customer_name", ""),
                "revenue": float(minor_units_to_decimal(d.get("revenue_minor", 0))),
                "distinct_orders": d.get("distinct_orders", 0),
            }
            for d in docs
        ]

    async def get_regional_breakdown(
        self,
        date_from: datetime,
        date_to: datetime,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.region_breakdown_pipeline(match))
        docs = await cursor.to_list(length=100)
        return [
            {
                "region": d["region"],
                "revenue": float(minor_units_to_decimal(d.get("revenue_minor", 0))),
                "distinct_orders": d.get("distinct_orders", 0),
            }
            for d in docs
        ]

    async def get_channel_breakdown(
        self,
        date_from: datetime,
        date_to: datetime,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.channel_breakdown_pipeline(match))
        docs = await cursor.to_list(length=10)
        return [
            {
                "channel": d["channel"],
                "revenue": float(minor_units_to_decimal(d.get("revenue_minor", 0))),
                "distinct_orders": d.get("distinct_orders", 0),
            }
            for d in docs
        ]

    async def get_status_breakdown(
        self,
        date_from: datetime,
        date_to: datetime,
        org_id: Any = None,
    ) -> list[dict]:
        match = pipelines.build_base_match(date_from, date_to, org_id=org_id)
        cursor = self.collection.aggregate(pipelines.status_breakdown_pipeline(match))
        docs = await cursor.to_list(length=10)
        return [
            {
                "status": d.get("status") or "unknown",
                "count": d.get("count", 0),
                "revenue": float(minor_units_to_decimal(d.get("amount_minor", 0))),
                "amount": float(minor_units_to_decimal(d.get("amount_minor", 0))),
            }
            for d in docs
        ]

    async def stream_report_csv(
        self,
        report_type: str,
        date_from: datetime,
        date_to: datetime,
        org_id: Any = None,
    ) -> AsyncIterator[str]:
        output = io.StringIO()
        writer = csv.writer(output)

        # UTF-8 BOM
        yield "\ufeff"

        if report_type == "products":
            writer.writerow(["product_sku", "product_name", "category", "units", "revenue"])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

            items = await self.get_top_products(date_from, date_to, limit=1000, org_id=org_id)
            for it in items:
                sku = it["product_sku"]
                if sku and sku[0] in ("=", "+", "-", "@", "\t", "\r"):
                    sku = f"'{sku}"
                writer.writerow([sku, it["product_name"], it["category"], it["units"], it["revenue"]])
                yield output.getvalue()
                output.seek(0)
                output.truncate(0)
        elif report_type == "trend":
            writer.writerow(["period", "revenue", "units", "distinct_orders"])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

            trend_items = await self.get_sales_trend(date_from, date_to, granularity="day", org_id=org_id)
            for it in trend_items:
                writer.writerow([it["period"], it["revenue"], it["units"], it["distinct_orders"]])
                yield output.getvalue()
                output.seek(0)
                output.truncate(0)
        elif report_type == "channels":
            writer.writerow(["channel", "revenue", "distinct_orders"])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

            channels = await self.get_channel_breakdown(date_from, date_to, org_id=org_id)
            for it in channels:
                writer.writerow([it["channel"], it["revenue"], it["distinct_orders"]])
                yield output.getvalue()
                output.seek(0)
                output.truncate(0)
        elif report_type == "status":
            writer.writerow(["status", "count", "revenue"])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

            status_items = await self.get_status_breakdown(date_from, date_to, org_id=org_id)
            for it in status_items:
                writer.writerow([it["status"], it.get("count", 0), it.get("revenue", it.get("amount", 0))])
                yield output.getvalue()
                output.seek(0)
                output.truncate(0)
        else:
            writer.writerow(["region", "revenue", "distinct_orders"])
            yield output.getvalue()
            output.seek(0)
            output.truncate(0)

            regions = await self.get_regional_breakdown(date_from, date_to, org_id=org_id)
            for it in regions:
                writer.writerow([it["region"], it["revenue"], it["distinct_orders"]])
                yield output.getvalue()
                output.seek(0)
                output.truncate(0)

