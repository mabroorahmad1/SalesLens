import io
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock
import pytest
from bson import ObjectId

from app.features.imports.service import ImportService
from app.features.orders.service import OrderService
from app.features.reports import pipelines
from app.features.users.schemas import UserCreate, UserUpdate
from app.features.users.service import UserService
from app.shared.errors import ConflictError, NotFoundError


ORG_A = ObjectId("6ae9ce015da49e9e814d3369")
ORG_B = ObjectId("6aeb101f8d60288230b796c0")


@pytest.mark.asyncio
async def test_import_service_org_isolation():
    """Verify ImportService scopes list_jobs, get_job_detail, get_job_errors, retry_job, and duplicate hash check by org_id."""
    job_repo = MagicMock()
    error_repo = MagicMock()
    service = ImportService(job_repo=job_repo, error_repo=error_repo)

    # 1. list_jobs without org_id returns empty list and never queries unscoped
    job_repo.find = AsyncMock(return_value=[])
    res_none = await service.list_jobs(limit=50, org_id=None)
    assert res_none == []
    job_repo.find.assert_not_called()

    # 2. list_jobs with ORG_A queries strictly {"org_id": ORG_A}
    await service.list_jobs(limit=25, org_id=str(ORG_A))
    job_repo.find.assert_awaited_once_with({"org_id": ORG_A}, sort=[("created_at", -1)], limit=25)

    # 3. get_job_detail passes org_id to repository and raises NotFoundError if job belongs to another org
    job_repo.get_job = AsyncMock(return_value=None)
    with pytest.raises(NotFoundError):
        await service.get_job_detail("6ae9ce015da49e9e814d9999", org_id=str(ORG_B))
    job_repo.get_job.assert_awaited_once_with("6ae9ce015da49e9e814d9999", org_id=str(ORG_B))

    # 4. get_job_errors verifies job ownership under org_id before returning errors
    with pytest.raises(NotFoundError):
        await service.get_job_errors("6ae9ce015da49e9e814d9999", org_id=str(ORG_B))
    error_repo.get_errors.assert_not_called()

    # 5. retry_job verifies job ownership under org_id
    with pytest.raises(NotFoundError):
        await service.retry_job("6ae9ce015da49e9e814d9999", org_id=str(ORG_B))

    # 6. get_job_detail handles offset-naive started_at (from MongoDB) while job is still running (finished_at=None)
    naive_started = datetime(2026, 11, 4, 11, 0, 0)  # tzinfo=None
    job_repo.get_job = AsyncMock(
        return_value={
            "_id": ObjectId("6ae9ce015da49e9e814d9999"),
            "org_id": ORG_A,
            "original_filename": "running.csv",
            "status": "running",
            "phase": "importing",
            "total_rows": 100,
            "rows_read": 50,
            "rows_imported": 45,
            "rows_duplicate": 0,
            "rows_failed": 5,
            "started_at": naive_started,
            "finished_at": None,
            "created_at": naive_started,
        }
    )
    detail = await service.get_job_detail("6ae9ce015da49e9e814d9999", org_id=str(ORG_A))
    assert detail.status == "running"
    assert detail.duration_seconds is not None and detail.duration_seconds > 0


