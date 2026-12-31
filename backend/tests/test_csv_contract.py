import pytest
from app.features.imports.csv_contract import validate_csv_header, validate_row
from app.shared.errors import StructureValidationError


def test_valid_csv_header():
    header = "order_id,line_number,order_date,customer_id,product_sku,quantity,unit_price,customer_name,product_name,category,discount,region,channel,status\n"
    res = validate_csv_header(header)
    assert res.delimiter == ","
    assert "order_id" in res.headers
    assert len(res.unknown_columns) == 0


def test_header_with_bom():
    header = b"\xef\xbb\xbforder_id,line_number,order_date,customer_id,product_sku,quantity,unit_price\n"
    res = validate_csv_header(header)
    assert "order_id" in res.headers


def test_semicolon_delimiter_rejected():
    header = "order_id;line_number;order_date;customer_id;product_sku;quantity;unit_price\n"
    with pytest.raises(StructureValidationError) as exc:
        validate_csv_header(header)
    assert exc.value.code == "WRONG_DELIMITER"


def test_tab_delimiter_rejected():
    header = "order_id\tline_number\torder_date\tcustomer_id\tproduct_sku\tquantity\tunit_price\n"
    with pytest.raises(StructureValidationError) as exc:
        validate_csv_header(header)
    assert exc.value.code == "WRONG_DELIMITER"


def test_missing_required_column():
    header = "order_id,line_number,order_date,customer_id,product_sku,quantity\n"  # missing unit_price
    with pytest.raises(StructureValidationError) as exc:
        validate_csv_header(header)
    assert exc.value.code == "MISSING_COLUMNS"
    assert "unit_price" in exc.value.message


def test_duplicate_columns():
    header = "order_id,line_number,order_date,customer_id,product_sku,quantity,unit_price,quantity\n"
    with pytest.raises(StructureValidationError) as exc:
        validate_csv_header(header)
    assert exc.value.code == "DUPLICATE_COLUMNS"


def test_empty_header():
    with pytest.raises(StructureValidationError) as exc:
        validate_csv_header("   \n")
    assert exc.value.code == "EMPTY_FILE"


def test_valid_row_parsing():
    row = {
        "order_id": "ORD-0001",
        "line_number": "1",
        "order_date": "2024-03-15T10:30:00Z",
        "customer_id": "CUST-100",
        "product_sku": "SKU-LAPTOP",
        "quantity": "2",
        "unit_price": "1200.50",
        "discount": "100.00",
        "region": "North America",
        "channel": "online",
        "status": "completed",
    }
    line, errors = validate_row(row, 1)
    assert len(errors) == 0
    assert line is not None
    assert line.natural_key == "ORD-0001|1"
    assert line.unit_price_minor == 120050
    assert line.discount_minor == 10000
    assert line.line_total_minor == (2 * 120050) - 10000
    assert len(line.row_hash) == 64


def test_row_with_invalid_fields():
    row = {
        "order_id": "",  # missing
        "line_number": "-1",  # out of range
        "order_date": "invalid-date",  # bad date
        "customer_id": "CUST-1",
        "product_sku": "SKU-1",
        "quantity": "abc",  # not int
        "unit_price": "-10.00",  # negative
    }
    line, errors = validate_row(row, 2)
    assert line is None
    codes = [e.code for e in errors]
    assert "REQUIRED_VALUE_MISSING" in codes
    assert "OUT_OF_RANGE" in codes
    assert "INVALID_DATE" in codes
    assert "INVALID_INTEGER" in codes


def test_discount_exceeds_total():
    row = {
        "order_id": "ORD-002",
        "line_number": "1",
        "order_date": "2024-03-15",
        "customer_id": "CUST-2",
        "product_sku": "SKU-2",
        "quantity": "1",
        "unit_price": "50.00",
        "discount": "60.00",  # discount > quantity * unit_price
    }
    line, errors = validate_row(row, 3)
    assert line is None
    assert any(e.code == "DISCOUNT_EXCEEDS_TOTAL" for e in errors)

