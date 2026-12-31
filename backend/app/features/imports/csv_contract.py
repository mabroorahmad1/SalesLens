import csv
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
import hashlib
import io
import json
from typing import Any
from zoneinfo import ZoneInfo
from app.shared.errors import StructureValidationError
from app.shared.ids import to_object_id
from app.shared.money import parse_to_minor_units, calculate_line_total_minor


def get_timezone(tz_name: str):
    """Safely obtain ZoneInfo, falling back to UTC if timezone is unrecognized or unavailable."""
    try:
        return ZoneInfo(tz_name)
    except Exception:
        return timezone.utc

REQUIRED_COLUMNS = [
    "order_id",
    "line_number",
    "customer_id",
    "product_sku",
    "quantity",
    "unit_price",
]

DATE_COLUMNS = {"order_date", "ordered_at"}

OPTIONAL_COLUMNS = [
    "order_date",
    "ordered_at",
    "customer_name",
    "product_name",
    "category",
    "discount",
    "region",
    "channel",
    "status",
    "notes",
]

ALLOWED_CHANNELS = {"online", "store", "marketplace", "phone"}
ALLOWED_STATUSES = {"completed", "pending", "cancelled", "refunded"}
MIN_DATE = datetime(2000, 1, 1, tzinfo=timezone.utc)


class HeaderValidationResult:
    def __init__(
        self,
        headers: list[str],
        delimiter: str,
        unknown_columns: list[str],
    ):
        self.headers = headers
        self.delimiter = delimiter
        self.unknown_columns = unknown_columns


def validate_csv_header(header_line: str | bytes) -> HeaderValidationResult:
    if isinstance(header_line, bytes):
        try:
            # Handle BOM
            if header_line.startswith(b"\xef\xbb\xbf"):
                header_line = header_line[3:]
            text = header_line.decode("utf-8")
        except UnicodeDecodeError:
            raise StructureValidationError("UNSUPPORTED_ENCODING", "File must be valid UTF-8 encoded text.")
    else:
        text = header_line.lstrip("\ufeff")

    if not text.strip():
        raise StructureValidationError("EMPTY_FILE", "The uploaded file is empty.")

    # Check for semicolon or tab delimiters
    if ";" in text and "," not in text:
        raise StructureValidationError("WRONG_DELIMITER", "Detected semicolon delimiter. File must use comma (',').")
    if "\t" in text and "," not in text:
        raise StructureValidationError("WRONG_DELIMITER", "Detected tab delimiter. File must use comma (',').")

    try:
        reader = csv.reader(io.StringIO(text.strip()))
        rows = list(reader)
    except Exception:
        raise StructureValidationError(
            "MALFORMED_HEADER",
            "CSV header row could not be parsed. Please check that delimiters and quotation marks are properly closed.",
        )

    if not rows or not rows[0]:
        raise StructureValidationError("NO_DATA_ROWS", "CSV contains no header columns.")

    raw_headers = rows[0]
    normalized_headers = [h.strip().lower() for h in raw_headers]

    # Check duplicates
    seen = set()
    duplicates = []
    for h in normalized_headers:
        if h in seen:
            duplicates.append(h)
        seen.add(h)
    if duplicates:
        raise StructureValidationError("DUPLICATE_COLUMNS", f"Duplicate headers found: {', '.join(duplicates)}")

    # Check required columns
    missing = [col for col in REQUIRED_COLUMNS if col not in seen]
    if not any(d in seen for d in DATE_COLUMNS):
        missing.append("order_date or ordered_at")
    if missing:
        raise StructureValidationError("MISSING_COLUMNS", f"Required columns missing: {', '.join(missing)}")

    unknown = [h for h in normalized_headers if h not in REQUIRED_COLUMNS and h not in OPTIONAL_COLUMNS]

    return HeaderValidationResult(headers=normalized_headers, delimiter=",", unknown_columns=unknown)


class RowValidationError:
    def __init__(self, row_number: int, column: str, code: str, message: str, raw_row: str):
        self.row_number = row_number
        self.column = column
        self.code = code
        self.message = message
        self.raw_row = raw_row[:2048]

    def to_dict(self, job_id: Any, org_id: Any = None) -> dict:
        d = {
            "import_job_id": to_object_id(job_id),
            "row_number": self.row_number,
            "column": self.column,
            "code": self.code,
            "message": self.message,
            "raw_row": self.raw_row,
            "created_at": datetime.now(timezone.utc),
        }
        if org_id:
            d["org_id"] = to_object_id(org_id)
        return d