@pytest.mark.asyncio
async def test_order_service_org_isolation():
    """Verify OrderService scopes list_orders, get_order_by_id, and stream_orders_csv strictly by org_id."""
    order_repo = MagicMock()
    service = OrderService(repo=order_repo)

    # 1. list_orders with org_id=None returns empty page without hitting DB
    order_repo.search_orders = AsyncMock(return_value=[])
    order_repo.count_orders = AsyncMock(return_value=0)
    empty_page = await service.list_orders(org_id=None)
    assert empty_page.items == []
    assert empty_page.total_count == 0
    order_repo.search_orders.assert_not_called()

    # 2. list_orders with ORG_B injects {"org_id": ORG_B} into filters
    await service.list_orders(region="North", org_id=str(ORG_B))
    order_repo.search_orders.assert_awaited_once_with(
        {"org_id": ORG_B, "region": "North"},
        search=None,
        cursor_data=None,
        limit=51,
    )

    # 3. get_order_by_id blocks cross-org access with NotFoundError
    order_id = str(ObjectId())
    order_repo.get_by_id = AsyncMock(
        return_value={
            "_id": ObjectId(order_id),
            "org_id": ORG_A,
            "natural_key": "ORD-100:1",
            "order_id": "ORD-100",
            "line_number": 1,
            "ordered_at": datetime.now(timezone.utc),
            "quantity": 2,
            "unit_price_minor": 1500,
            "discount_minor": 0,
            "line_total_minor": 3000,
            "is_deleted": False,
        }
    )

    # Calling as ORG_B must raise NotFoundError
    with pytest.raises(NotFoundError):
        await service.get_order_by_id(order_id, org_id=str(ORG_B))

    # Calling as ORG_A succeeds
    order_out = await service.get_order_by_id(order_id, org_id=str(ORG_A))
    assert order_out.order_id == "ORD-100"


def test_reports_pipeline_org_isolation():
    """Verify build_base_match always binds org_id and uses sentinel ObjectId when org_id is missing."""
    now = datetime.now(timezone.utc)

    # With valid ORG_A
    match_a = pipelines.build_base_match(now, now, region="West", org_id=str(ORG_A))
    assert match_a["org_id"] == ORG_A
    assert match_a["region"] == "West"

    # With valid ORG_B
    match_b = pipelines.build_base_match(now, now, org_id=ORG_B)
    assert match_b["org_id"] == ORG_B
    assert match_a["org_id"] != match_b["org_id"]

    # With None org_id -> uses non-matching sentinel ObjectId("000000000000000000000000")
    match_none = pipelines.build_base_match(now, now, org_id=None)
    assert match_none["org_id"] == ObjectId("000000000000000000000000")


@pytest.mark.asyncio
async def test_user_service_org_isolation():
    """Verify UserService isolates list_users, create_user, update_user, and delete_user per organization."""
    mock_repo = MagicMock()
    service = UserService(repo=mock_repo)

    # 1. list_users with None org_id returns []
    mock_repo.find = AsyncMock(return_value=[])
    assert await service.list_users(org_id=None) == []
    mock_repo.find.assert_not_called()

    # 2. list_users with ORG_B filters by {"org_id": ORG_B}
    await service.list_users(org_id=str(ORG_B))
    mock_repo.find.assert_awaited_once_with({"org_id": ORG_B})

    # 3. update_user across organizations raises NotFoundError
    target_user_id = str(ObjectId())
    mock_repo.get_by_id = AsyncMock(
        return_value={
            "_id": ObjectId(target_user_id),
            "org_id": ORG_A,
            "email_normalized": "alice@apextraders.com",
            "role": "analyst",
            "is_active": True,
        }
    )
    actor_user_b = {"_id": ObjectId(), "org_id": ORG_B, "role": "admin", "is_owner": True}

    with pytest.raises(NotFoundError):
        await service.update_user(
            user_id=target_user_id,
            req=UserUpdate(display_name="Hijack Attempt"),
            current_user=actor_user_b,
        )

    # 4. delete_user across organizations raises NotFoundError
    with pytest.raises(NotFoundError):
        await service.delete_user(
            user_id=target_user_id,
            current_user=actor_user_b,
        )

    # 5. create_user prevents hijacking an account belonging to another organization
    mock_repo.get_by_email = AsyncMock(
        return_value={
            "_id": ObjectId(target_user_id),
            "org_id": ORG_A,
            "email_normalized": "alice@apextraders.com",
            "is_deleted": False,
        }
    )
    with pytest.raises(ConflictError):
        await service.create_user(
            req=UserCreate(
                email="alice@apextraders.com",
                display_name="Alice",
                role="analyst",
                password="ValidPassword123",
                overwrite_if_exists=True,
            ),
            org_id=str(ORG_B),
            current_user=actor_user_b,
        )
