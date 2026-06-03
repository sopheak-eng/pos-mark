from pydantic import BaseModel, Field


class ProductBase(BaseModel):
    barcode: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=160)
    category: str = Field(default="", max_length=80)
    image_url: str = ""
    price: float = Field(ge=0)
    stock: int = Field(default=0, ge=0)


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    barcode: str | None = Field(default=None, min_length=1, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=160)
    category: str | None = Field(default=None, max_length=80)
    image_url: str | None = None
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


class SaleItemOut(BaseModel):
    product_id: int
    barcode: str
    name: str
    price: float
    quantity: int
    line_total: float


class Sale(BaseModel):
    id: int
    total: float
    paid: float
    change_due: float
    items: list[SaleItemOut]
