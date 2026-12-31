import pytest
from unittest.mock import AsyncMock, MagicMock
from bson import ObjectId
from pymongo.errors import BulkWriteError

from app.features.imports.csv_contract import validate_row
from app.features.imports.worker import ImportWorker
from app.features.orders.repository import OrderRepository
from app.features.imports.repository import ImportJobRepository, ImportErrorRepository
from app.features.imports.service import ImportService


@pytest.mark.asyncio
async def test_find_existing_by_keys_or_ids():
    repo = OrderRepository()
    mock_cursor = MagicMock()
    
    docs = [
        {"natural_key": "ORD-101|1", "order_id": "ORD-101", "row_hash": "hash_101"},
        {"natural_key": "ORD-102|1", "order_id": "ORD-102", "row_hash": "hash_102"},
    ]

    async def async_iter():
        for d in docs:
            yield d

    mock_cursor.__aiter__ = lambda self: async_iter()
    repo._collection.find = MagicMock(return_value=mock_cursor)

    nk_hashes, order_hashes = await repo.find_existing_by_keys_or_ids(
        ["ORD-101|1", "ORD-102|1"], ["ORD-101", "ORD-102"]
    )

    assert nk_hashes["ORD-101|1"] == "hash_101"
    assert nk_hashes["ORD-102|1"] == "hash_102"
    assert "hash_101" in order_hashes["ORD-101"]
    assert "hash_102" in order_hashes["ORD-102"]


@pytest.mark.asyncio
async def test_process_chunk_skips_matching_existing_orders(monkeypatch):
    async def mock_run_transaction(cb):
        await cb(None)

    monkeypatch.setattr("app.features.imports.worker.run_transaction", mock_run_transaction)

    # Setup worker with mocked repositories
    worker = ImportWorker(worker_id="test_worker")
    worker.order_repo = MagicMock(spec=OrderRepository)
    worker.job_repo = MagicMock(spec=ImportJobRepository)
    worker.error_repo = MagicMock(spec=ImportErrorRepository)

    sample_row = {
        "order_id": "ORD-500",
        "line_number": "1",
        "order_date": "2026-03-15T12:00:00Z",
        "customer_id": "CUST-1",
        "customer_name": "Acme Corp",
        "product_sku": "SKU-1",
        "product_name": "Widget",
        "category": "Electronics",
        "quantity": "2",
        "unit_price": "10.00",
        "discount": "0.00",
        "region": "North America",
        "channel": "online",
        "status": "completed",
    }

    line, errors = validate_row(sample_row, 1)
    assert line is not None
    assert not errors

    # Mock DB returning this exact line as already existing
    worker.order_repo.find_existing_by_keys_or_ids = AsyncMock(
        return_value=(
            {line.natural_key: line.row_hash},
            {"ORD-500": {line.row_hash}},
        )
    )
    worker.order_repo.store_order_lines = AsyncMock(return_value=0)
    worker.error_repo.insert_errors = AsyncMock(return_value=0)
    worker.job_repo.commit_chunk = AsyncMock(return_value=True)

    job_id = str(ObjectId())
    await worker._process_chunk(job_id, [(1, sample_row)])

    # Verify commit_chunk was called with rows_duplicate_inc=1 and rows_imported_inc=0
    worker.job_repo.commit_chunk.assert_called_once()
    _, kwargs = worker.job_repo.commit_chunk.call_args
    assert kwargs["rows_duplicate_inc"] == 1
    assert kwargs["rows_imported_inc"] == 0
    assert kwargs["rows_failed_inc"] == 0

    # Verify store_order_lines was not asked to store anything
    worker.order_repo.store_order_lines.assert_not_called()


@pytest.mark.asyncio
async def test_process_chunk_skips_intra_file_duplicate_orders(monkeypatch):
    async def mock_run_transaction(cb):
        await cb(None)

    monkeypatch.setattr("app.features.imports.worker.run_transaction", mock_run_transaction)

    worker = ImportWorker(worker_id="test_worker")
    worker.order_repo = MagicMock(spec=OrderRepository)
    worker.job_repo = MagicMock(spec=ImportJobRepository)
    worker.error_repo = MagicMock(spec=ImportErrorRepository)

    sample_row = {
        "order_id": "ORD-600",
        "line_number": "1",
        "order_date": "2026-03-15T12:00:00Z",
        "customer_id": "CUST-1",
        "customer_name": "Acme Corp",
        "product_sku": "SKU-1",
        "product_name": "Widget",
        "category": "Electronics",
        "quantity": "2",
        "unit_price": "10.00",
        "discount": "0.00",
        "region": "North America",
        "channel": "online",
        "status": "completed",
    }

    # DB does not have it yet
    worker.order_repo.find_existing_by_keys_or_ids = AsyncMock(return_value=({}, {}))
    worker.order_repo.store_order_lines = AsyncMock(return_value=1)
    worker.error_repo.insert_errors = AsyncMock(return_value=0)
    worker.job_repo.commit_chunk = AsyncMock(return_value=True)

    job_id = str(ObjectId())
    # Send two identical rows in the same chunk
    await worker._process_chunk(job_id, [(1, sample_row), (2, sample_row)])

    worker.job_repo.commit_chunk.assert_called_once()
    _, kwargs = worker.job_repo.commit_chunk.call_args
    assert kwargs["rows_imported_inc"] == 1
    assert kwargs["rows_duplicate_inc"] == 1
    assert kwargs["rows_failed_inc"] == 0


@pytest.mark.asyncio
async def test_store_order_lines_absorbs_duplicate_key_bulk_error():
    repo = OrderRepository()
    bwe_details = {
        "writeErrors": [{"index": 0, "code": 11000, "errmsg": "E11000 duplicate key error"}],
        "nInserted": 0,
    }
    repo._collection.insert_many = AsyncMock(side_effect=BulkWriteError(bwe_details))

    # Should not raise exception, but return 0 inserted
    count = await repo.store_order_lines([{"order_id": "ORD-1"}], "test-job")
    assert count == 0


@pytest.mark.asyncio
async def test_retry_job_clears_stale_errors_and_resets_counters():
    job_repo = MagicMock(spec=ImportJobRepository)
    error_repo = MagicMock(spec=ImportErrorRepository)
    job_id = str(ObjectId())

    job_repo.get_job = AsyncMock(return_value={"_id": ObjectId(job_id), "status": "failed"})
    job_repo.reset_for_retry = AsyncMock(return_value=True)
    error_repo.delete_by_job_id = AsyncMock(return_value=5)

    service = ImportService(job_repo, error_repo)
    service.get_job_detail = AsyncMock(return_value={"id": job_id, "status": "queued"})

    res = await service.retry_job(job_id)

    error_repo.delete_by_job_id.assert_called_once_with(job_id)
    job_repo.reset_for_retry.assert_called_once_with(job_id)
    assert res["status"] == "queued"