class ValidatedOrderLine:
    def __init__(
        self,
        natural_key: str,
        order_id: str,
        line_number: int,
        ordered_at: datetime,
        customer_id: str,
        customer_name: str,
        product_sku: str,
        product_name: str,
        category: str,
        quantity: int,
        unit_price_minor: int,
        discount_minor: int,
        line_total_minor: int,
        region: str,
        channel: str,
        status: str,
        row_hash: str,
        row_number: int,
    ):
        self.natural_key = natural_key
        self.order_id = order_id
        self.line_number = line_number
        self.ordered_at = ordered_at
        self.customer_id = customer_id
        self.customer_name = customer_name
        self.product_sku = product_sku
        self.product_name = product_name
        self.category = category
        self.quantity = quantity
        self.unit_price_minor = unit_price_minor
        self.discount_minor = discount_minor
        self.line_total_minor = line_total_minor
        self.region = region
        self.channel = channel
        self.status = status
        self.row_hash = row_hash
        self.row_number = row_number

    def to_dict(self, import_job_id: Any, org_id: Any = None) -> dict:
        now_utc = datetime.now(timezone.utc)
        d = {
            "natural_key": self.natural_key,
            "order_id": self.order_id,
            "line_number": self.line_number,
            "ordered_at": self.ordered_at,
            "customer_id": self.customer_id,
            "customer_name": self.customer_name,
            "product_sku": self.product_sku,
            "product_name": self.product_name,
            "category": self.category,
            "quantity": self.quantity,
            "unit_price_minor": self.unit_price_minor,
            "discount_minor": self.discount_minor,
            "line_total_minor": self.line_total_minor,
            "region": self.region,
            "channel": self.channel,
            "status": self.status,
            "row_hash": self.row_hash,
            "import_job_id": to_object_id(import_job_id),
            "is_deleted": False,
            "deleted_at": None,
            "created_at": now_utc,
            "updated_at": now_utc,
        }
        if org_id:
            d["org_id"] = to_object_id(org_id)
        return d


