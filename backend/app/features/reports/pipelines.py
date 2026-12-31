from datetime import datetime
from typing import Any
from bson import ObjectId
from app.shared.ids import to_object_id
from app.shared.soft_delete_repo import NOT_DELETED


def build_base_match(
    date_from: datetime,
    date_to: datetime,
    region: str | None = None,
    channel: str | None = None,
    category: str | None = None,
    status: str | None = None,
    org_id: Any = None,
) -> dict:
    # Strictly bind every report aggregation to the organization's BSON ObjectId.
    # If org_id is missing or invalid, use a sentinel ObjectId so no cross-org data is ever matched.
    org_oid = to_object_id(org_id) or ObjectId("000000000000000000000000")
    match: dict = {
        **NOT_DELETED,
        "org_id": org_oid,
        "ordered_at": {"$gte": date_from, "$lte": date_to},
    }
    if region:
        match["region"] = region
    if channel:
        match["channel"] = channel.lower()
    if category:
        match["category"] = category
    if status:
        match["status"] = status.lower()
    return match


def kpis_pipeline(base_match: dict) -> list[dict]:
    return [
        {"$match": base_match},
        {
            "$group": {
                "_id": None,
                "revenue_minor": {
                    "$sum": {
                        "$cond": [{"$eq": ["$status", "completed"]}, "$line_total_minor", 0]
                    }
                },
                "total_units": {"$sum": "$quantity"},
                "completed_orders": {
                    "$addToSet": {
                        "$cond": [{"$eq": ["$status", "completed"]}, "$order_id", "$$REMOVE"]
                    }
                },
                "refunds_minor": {
                    "$sum": {
                        "$cond": [{"$eq": ["$status", "refunded"]}, "$line_total_minor", 0]
                    }
                },
                "cancelled_lines": {
                    "$sum": {
                        "$cond": [{"$eq": ["$status", "cancelled"]}, 1, 0]
                    }
                },
            }
        },
        {
            "$project": {
                "_id": 0,
                "revenue_minor": 1,
                "total_units": 1,
                "refunds_minor": 1,
                "cancelled_lines": 1,
                "distinct_orders_count": {"$size": "$completed_orders"},
            }
        },
    ]


def sales_trend_pipeline(base_match: dict, timezone_str: str, granularity: str = "day") -> list[dict]:
    return [
        {"$match": {**base_match, "status": "completed"}},
        {
            "$group": {
                "_id": {
                    "$dateTrunc": {
                        "date": "$ordered_at",
                        "unit": granularity,
                        "timezone": timezone_str,
                    }
                },
                "revenue_minor": {"$sum": "$line_total_minor"},
                "units": {"$sum": "$quantity"},
                "orders": {"$addToSet": "$order_id"},
            }
        },
        {"$sort": {"_id": 1}},
        {
            "$project": {
                "_id": 0,
                "period": "$_id",
                "revenue_minor": 1,
                "units": 1,
                "distinct_orders": {"$size": "$orders"},
            }
        },
    ]


def top_products_pipeline(base_match: dict, limit: int = 10) -> list[dict]:
    return [
        {"$match": {**base_match, "status": "completed"}},
        {
            "$group": {
                "_id": "$product_sku",
                "product_name": {"$first": "$product_name"},
                "category": {"$first": "$category"},
                "units": {"$sum": "$quantity"},
                "revenue_minor": {"$sum": "$line_total_minor"},
            }
        },
        {"$sort": {"revenue_minor": -1}},
        {"$limit": limit},
        {
            "$project": {
                "_id": 0,
                "product_sku": "$_id",
                "product_name": 1,
                "category": 1,
                "units": 1,
                "revenue_minor": 1,
            }
        },
    ]


def top_customers_pipeline(base_match: dict, limit: int = 10) -> list[dict]:
    return [
        {"$match": {**base_match, "status": "completed"}},
        {
            "$group": {
                "_id": "$customer_id",
                "customer_name": {"$first": "$customer_name"},
                "revenue_minor": {"$sum": "$line_total_minor"},
                "orders": {"$addToSet": "$order_id"},
            }
        },
        {"$sort": {"revenue_minor": -1}},
        {"$limit": limit},
        {
            "$project": {
                "_id": 0,
                "customer_id": "$_id",
                "customer_name": 1,
                "revenue_minor": 1,
                "distinct_orders": {"$size": "$orders"},
            }
        },
    ]


def region_breakdown_pipeline(base_match: dict) -> list[dict]:
    return [
        {"$match": {**base_match, "status": "completed"}},
        {
            "$group": {
                "_id": "$region",
                "revenue_minor": {"$sum": "$line_total_minor"},
                "orders": {"$addToSet": "$order_id"},
            }
        },
        {"$sort": {"revenue_minor": -1}},
        {
            "$project": {
                "_id": 0,
                "region": "$_id",
                "revenue_minor": 1,
                "distinct_orders": {"$size": "$orders"},
            }
        },
    ]


def channel_breakdown_pipeline(base_match: dict) -> list[dict]:
    return [
        {"$match": {**base_match, "status": "completed"}},
        {
            "$group": {
                "_id": "$channel",
                "revenue_minor": {"$sum": "$line_total_minor"},
                "orders": {"$addToSet": "$order_id"},
            }
        },
        {"$sort": {"revenue_minor": -1}},
        {
            "$project": {
                "_id": 0,
                "channel": "$_id",
                "revenue_minor": 1,
                "distinct_orders": {"$size": "$orders"},
            }
        },
    ]


def status_breakdown_pipeline(base_match: dict) -> list[dict]:
    return [
        {"$match": base_match},
        {
            "$group": {
                "_id": "$status",
                "count": {"$sum": 1},
                "amount_minor": {"$sum": "$line_total_minor"},
            }
        },
        {"$sort": {"amount_minor": -1}},
        {
            "$project": {
                "_id": 0,
                "status": "$_id",
                "count": 1,
                "amount_minor": 1,
            }
        },
    ]

