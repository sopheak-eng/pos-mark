from pydantic import BaseModel, Field


class ProductBase(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)
    sku: str = Field(default="", max_length=80)
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(default="", max_length=80)
    supplier_id: int | None = None
    image_url: str = ""
    cost_price: float = Field(default=0, ge=0)
    price: float = Field(ge=0)
    stock: int = Field(default=0, ge=0)


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    barcode: str | None = Field(default=None, min_length=1, max_length=64)
    sku: str | None = Field(default=None, max_length=80)
    name: str | None = Field(default=None, min_length=1, max_length=160)
    category: str | None = Field(default=None, max_length=80)
    supplier_id: int | None = None
    image_url: str | None = None
    cost_price: float | None = Field(default=None, ge=0)
    price: float | None = Field(default=None, ge=0)
    stock: int | None = Field(default=None, ge=0)


class Product(ProductBase):
    id: int


class SaleItemIn(BaseModel):
    product_id: int
    quantity: int = Field(ge=1)


class SaleCreate(BaseModel):
    items: list[SaleItemIn] = Field(min_length=1)
    paid: float = Field(ge=0)
    discount: float = Field(default=0, ge=0)
    tax_rate: float = Field(default=0, ge=0)
    payment_method: str = Field(default="cash", max_length=40)
    customer_id: int | None = None


class SaleItemOut(BaseModel):
    product_id: int
    barcode: str
    name: str
    price: float
    quantity: int
    line_total: float


class Sale(BaseModel):
    id: int
    subtotal: float
    discount: float
    tax: float
    total: float
    paid: float
    change_due: float
    payment_method: str
    created_at: str | None = None
    items: list[SaleItemOut]


class CustomerBase(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    phone: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=160)
    loyalty_points: int = Field(default=0, ge=0)
    debt_credit: float = 0


class CustomerCreate(CustomerBase):
    pass


class Customer(CustomerBase):
    id: int
    created_at: str | None = None


class SupplierBase(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    phone: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=160)
    address: str = Field(default="", max_length=240)


class SupplierCreate(SupplierBase):
    pass


class Supplier(SupplierBase):
    id: int
    created_at: str | None = None


class StockMovementCreate(BaseModel):
    product_id: int
    movement_type: str = Field(pattern="^(in|out)$")
    quantity: int = Field(gt=0)
    note: str = Field(default="", max_length=240)


class StockMovement(BaseModel):
    id: int
    product_id: int
    product_name: str
    movement_type: str
    quantity: int
    note: str
    created_at: str


class Dashboard(BaseModel):
    today_sales: float
    total_orders: int
    low_stock_count: int
    revenue: float
    profit: float


class SettingsUpdate(BaseModel):
    shop_name: str = "POS Mart"
    currency: str = "$"
    tax_rate: float = Field(default=5, ge=0)
    receipt_footer: str = "Thank you for shopping with us."
