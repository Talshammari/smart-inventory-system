"""White-box tests for the sale date validator."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import read_sale_date


@pytest.mark.parametrize(
    "value",
    [
        pytest.param(None, id="not-a-string"),
        pytest.param("2025-01-01", id="missing-T"),
        pytest.param("2025-13-01T12:00:00Z", id="invalid-iso-date"),
        pytest.param("2025-01-01T12:00:00", id="missing-timezone"),
        pytest.param("9999-01-01T12:00:00Z", id="future-date"),
    ],
)
def test_read_sale_date_rejects_invalid_input(value):
    with pytest.raises(ValueError, match=r"^Sale date must be valid and cannot be in the future\.$") as error:
        read_sale_date(value)

    assert isinstance(error.value.__cause__, ValueError)


def test_read_sale_date_normalizes_valid_offset():
    assert read_sale_date("2025-01-01T12:00:00-06:00") == "2025-01-01T18:00:00.000Z"


def test_read_sale_date_handles_utc_overflow():
    with pytest.raises(ValueError, match=r"^Sale date must be valid and cannot be in the future\.$") as error:
        read_sale_date("0001-01-01T00:00:00+14:00")

    assert isinstance(error.value.__cause__, OverflowError)