def compute_row_hash(canonical_tuple: tuple) -> str:
    serialized = json.dumps(canonical_tuple, separators=(",", ":"), default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def validate_row(
    row_dict: dict[str, str],
    row_number: int,
    business_timezone: str = "Asia/Karachi",
) -> tuple[ValidatedOrderLine | None, list[RowValidationError]]:
    errors: list[RowValidationError] = []
    raw_str = ",".join(f"{k}:{v}" for k, v in row_dict.items())

    # 1. order_id
    order_id = row_dict.get("order_id", "").strip()
    if not order_id:
        errors.append(RowValidationError(row_number, "order_id", "REQUIRED_VALUE_MISSING", "order_id is required", raw_str))
    elif len(order_id) > 64:
        errors.append(RowValidationError(row_number, "order_id", "TEXT_TOO_LONG", "order_id exceeds 64 characters", raw_str))

    # 2. line_number
    line_num_raw = row_dict.get("line_number", "").strip()
    line_number = 0
    try:
        line_number = int(line_num_raw)
        if line_number < 1 or line_number > 9999:
            errors.append(RowValidationError(row_number, "line_number", "OUT_OF_RANGE", "line_number must be between 1 and 9999", raw_str))
    except ValueError:
        errors.append(RowValidationError(row_number, "line_number", "INVALID_INTEGER", "line_number must be an integer", raw_str))

    # 3. order_date / ordered_at
    date_raw = (row_dict.get("order_date") or row_dict.get("ordered_at") or "").strip()
    ordered_at = datetime.now(timezone.utc)
    if not date_raw:
        errors.append(RowValidationError(row_number, "order_date", "REQUIRED_VALUE_MISSING", "order_date is required", raw_str))
    else:
        try:
            dt = datetime.fromisoformat(date_raw)
            if dt.tzinfo is None:
                # Business timezone
                local_tz = get_timezone(business_timezone)
                dt = dt.replace(tzinfo=local_tz)
            ordered_at = dt.astimezone(timezone.utc)
            if ordered_at < MIN_DATE:
                errors.append(RowValidationError(row_number, "order_date", "DATE_OUT_OF_RANGE", "order_date cannot be earlier than 2000-01-01", raw_str))
        except Exception:
            errors.append(RowValidationError(row_number, "order_date", "INVALID_DATE", "order_date must be valid ISO-8601", raw_str))

    # 4. customer_id
    customer_id = row_dict.get("customer_id", "").strip()
    if not customer_id:
        errors.append(RowValidationError(row_number, "customer_id", "REQUIRED_VALUE_MISSING", "customer_id is required", raw_str))
    elif len(customer_id) > 64:
        errors.append(RowValidationError(row_number, "customer_id", "TEXT_TOO_LONG", "customer_id exceeds 64 chars", raw_str))

    # 5. product_sku
    product_sku = row_dict.get("product_sku", "").strip()
    if not product_sku:
        errors.append(RowValidationError(row_number, "product_sku", "REQUIRED_VALUE_MISSING", "product_sku is required", raw_str))
    elif len(product_sku) > 64:
        errors.append(RowValidationError(row_number, "product_sku", "TEXT_TOO_LONG", "product_sku exceeds 64 chars", raw_str))

    # 6. quantity
    qty_raw = row_dict.get("quantity", "").strip()
    quantity = 0
    try:
        quantity = int(qty_raw)
        if quantity < 1 or quantity > 1000000:
            errors.append(RowValidationError(row_number, "quantity", "OUT_OF_RANGE", "quantity must be between 1 and 1,000,000", raw_str))
    except ValueError:
        errors.append(RowValidationError(row_number, "quantity", "INVALID_INTEGER", "quantity must be an integer", raw_str))

    # 7. unit_price
    price_raw = row_dict.get("unit_price", "").strip()
    unit_price_minor = 0
    try:
        dec_price = Decimal(price_raw)
        if dec_price < 0 or dec_price > Decimal("10000000"):
            errors.append(RowValidationError(row_number, "unit_price", "OUT_OF_RANGE", "unit_price must be between 0 and 10,000,000", raw_str))
        elif dec_price.as_tuple().exponent < -2:
            errors.append(RowValidationError(row_number, "unit_price", "TOO_MANY_DECIMALS", "unit_price cannot exceed 2 decimal places", raw_str))
        else:
            unit_price_minor = parse_to_minor_units(dec_price)
    except (InvalidOperation, ValueError):
        errors.append(RowValidationError(row_number, "unit_price", "INVALID_DECIMAL", "unit_price must be a decimal number", raw_str))

    # Optionals
    customer_name = row_dict.get("customer_name", "").strip()[:200]
    product_name = row_dict.get("product_name", "").strip()[:200]
    category = row_dict.get("category", "").strip()[:100] or "Uncategorized"
    region = row_dict.get("region", "").strip()[:100] or "Unknown"

    channel = row_dict.get("channel", "").strip().lower() or "online"
    if channel not in ALLOWED_CHANNELS:
        errors.append(RowValidationError(row_number, "channel", "INVALID_CHOICE", f"channel must be one of {sorted(ALLOWED_CHANNELS)}", raw_str))

    status = row_dict.get("status", "").strip().lower() or "completed"
    if status not in ALLOWED_STATUSES:
        errors.append(RowValidationError(row_number, "status", "INVALID_CHOICE", f"status must be one of {sorted(ALLOWED_STATUSES)}", raw_str))

    discount_raw = row_dict.get("discount", "").strip()
    discount_minor = 0
    if discount_raw:
        try:
            dec_discount = Decimal(discount_raw)
            if dec_discount < 0:
                errors.append(RowValidationError(row_number, "discount", "OUT_OF_RANGE", "discount cannot be negative", raw_str))
            elif dec_discount.as_tuple().exponent < -2:
                errors.append(RowValidationError(row_number, "discount", "TOO_MANY_DECIMALS", "discount cannot exceed 2 decimal places", raw_str))
            else:
                discount_minor = parse_to_minor_units(dec_discount)
        except (InvalidOperation, ValueError):
            errors.append(RowValidationError(row_number, "discount", "INVALID_DECIMAL", "discount must be a decimal number", raw_str))

    line_total_minor = calculate_line_total_minor(quantity, unit_price_minor, discount_minor)
    gross_minor = quantity * unit_price_minor
    if discount_minor > gross_minor:
        errors.append(RowValidationError(row_number, "discount", "DISCOUNT_EXCEEDS_TOTAL", "discount cannot exceed line total", raw_str))

    # Up to 5 errors reported per row
    if errors:
        return None, errors[:5]

    natural_key = f"{order_id}|{line_number}"
    canonical_tuple = (
        order_id,
        line_number,
        ordered_at.isoformat(),
        customer_id,
        product_sku,
        quantity,
        unit_price_minor,
        discount_minor,
        category,
        region,
        channel,
        status,
    )
    row_hash = compute_row_hash(canonical_tuple)

    line = ValidatedOrderLine(
        natural_key=natural_key,
        order_id=order_id,
        line_number=line_number,
        ordered_at=ordered_at,
        customer_id=customer_id,
        customer_name=customer_name,
        product_sku=product_sku,
        product_name=product_name,
        category=category,
        quantity=quantity,
        unit_price_minor=unit_price_minor,
        discount_minor=discount_minor,
        line_total_minor=line_total_minor,
        region=region,
        channel=channel,
        status=status,
        row_hash=row_hash,
        row_number=row_number,
    )
    return line, []

