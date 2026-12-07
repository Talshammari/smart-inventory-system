"""Unit tests for product validation and inventory decisions."""

import sys
from pathlib import Path
from unittest.mock import MagicMock, call

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as smartstock


@pytest.fixture
def product():
    return {
        "sku": "LAB-COFFEE",
        "name": "Lab Coffee",
        "category": "Other",
        "price_cents": 1000,
        "quantity": 10,
        "low_stock_threshold": 2,
    }


def test_valid_product_tc01(product):
    # Arrange
    expected = ("LAB-COFFEE", "Lab Coffee", "Other", 1000, 10, 2)

    # Act
    result = smartstock.read_product(product)

    # Assert
    assert result == expected


def test_empty_product_name_tc02(product):
    # Arrange
    product["name"] = ""

    # Act
    with pytest.raises(ValueError) as error:
        smartstock.read_product(product)

    # Assert
    assert str(error.value) == "name must be a nonempty string."


@pytest.mark.parametrize(
    "quantity, status, remaining, message",
    [
        pytest.param(0, 400, None, "quantity must be a positive whole number.", id="TC-05-zero"),
        pytest.param(1, 201, 9, None, id="TC-04-one"),
        pytest.param(10, 201, 0, None, id="TC-06-exact-stock"),
        pytest.param(11, 409, None, "Only 10 units are available.", id="TC-07-over-stock"),
    ],
)
def test_inventory_quantity_boundaries(monkeypatch, product, quantity, status, remaining, message):
    # Arrange
    monkeypatch.setattr(smartstock, "initialize_database", MagicMock())
    connection = MagicMock()
    connect = MagicMock(return_value=connection)
    monkeypatch.setattr(smartstock.sqlite3, "connect", connect)
    app = smartstock.create_app(database_path=":memory:")
    saved_product = {"id": 1, **product}
    results = [None, saved_product]
    if remaining is not None:
        results.extend([
            {"id": 1, "product_id": 1, "quantity": quantity},
            {**saved_product, "quantity": remaining},
        ])
    connection.execute.return_value.fetchone.side_effect = results
    payload = {"product_id": 1, "quantity": quantity, "request_id": "lab-boundary"}

    # Act
    with app.test_request_context("/api/sales", method="POST", json=payload):
        try:
            result = app.view_functions["record_sale"]()
        except ValueError as error:
            result = app.handle_user_exception(error)
        response = app.make_response(result)

    # Assert
    assert response.status_code == status
    if quantity == 0:
        connect.assert_not_called()
    else:
        connect.assert_called_once_with(":memory:")
        connection.execute.assert_any_call("BEGIN IMMEDIATE")

    data = response.get_json()
    writes = [
        entry for entry in connection.execute.call_args_list
        if entry.args[0].lstrip().startswith(("INSERT", "UPDATE", "DELETE"))
    ]
    if message is not None:
        assert data["error"] == message
        assert writes == []
    else:
        assert data["sale"]["quantity"] == quantity
        assert data["product"]["quantity"] == remaining
        assert len(writes) == 2
        assert writes[0].args[0].lstrip().startswith("INSERT INTO sales")
        assert writes[0].args[1][4] == quantity
        assert writes[1] == call(
            f"UPDATE products SET quantity = quantity - ?, version = version + 1 WHERE id = ? RETURNING {smartstock.PRODUCT_COLUMNS}",
            (quantity, 1),
        )
