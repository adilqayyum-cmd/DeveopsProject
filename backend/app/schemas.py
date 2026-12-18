"""Pydantic request and response schemas."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

T = TypeVar("T")

SKU_PATTERN = r"^[A-Z0-9][A-Z0-9._-]*$"


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)


def _blank_to_none(value):
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


# ---------------------------------------------------------------------------
# Generic
# ---------------------------------------------------------------------------
class Message(BaseModel):
    message: str


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    pages: int


# ---------------------------------------------------------------------------
# Auth / users
# ---------------------------------------------------------------------------
class LoginRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=128)


class UserRead(ORMModel):
    id: int
    username: str
    email: str
    full_name: str | None = None
    role: str
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


# ---------------------------------------------------------------------------
# Categories
# ---------------------------------------------------------------------------
class CategoryBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)

    _clean_description = field_validator("description", mode="before")(_blank_to_none)


class CategoryCreate(CategoryBase):
    pass


class CategoryUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)

    _clean_description = field_validator("description", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def name_not_null(self) -> "CategoryUpdate":
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")
        return self


class CategoryRead(ORMModel):
    id: int
    name: str
    description: str | None = None
    product_count: int = 0
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Suppliers
# ---------------------------------------------------------------------------
class SupplierBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=150)
    contact_person: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=500)
    is_active: bool = True

    _clean_optional = field_validator("contact_person", "phone", "address", mode="before")(_blank_to_none)


class SupplierCreate(SupplierBase):
    pass


class SupplierUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=150)
    contact_person: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    address: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    _clean_optional = field_validator("contact_person", "phone", "address", mode="before")(_blank_to_none)

    @model_validator(mode="after")
    def required_not_null(self) -> "SupplierUpdate":
        for field_name in ("name", "is_active"):
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class SupplierRead(ORMModel):
    id: int
    name: str
    contact_person: str | None = None
    email: str | None = None
    phone: str | None = None
    address: str | None = None
    is_active: bool
    product_count: int = 0
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------
class ProductBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    sku: str = Field(min_length=1, max_length=50, pattern=SKU_PATTERN)
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None
    category_id: int = Field(gt=0)
    supplier_id: int | None = Field(default=None, gt=0)
    unit: str = Field(default="pcs", min_length=1, max_length=20)
    unit_price: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    cost_price: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)
    reorder_level: int = Field(default=10, ge=0, le=10_000_000)
    warehouse_location: str | None = Field(default=None, max_length=80)

    @field_validator("sku", mode="before")
    @classmethod
    def normalize_sku(cls, value):
        if isinstance(value, str):
            return value.strip().upper()
        return value

    _clean_optional = field_validator("description", "warehouse_location", mode="before")(_blank_to_none)

    @field_validator("description")
    @classmethod
    def description_length(cls, value: str | None) -> str | None:
        if value is not None and len(value) > 2000:
            raise ValueError("description must be at most 2000 characters")
        return value


class ProductCreate(ProductBase):
    pass


class ProductUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    sku: str | None = Field(default=None, min_length=1, max_length=50, pattern=SKU_PATTERN)
    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = None
    category_id: int | None = Field(default=None, gt=0)
    supplier_id: int | None = Field(default=None, gt=0)
    unit: str | None = Field(default=None, min_length=1, max_length=20)
    unit_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    cost_price: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    reorder_level: int | None = Field(default=None, ge=0, le=10_000_000)
    warehouse_location: str | None = Field(default=None, max_length=80)
    is_active: bool | None = None

    @field_validator("sku", mode="before")
    @classmethod
    def normalize_sku(cls, value):
        if isinstance(value, str):
            return value.strip().upper()
        return value

    _clean_optional = field_validator("description", "warehouse_location", mode="before")(_blank_to_none)

    @field_validator("description")
    @classmethod
    def description_length(cls, value: str | None) -> str | None:
        if value is not None and len(value) > 2000:
            raise ValueError("description must be at most 2000 characters")
        return value

    @model_validator(mode="after")
    def required_not_null(self) -> "ProductUpdate":
        required = (
            "sku",
            "name",
            "category_id",
            "unit",
            "unit_price",
            "cost_price",
            "reorder_level",
            "is_active",
        )
        for field_name in required:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null")
        return self


class ProductRead(ORMModel):
    id: int
    sku: str
    name: str
    description: str | None = None
    category_id: int
    category_name: str | None = None
    supplier_id: int | None = None
    supplier_name: str | None = None
    unit: str
    unit_price: float
    cost_price: float
    quantity_on_hand: int
    reorder_level: int
    warehouse_location: str | None = None
    is_active: bool
    is_low_stock: bool
    is_out_of_stock: bool
    stock_value: float
    retail_value: float
    created_at: datetime
    updated_at: datetime


class ProductOption(ORMModel):
    id: int
    sku: str
    name: str
    unit: str
    category_name: str | None = None
    quantity_on_hand: int
    reorder_level: int
    is_low_stock: bool


# ---------------------------------------------------------------------------
# Stock movements
# ---------------------------------------------------------------------------
class StockInCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    product_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=10_000_000)
    unit_cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    reference_number: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)

    _clean_optional = field_validator("reference_number", "note", mode="before")(_blank_to_none)


class StockOutCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    product_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=10_000_000)
    reference_number: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=500)

    _clean_optional = field_validator("reference_number", "note", mode="before")(_blank_to_none)


class StockTransactionRead(ORMModel):
    id: int
    product_id: int
    product_sku: str | None = None
    product_name: str | None = None
    transaction_type: Literal["IN", "OUT"]
    quantity: int
    unit_cost: float | None = None
    previous_quantity: int
    new_quantity: int
    reference_number: str | None = None
    note: str | None = None
    created_by: int
    created_by_username: str | None = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Dashboard and reports
# ---------------------------------------------------------------------------
class DashboardSummary(BaseModel):
    total_products: int
    active_products: int
    total_categories: int
    total_suppliers: int
    total_units: int
    inventory_value_cost: float
    inventory_value_retail: float
    low_stock_count: int
    out_of_stock_count: int
    today_stock_in: int
    today_stock_out: int
    low_stock_items: list[ProductRead]
    recent_transactions: list[StockTransactionRead]


class CategoryBreakdown(BaseModel):
    category_id: int
    category_name: str
    product_count: int
    units: int
    stock_value_cost: float
    stock_value_retail: float


class MovementPoint(BaseModel):
    date: str
    stock_in: int
    stock_out: int


class TopMovingProduct(BaseModel):
    product_id: int
    sku: str
    name: str
    stock_in: int
    stock_out: int
    total_moved: int


class ReportOverview(BaseModel):
    days: int
    generated_at: datetime
    total_units: int
    inventory_value_cost: float
    inventory_value_retail: float
    low_stock_count: int
    out_of_stock_count: int
    period_stock_in: int
    period_stock_out: int
    category_breakdown: list[CategoryBreakdown]
    movement_series: list[MovementPoint]
    top_moving_products: list[TopMovingProduct]
    low_stock_items: list[ProductRead]
