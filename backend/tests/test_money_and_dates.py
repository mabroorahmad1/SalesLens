from decimal import Decimal
from app.shared.money import (
    calculate_line_total_minor,
    minor_units_to_decimal,
    parse_to_minor_units,
)


def test_parse_to_minor_units():
    assert parse_to_minor_units("12.50") == 1250
    assert parse_to_minor_units(Decimal("100.99")) == 10099
    assert parse_to_minor_units(0) == 0
    assert parse_to_minor_units("0.05") == 5


def test_minor_units_to_decimal():
    assert minor_units_to_decimal(1250) == Decimal("12.50")
    assert minor_units_to_decimal(5) == Decimal("0.05")
    assert minor_units_to_decimal(0) == Decimal("0.00")


def test_calculate_line_total_minor():
    # 2 units * $50.00 - $10.00 = $90.00
    assert calculate_line_total_minor(2, 5000, 1000) == 9000
    # Zero discount
    assert calculate_line_total_minor(3, 1000, 0) == 3000

