import pytest
from bson import ObjectId
from app.shared.ids import to_object_id, to_str_id, is_valid_object_id
from app.shared.soft_delete_repo import coerce_object_ids
from app.features.imports.csv_contract import RowValidationError, ValidatedOrderLine
from datetime import datetime, timezone


def test_object_id_helpers():
    raw_hex = "507f1f77bcf86cd799439011"
    oid = ObjectId(raw_hex)

    # Conversion
    assert to_object_id(raw_hex) == oid
    assert isinstance(to_object_id(raw_hex), ObjectId)
    assert to_object_id(oid) is oid
    assert to_object_id(None) is None
    assert to_object_id("not-an-oid") == "not-an-oid"

    # Validation
    assert is_valid_object_id(raw_hex) is True
    assert is_valid_object_id(oid) is True
    assert is_valid_object_id("invalid") is False
    assert is_valid_object_id(None) is False

    # String conversion
    assert to_str_id(oid) == raw_hex
    assert to_str_id(None) is None


def test_coerce_object_ids_on_documents():
    org_hex = "507f1f77bcf86cd799439011"
    user_hex = "507f1f77bcf86cd799439022"
    job_hex = "507f1f77bcf86cd799439033"

    raw_doc = {
        "email_normalized": "test@admin.com",
        "org_id": org_hex,
        "owner_user_id": user_hex,
        "import_job_id": job_hex,
        "created_by": user_hex,
        "user_id": user_hex,
        "other_field": "unaffected_string",
    }

    cleaned = coerce_object_ids(raw_doc)
    assert isinstance(cleaned["org_id"], ObjectId)
    assert cleaned["org_id"] == ObjectId(org_hex)
    assert isinstance(cleaned["owner_user_id"], ObjectId)
    assert cleaned["owner_user_id"] == ObjectId(user_hex)
    assert isinstance(cleaned["import_job_id"], ObjectId)
    assert cleaned["import_job_id"] == ObjectId(job_hex)
    assert isinstance(cleaned["created_by"], ObjectId)
    assert cleaned["created_by"] == ObjectId(user_hex)
    assert isinstance(cleaned["user_id"], ObjectId)
    assert cleaned["user_id"] == ObjectId(user_hex)
    assert cleaned["other_field"] == "unaffected_string"


def test_csv_contract_stores_object_id_job_reference():
    raw_hex = "507f1f77bcf86cd799439011"
    
    # 1. RowValidationError
    err = RowValidationError(1, "unit_price", "INVALID", "error message", "raw")
    org_hex = "507f1f77bcf86cd799439022"
    err_dict = err.to_dict(raw_hex, org_id=org_hex)
    assert isinstance(err_dict["import_job_id"], ObjectId)
    assert err_dict["import_job_id"] == ObjectId(raw_hex)
    assert isinstance(err_dict["org_id"], ObjectId)
    assert err_dict["org_id"] == ObjectId(org_hex)

    # 2. ValidatedOrderLine
    line = ValidatedOrderLine(
        natural_key="ORD-1|1",
        order_id="ORD-1",
        line_number=1,
        ordered_at=datetime.now(timezone.utc),
        customer_id="CUST-1",
        customer_name="Customer 1",
        product_sku="SKU-1",
        product_name="Product 1",
        category="Cat",
        quantity=2,
        unit_price_minor=1000,
        discount_minor=0,
        line_total_minor=2000,
        region="North",
        channel="online",
        status="completed",
        row_hash="hash123",
        row_number=1,
    )
    line_dict = line.to_dict(raw_hex, org_id=org_hex)
    assert isinstance(line_dict["import_job_id"], ObjectId)
    assert line_dict["import_job_id"] == ObjectId(raw_hex)
    assert isinstance(line_dict["org_id"], ObjectId)
    assert line_dict["org_id"] == ObjectId(org_hex)
