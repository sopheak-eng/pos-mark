from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlite3 import IntegrityError

from .database import get_connection, init_db
from .schemas import Product, ProductCreate, ProductUpdate, Sale, SaleCreate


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
        name=row["name"],
        category=row["category"],
        image_url=row["image_url"],
        price=row["price"],
        stock=row["stock"],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/products", response_model=list[Product])
def list_products(search: str = Query(default="")) -> list[Product]:
    with get_connection() as conn:
        if search:
            rows = conn.execute(
                """
                SELECT * FROM products
                WHERE barcode LIKE ? OR name LIKE ? OR category LIKE ?
                ORDER BY name
                """,
                (f"%{search}%", f"%{search}%", f"%{search}%"),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM products ORDER BY name").fetchall()
    return [row_to_product(row) for row in rows]


@app.get("/products/barcode/{barcode}", response_model=Product)
def get_product_by_barcode(barcode: str) -> Product:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM products WHERE barcode = ?", (barcode,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Product not found")
    return row_to_product(row)


@app.post("/products", response_model=Product, status_code=201)
def create_product(product: ProductCreate) -> Product:
    with get_connection() as conn:
        try:
            cursor = conn.execute(
                """
                INSERT INTO products (barcode, name, category, image_url, price, stock)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    product.barcode,
                    product.name,
                    product.category,
                    product.image_url,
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
        total = 0.0
        for product_id, quantity in quantities.items():
            product = products[product_id]
            if product["stock"] < quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Not enough stock for {product['name']}",
                )
            line_total = round(product["price"] * quantity, 2)
            total += line_total
            sale_items.append((product, quantity, line_total))

        total = round(total, 2)
        if sale.paid < total:
            raise HTTPException(status_code=400, detail="Paid amount is less than total")

        cursor = conn.execute(
            "INSERT INTO sales (total, paid, change_due) VALUES (?, ?, ?)",
            (total, sale.paid, round(sale.paid - total, 2)),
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

        rows = conn.execute(
            "SELECT * FROM sale_items WHERE sale_id = ? ORDER BY id",
            (sale_id,),
        ).fetchall()

    return Sale(
        id=sale_id,
        total=total,
        paid=sale.paid,
        change_due=round(sale.paid - total, 2),
        items=[
            {
                "product_id": row["product_id"],
                "barcode": row["barcode"],
                "name": row["name"],
                "price": row["price"],
                "quantity": row["quantity"],
                "line_total": row["line_total"],
            }
            for row in rows
        ],
    )
