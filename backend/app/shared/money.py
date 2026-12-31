from decimal import Decimal, ROUND_HALF_UP


def parse_to_minor_units(amount: str | float | Decimal) -> int:
    """Converts a currency value (e.g. 12.50) into integer minor units (e.g. 1250)."""
    if isinstance(amount, float):
        amount = str(amount)
    dec = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int(dec * 100)


def minor_units_to_decimal(minor_units: int) -> Decimal:
    """Converts integer minor units (1250) back to Decimal ('12.50')."""
    return (Decimal(minor_units) / Decimal(100)).quantize(Decimal("0.01"))


def calculate_line_total_minor(quantity: int, unit_price_minor: int, discount_minor: int = 0) -> int:
    """Calculates total line price in minor units: quantity * unit_price - discount."""
    gross = quantity * unit_price_minor
    total = gross - discount_minor
    return max(0, total)

