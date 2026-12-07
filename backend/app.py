import base64
import binascii
import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from flask import Flask, jsonify, request, url_for

from db import DATABASE_PATH, initialize_database

PRODUCT_COLUMNS = "id, sku, name, category, price_cents, quantity, low_stock_threshold, image_data"
SALE_COLUMNS = "id, product_id, sku, product_name, quantity, unit_price_cents, total_cents, created_at, cancelled_at"
SQLITE_MAX_INTEGER = 2**63 - 1
MAX_IMAGE_BYTES = 512 * 1024


def read_product(payload):
    if not isinstance(payload, dict):
        raise ValueError("Send a JSON object with the product details.")

    values = []
    for field in ("sku", "name", "category"):
        value = payload.get(field)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{field} must be a nonempty string.")
        values.append(value.strip())

    for field in ("price_cents", "quantity", "low_stock_threshold"):
        value = payload.get(field)
        if type(value) is not int or not 0 <= value <= SQLITE_MAX_INTEGER:
            raise ValueError(f"{field} must be a nonnegative whole number within SQLite's integer range.")
        values.append(value)

    return tuple(values)


def read_image(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Choose a JPEG, PNG, or WebP image.")
    header, _, encoded = value.partition(",")
    if len(encoded) > 4 * ((MAX_IMAGE_BYTES + 2) // 3):
        raise ValueError("The product image must be 512 KB or smaller.")
    try:
        content = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as error:
        raise ValueError("The product image is invalid.") from error
    if len(content) > MAX_IMAGE_BYTES:
        raise ValueError("The product image must be 512 KB or smaller.")
    if (
        (header == "data:image/png;base64" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (header == "data:image/jpeg;base64" and content.startswith(b"\xff\xd8\xff"))
        or (header == "data:image/webp;base64" and content[:4] == b"RIFF" and content[8:12] == b"WEBP")
    ):
        return value
    raise ValueError("Choose a valid JPEG, PNG, or WebP image.")


def read_sale_date(value):
    try:
        if not isinstance(value, str) or "T" not in value:
            raise ValueError
        date = datetime.fromisoformat(value)
        if date.tzinfo is None or date > datetime.now(timezone.utc):
            raise ValueError
        return date.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    except (ValueError, OverflowError) as error:
        raise ValueError("Sale date must be valid and cannot be in the future.") from error


def create_app(database_path=DATABASE_PATH):
    app = Flask(__name__)
    initialize_database(database_path)

    def connect():
        connection = sqlite3.connect(database_path)
        connection.row_factory = sqlite3.Row
        return connection

    @app.errorhandler(404)
    def not_found(_error):
        return jsonify(error="Resource not found."), 404

    @app.errorhandler(ValueError)
    def invalid_product(error):
        return jsonify(error=str(error)), 400

    @app.errorhandler(sqlite3.IntegrityError)
    def integrity_error(error):
        if error.sqlite_errorcode == sqlite3.SQLITE_CONSTRAINT_UNIQUE:
            return jsonify(error="This SKU is already in use."), 409
        return jsonify(error="Product details violate a database constraint."), 400

    @app.get("/api/products")
    def list_products():
        with closing(connect()) as connection:
            rows = connection.execute(f"SELECT {PRODUCT_COLUMNS} FROM products ORDER BY id")
            return jsonify([dict(row) for row in rows])

    @app.get("/api/products/<int:product_id>")
    def get_product(product_id):
        if product_id > SQLITE_MAX_INTEGER:
            return not_found(None)
        with closing(connect()) as connection:
            row = connection.execute(
                f"SELECT {PRODUCT_COLUMNS} FROM products WHERE id = ?", (product_id,)
            ).fetchone()
        if row is None:
            return not_found(None)
        return jsonify(dict(row))

    @app.post("/api/products")
    def create_product():
        payload = request.get_json(silent=True)
        values = (*read_product(payload), read_image(payload.get("image_data")))
        with closing(connect()) as connection, connection:
            row = connection.execute(
                f"""INSERT INTO products (sku, name, category, price_cents, quantity, low_stock_threshold, image_data)
                    VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING {PRODUCT_COLUMNS}""",
                values,
            ).fetchone()
        return jsonify(dict(row)), 201, {
            "Location": url_for("get_product", product_id=row["id"])
        }

    @app.put("/api/products/<int:product_id>")
    def update_product(product_id):
        if product_id > SQLITE_MAX_INTEGER:
            return not_found(None)
        payload = request.get_json(silent=True)
        values = read_product(payload)
        image = read_image(payload.get("image_data"))
        with closing(connect()) as connection, connection:
            row = connection.execute(
                f"""UPDATE products SET sku = ?, name = ?, category = ?, price_cents = ?,
                    quantity = ?, low_stock_threshold = ?,
                    image_data = CASE WHEN ? THEN ? ELSE image_data END WHERE id = ? RETURNING {PRODUCT_COLUMNS}""",
                (*values, "image_data" in payload, image, product_id),
            ).fetchone()
        if row is None:
            return not_found(None)
        return jsonify(dict(row))

    @app.delete("/api/products/<int:product_id>")
    def delete_product(product_id):
        if product_id > SQLITE_MAX_INTEGER:
            return not_found(None)
        with closing(connect()) as connection, connection:
            deleted = connection.execute("DELETE FROM products WHERE id = ?", (product_id,)).rowcount
        if not deleted:
            return not_found(None)
        return "", 204

    @app.get("/api/sales")
    def list_sales():
        with closing(connect()) as connection:
            rows = connection.execute(f"SELECT {SALE_COLUMNS} FROM sales ORDER BY created_at DESC, id DESC")
            return jsonify([dict(row) for row in rows])

    @app.post("/api/sales")
    def record_sale():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            raise ValueError("Send a JSON object with the sale details.")
        for field in ("product_id", "quantity"):
            value = payload.get(field)
            if type(value) is not int or not 1 <= value <= SQLITE_MAX_INTEGER:
                raise ValueError(f"{field} must be a positive whole number.")
        product_id, quantity = payload["product_id"], payload["quantity"]
        request_id = payload.get("request_id")
        if not isinstance(request_id, str) or not 1 <= len(request_id) <= 64:
            raise ValueError("A request ID is required.")

        sold_at = read_sale_date(payload["sold_at"]) if "sold_at" in payload else None

        with closing(connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            previous = connection.execute(
                f"SELECT {SALE_COLUMNS} FROM sales WHERE request_id = ?", (request_id,)
            ).fetchone()
            if previous is not None:
                if (
                    previous["product_id"] != product_id
                    or previous["quantity"] != quantity
                ):
                    return jsonify(error="This request ID belongs to a different sale."), 409
                return jsonify(sale=dict(previous), product=None)

            product = connection.execute(
                f"SELECT {PRODUCT_COLUMNS} FROM products WHERE id = ?", (product_id,)
            ).fetchone()
            if product is None:
                return not_found(None)
            if quantity > product["quantity"]:
                return jsonify(error=f'Only {product["quantity"]} units are available.', product=dict(product)), 409

            total = quantity * product["price_cents"]
            if total > SQLITE_MAX_INTEGER:
                raise ValueError("The sale total exceeds the supported range.")
            sale = connection.execute(
                f"""INSERT INTO sales (request_id, product_id, sku, product_name, quantity, unit_price_cents, total_cents, created_at, restock_product_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), ?) RETURNING {SALE_COLUMNS}""",
                (request_id, product_id, product["sku"], product["name"], quantity, product["price_cents"], total, sold_at, product_id),
            ).fetchone()
            updated = connection.execute(
                f"UPDATE products SET quantity = quantity - ? WHERE id = ? RETURNING {PRODUCT_COLUMNS}",
                (quantity, product_id),
            ).fetchone()
        return jsonify(sale=dict(sale), product=dict(updated)), 201

    @app.patch("/api/sales/<int:sale_id>")
    def update_sale_date(sale_id):
        if sale_id > SQLITE_MAX_INTEGER:
            return not_found(None)
        payload = request.get_json(silent=True)
        sold_at = read_sale_date(payload.get("sold_at") if isinstance(payload, dict) else None)
        with closing(connect()) as connection, connection:
            sale = connection.execute(
                f"UPDATE sales SET created_at = ? WHERE id = ? AND cancelled_at IS NULL RETURNING {SALE_COLUMNS}",
                (sold_at, sale_id),
            ).fetchone()
            if sale is None:
                if connection.execute("SELECT 1 FROM sales WHERE id = ?", (sale_id,)).fetchone():
                    return jsonify(error="A cancelled sale cannot be edited."), 409
                return not_found(None)
        return jsonify(dict(sale))

    @app.post("/api/sales/<int:sale_id>/cancel")
    def cancel_sale(sale_id):
        if sale_id > SQLITE_MAX_INTEGER:
            return not_found(None)
        with closing(connect()) as connection, connection:
            connection.execute("BEGIN IMMEDIATE")
            sale = connection.execute(
                f"SELECT {SALE_COLUMNS}, restock_product_id FROM sales WHERE id = ?", (sale_id,)
            ).fetchone()
            if sale is None:
                return not_found(None)
            if sale["cancelled_at"] is not None:
                return jsonify(sale={key: sale[key] for key in sale.keys() if key != "restock_product_id"}, product=None)
            if sale["restock_product_id"] is None:
                return jsonify(error="The original product could not be identified. No stock was restored."), 409

            restored = connection.execute(
                f"""UPDATE products SET quantity = quantity + ?
                    WHERE id = ? AND quantity <= ? RETURNING {PRODUCT_COLUMNS}""",
                (sale["quantity"], sale["restock_product_id"], SQLITE_MAX_INTEGER - sale["quantity"]),
            ).fetchone()
            if restored is None:
                return jsonify(error="The sold quantity could not be restored to inventory."), 409
            cancelled = connection.execute(
                f"""UPDATE sales SET cancelled_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                    WHERE id = ? RETURNING {SALE_COLUMNS}""",
                (sale_id,),
            ).fetchone()
        return jsonify(sale=dict(cancelled), product=dict(restored))

    return app
