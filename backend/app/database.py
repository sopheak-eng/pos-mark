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
                sku TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '',
                supplier_id INTEGER REFERENCES suppliers(id),
                image_url TEXT NOT NULL DEFAULT '',
                cost_price REAL NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
                price REAL NOT NULL CHECK (price >= 0),
                stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS suppliers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                loyalty_points INTEGER NOT NULL DEFAULT 0,
                debt_credit REAL NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS sales (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id INTEGER REFERENCES customers(id),
                total REAL NOT NULL,
                subtotal REAL NOT NULL DEFAULT 0,
                discount REAL NOT NULL DEFAULT 0,
                tax REAL NOT NULL DEFAULT 0,
                paid REAL NOT NULL,
                change_due REAL NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'cash',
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

            CREATE TABLE IF NOT EXISTS stock_movements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                movement_type TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            """
        )
        ensure_columns(
            conn,
            "products",
            {
                "image_url": "TEXT NOT NULL DEFAULT ''",
                "sku": "TEXT NOT NULL DEFAULT ''",
                "supplier_id": "INTEGER REFERENCES suppliers(id)",
                "cost_price": "REAL NOT NULL DEFAULT 0",
            },
        )
        ensure_columns(
            conn,
            "sales",
            {
                "customer_id": "INTEGER REFERENCES customers(id)",
                "subtotal": "REAL NOT NULL DEFAULT 0",
                "discount": "REAL NOT NULL DEFAULT 0",
                "tax": "REAL NOT NULL DEFAULT 0",
                "payment_method": "TEXT NOT NULL DEFAULT 'cash'",
            },
        )

        conn.executemany(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
            [
                ("shop_name", "POS Mart"),
                ("currency", "$"),
                ("tax_rate", "5"),
                ("receipt_footer", "Thank you for shopping with us."),
            ],
        )

        count = conn.execute("SELECT COUNT(*) AS count FROM products").fetchone()["count"]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO products (barcode, sku, name, category, cost_price, price, stock)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    ("8850123456789", "DRK-001", "Instant Coffee", "Drinks", 0.90, 1.50, 80),
                    ("8850987654321", "DRK-002", "Bottled Water", "Drinks", 0.25, 0.60, 120),
                    ("8991111222233", "SNK-001", "Chocolate Biscuit", "Snacks", 0.70, 1.20, 55),
                    ("9550000111122", "FOD-001", "Noodle Cup", "Food", 0.55, 0.95, 64),
                ],
            )


def ensure_columns(conn: sqlite3.Connection, table: str, columns: dict[str, str]) -> None:
    existing = {
        row["name"]
        for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
    }
    for name, definition in columns.items():
        if name not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
