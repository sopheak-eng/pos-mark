from pathlib import Path
import sqlite3


DB_PATH = Path(__file__).resolve().parent.parent / "pos_mart.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                barcode TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL DEFAULT '',
                price REAL NOT NULL CHECK (price >= 0),
                stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                total REAL NOT NULL,
                paid REAL NOT NULL,
                change_due REAL NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sale_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
                product_id INTEGER NOT NULL REFERENCES products(id),
                barcode TEXT NOT NULL,
                name TEXT NOT NULL,
                price REAL NOT NULL,
                quantity INTEGER NOT NULL,
                line_total REAL NOT NULL
            );
            """
        )
        columns = [
            row["name"]
            for row in conn.execute("PRAGMA table_info(products)").fetchall()
        ]
        if "image_url" not in columns:
            conn.execute("ALTER TABLE products ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")

        count = conn.execute("SELECT COUNT(*) AS count FROM products").fetchone()["count"]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO products (barcode, name, category, price, stock)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    ("8850123456789", "Instant Coffee", "Drinks", 1.50, 80),
                    ("8850987654321", "Bottled Water", "Drinks", 0.60, 120),
                    ("8991111222233", "Chocolate Biscuit", "Snacks", 1.20, 55),
                    ("9550000111122", "Noodle Cup", "Food", 0.95, 64),
                ],
            )
