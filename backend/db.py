import sqlite3
from contextlib import closing
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BACKEND_DIR / "inventory.sqlite3"
SCHEMA_PATH = BACKEND_DIR / "schema.sql"


def initialize_database(database_path=DATABASE_PATH):
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    with closing(sqlite3.connect(database_path)) as connection:
        connection.executescript(schema)
        with connection:
            connection.execute("BEGIN IMMEDIATE")
            columns = {column[1] for column in connection.execute("PRAGMA table_info(products)")}
            if "image_data" not in columns:
                connection.execute("ALTER TABLE products ADD COLUMN image_data TEXT")
            if "version" not in columns:
                connection.execute("ALTER TABLE products ADD COLUMN version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0)")
            if "archived_at" not in columns:
                connection.execute("ALTER TABLE products ADD COLUMN archived_at TEXT")
            sale_columns = {column[1] for column in connection.execute("PRAGMA table_info(sales)")}
            if "cancelled_at" not in sale_columns:
                connection.execute("ALTER TABLE sales ADD COLUMN cancelled_at TEXT")
            if "restock_product_id" not in sale_columns:
                connection.execute("ALTER TABLE sales ADD COLUMN restock_product_id INTEGER")
                connection.execute("""
                    UPDATE sales SET restock_product_id = product_id
                    WHERE EXISTS (
                        SELECT 1 FROM products WHERE products.id = sales.product_id
                        AND products.sku = sales.sku
                    )
                """)
            connection.execute("CREATE INDEX IF NOT EXISTS sales_restock_product ON sales(restock_product_id)")
            connection.execute("""
                CREATE TRIGGER IF NOT EXISTS unlink_deleted_product
                AFTER DELETE ON products
                BEGIN
                    UPDATE sales SET restock_product_id = NULL WHERE restock_product_id = OLD.id;
                END
            """)


if __name__ == "__main__":
    initialize_database()
