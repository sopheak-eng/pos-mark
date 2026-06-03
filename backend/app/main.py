from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlite3 import IntegrityError

from .database import get_connection, init_db
from .schemas import (
    Customer,
    CustomerCreate,
    Dashboard,
    Product,
    ProductCreate,
    ProductUpdate,
    Sale,
    SaleCreate,
    SettingsUpdate,
    StockMovement,
    StockMovementCreate,
    Supplier,
    SupplierCreate,
)


app = FastAPI(title="POS Mart API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup() -> None:
    init_db()


def row_to_product(row) -> Product:
    return Product(
        id=row["id"],
        barcode=row["barcode"],
        sku=row["sku"],
        name=row["name"],
        category=row["category"],
        supplier_id=row["supplier_id"],
        image_url=row["image_url"],
        cost_price=row["cost_price"],
        price=row["price"],
        stock=row["stock"],
    )


def normalize_barcode(value: str) -> str:
    return "".join(char for char in value if char.isalnum()).upper()


def row_to_sale(conn, row) -> Sale:
    item_rows = conn.execute(
        "SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id",
        (row["id"],),
    ).fetchall()
    return Sale(
        id=row["id"],
        subtotal=row["subtotal"],
        discount=row["discount"],
        tax=row["tax"],
        total=row["total"],
        paid=row["paid"],
        change_due=row["change_due"],
        payment_method=row["payment_method"],
        created_at=row["created_at"],
        items=[
            {
                "product_id": item["product_id"],
                "barcode": item["barcode"],
                "name": item["name"],
                "price": item["price"],
                "quantity": item["quantity"],
                "line_total": item["line_total"],
            }
            for item in item_rows
        ],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/dashboard", response_model=Dashboard)
def dashboard() -> Dashboard:
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN date(created_at) = date('now', 'localtime') THEN total ELSE 0 END), 0) AS today_sales,
                COUNT(*) AS total_orders,
                COALESCE(SUM(total), 0) AS revenue
            FROM sales
            """
        ).fetchone()
        profit_row = conn.execute(
            """
            SELECT COALESCE(SUM((si.price - p.cost_price) * si.quantity), 0) AS profit
            FROM sale_items si
            JOIN products p ON p.id = si.product_id
            """
        ).fetchone()
        low_stock = conn.execute(
            "SELECT COUNT(*) AS count FROM products WHERE stock <= 10"
        ).fetchone()["count"]
    return Dashboard(
        today_sales=row["today_sales"],
        total_orders=row["total_orders"],
        low_stock_count=low_stock,
        revenue=row["revenue"],
        profit=profit_row["profit"],
    )


@app.get("/products", response_model=list[Product])
def list_products(search: str = Query(default="")) -> list[Product]:
    with get_connection() as conn:
        if search:
            rows = conn.execute(
                """
                SELECT * FROM products
                WHERE barcode LIKE ? OR sku LIKE ? OR name LIKE ? OR category LIKE ?
                ORDER BY name
                """,
                (f"%{search}%", f"%{search}%", f"%{search}%", f"%{search}%"),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM products ORDER BY name").fetchall()
    return [row_to_product(row) for row in rows]


@app.get("/products/barcode/{barcode}", response_model=Product)
def get_product_by_barcode(barcode: str) -> Product:
    normalized = normalize_barcode(barcode)
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT * FROM products
            WHERE barcode = ?
               OR UPPER(REPLACE(REPLACE(REPLACE(barcode, ' ', ''), '-', ''), '.', '')) = ?
            """,
            (barcode, normalized),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return row_to_product(row)


@app.post("/products", response_model=Product, status_code=201)
def create_product(product: ProductCreate) -> Product:
    with get_connection() as conn:
        try:
            cursor = conn.execute(
                """
                INSERT INTO products
                    (barcode, sku, name, category, supplier_id, image_url, cost_price, price, stock)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    product.barcode,
                    product.sku,
                    product.name,
                    product.category,
                    product.supplier_id,
                    product.image_url,
                    product.cost_price,
                    product.price,
                    product.stock,
                ),
            )
        except IntegrityError:
            raise HTTPException(status_code=409, detail="Barcode already exists")
        row = conn.execute("SELECT * FROM products WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return row_to_product(row)


@app.patch("/products/{product_id}", response_model=Product)
def update_product(product_id: int, product: ProductUpdate) -> Product:
    updates = product.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")

    fields = ", ".join([f"{key} = ?" for key in updates])
    values = list(updates.values()) + [product_id]

    with get_connection() as conn:
        try:
            conn.execute(
                f"UPDATE products SET {fields}, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                values,
            )
        except IntegrityError:
            raise HTTPException(status_code=409, detail="Barcode already exists")
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return row_to_product(row)


@app.delete("/products/{product_id}", status_code=204)
def delete_product(product_id: int) -> None:
    with get_connection() as conn:
        cursor = conn.execute("DELETE FROM products WHERE id = ?", (product_id,))
    if cursor.rowcount == 0:
        raise HTTPException(status_code=404, detail="Product not found")


@app.post("/sales", response_model=Sale, status_code=201)
def create_sale(sale: SaleCreate) -> Sale:
    quantities: dict[int, int] = {}
    for item in sale.items:
        quantities[item.product_id] = quantities.get(item.product_id, 0) + item.quantity

    product_ids = list(quantities.keys())
    placeholders = ",".join("?" for _ in product_ids)

    with get_connection() as conn:
        rows = conn.execute(
            f"SELECT * FROM products WHERE id IN ({placeholders})",
            product_ids,
        ).fetchall()
        products = {row["id"]: row for row in rows}

        missing = [product_id for product_id in product_ids if product_id not in products]
        if missing:
            raise HTTPException(status_code=404, detail=f"Product not found: {missing[0]}")

        sale_items = []
        subtotal = 0.0
        for product_id, quantity in quantities.items():
            product = products[product_id]
            if product["stock"] < quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Not enough stock for {product['name']}",
                )
            line_total = round(product["price"] * quantity, 2)
            subtotal += line_total
            sale_items.append((product, quantity, line_total))

        subtotal = round(subtotal, 2)
        discount = min(round(sale.discount, 2), subtotal)
        tax = round((subtotal - discount) * (sale.tax_rate / 100), 2)
        total = round(subtotal - discount + tax, 2)
        if sale.paid < total:
            raise HTTPException(status_code=400, detail="Paid amount is less than total")

        cursor = conn.execute(
            """
            INSERT INTO sales
                (customer_id, subtotal, discount, tax, total, paid, change_due, payment_method)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sale.customer_id,
                subtotal,
                discount,
                tax,
                total,
                sale.paid,
                round(sale.paid - total, 2),
                sale.payment_method,
            ),
        )
        sale_id = cursor.lastrowid

        for product, quantity, line_total in sale_items:
            conn.execute(
                """
                INSERT INTO sale_items
                    (sale_id, product_id, barcode, name, price, quantity, line_total)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sale_id,
                    product["id"],
                    product["barcode"],
                    product["name"],
                    product["price"],
                    quantity,
                    line_total,
                ),
            )
            conn.execute(
                "UPDATE products SET stock = stock - ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (quantity, product["id"]),
            )
            conn.execute(
                """
                INSERT INTO stock_movements (product_id, movement_type, quantity, note)
                VALUES (?, 'out', ?, ?)
                """,
                (product["id"], quantity, f"Sale #{sale_id}"),
            )

        if sale.customer_id:
            points = int(total)
            conn.execute(
                "UPDATE customers SET loyalty_points = loyalty_points + ? WHERE id = ?",
                (points, sale.customer_id),
            )

        row = conn.execute("SELECT * FROM sales WHERE id = ?", (sale_id,)).fetchone()

    return row_to_sale(conn, row)


@app.get("/sales", response_model=list[Sale])
def list_sales(limit: int = Query(default=25, ge=1, le=100)) -> list[Sale]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM sales ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [row_to_sale(conn, row) for row in rows]


@app.get("/customers", response_model=list[Customer])
def list_customers() -> list[Customer]:
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM customers ORDER BY name").fetchall()
    return [Customer(**dict(row)) for row in rows]


@app.post("/customers", response_model=Customer, status_code=201)
def create_customer(customer: CustomerCreate) -> Customer:
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO customers (name, phone, email, loyalty_points, debt_credit)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                customer.name,
                customer.phone,
                customer.email,
                customer.loyalty_points,
                customer.debt_credit,
            ),
        )
        row = conn.execute("SELECT * FROM customers WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return Customer(**dict(row))


@app.get("/suppliers", response_model=list[Supplier])
def list_suppliers() -> list[Supplier]:
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM suppliers ORDER BY name").fetchall()
    return [Supplier(**dict(row)) for row in rows]


@app.post("/suppliers", response_model=Supplier, status_code=201)
def create_supplier(supplier: SupplierCreate) -> Supplier:
    with get_connection() as conn:
        cursor = conn.execute(
            "INSERT INTO suppliers (name, phone, email, address) VALUES (?, ?, ?, ?)",
            (supplier.name, supplier.phone, supplier.email, supplier.address),
        )
        row = conn.execute("SELECT * FROM suppliers WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return Supplier(**dict(row))


@app.get("/inventory/movements", response_model=list[StockMovement])
def list_stock_movements(limit: int = Query(default=50, ge=1, le=200)) -> list[StockMovement]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT sm.*, p.name AS product_name
            FROM stock_movements sm
            JOIN products p ON p.id = sm.product_id
            ORDER BY sm.id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
    return [StockMovement(**dict(row)) for row in rows]


@app.post("/inventory/movements", response_model=StockMovement, status_code=201)
def create_stock_movement(movement: StockMovementCreate) -> StockMovement:
    amount = movement.quantity if movement.movement_type == "in" else -movement.quantity
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM products WHERE id = ?",
            (movement.product_id,),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Product not found")
        if row["stock"] + amount < 0:
            raise HTTPException(status_code=400, detail="Stock cannot go below zero")
        conn.execute(
            "UPDATE products SET stock = stock + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (amount, movement.product_id),
        )
        cursor = conn.execute(
            """
            INSERT INTO stock_movements (product_id, movement_type, quantity, note)
            VALUES (?, ?, ?, ?)
            """,
            (movement.product_id, movement.movement_type, movement.quantity, movement.note),
        )
        created = conn.execute(
            """
            SELECT sm.*, p.name AS product_name
            FROM stock_movements sm
            JOIN products p ON p.id = sm.product_id
            WHERE sm.id = ?
            """,
            (cursor.lastrowid,),
        ).fetchone()
    return StockMovement(**dict(created))


@app.get("/reports")
def reports() -> dict:
    with get_connection() as conn:
        daily = conn.execute(
            """
            SELECT date(created_at) AS day, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue
            FROM sales
            GROUP BY date(created_at)
            ORDER BY day DESC
            LIMIT 14
            """
        ).fetchall()
        products = conn.execute(
            """
            SELECT name, SUM(quantity) AS quantity, SUM(line_total) AS revenue
            FROM sale_items
            GROUP BY product_id, name
            ORDER BY quantity DESC
            LIMIT 10
            """
        ).fetchall()
        inventory = conn.execute(
            "SELECT name, stock, price, cost_price FROM products ORDER BY stock ASC LIMIT 20"
        ).fetchall()
        cashiers = [
            {"cashier": "Admin", "orders": row["orders"], "revenue": row["revenue"]}
            for row in daily[:1]
        ]
    return {
        "daily_sales": [dict(row) for row in daily],
        "product_sales": [dict(row) for row in products],
        "inventory": [dict(row) for row in inventory],
        "cashier_performance": cashiers,
    }


@app.get("/settings")
def get_settings() -> dict[str, str]:
    with get_connection() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    return {row["key"]: row["value"] for row in rows}


@app.put("/settings")
def update_settings(settings: SettingsUpdate) -> dict[str, str]:
    values = {
        "shop_name": settings.shop_name,
        "currency": settings.currency,
        "tax_rate": str(settings.tax_rate),
        "receipt_footer": settings.receipt_footer,
    }
    with get_connection() as conn:
        conn.executemany(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            list(values.items()),
        )
    return values
