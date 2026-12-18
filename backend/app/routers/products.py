from __future__ import annotations

import math
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import get_current_user
from app.models import Category, Product, Supplier
from app.schemas import Page, ProductCreate, ProductOption, ProductRead, ProductUpdate

router = APIRouter(prefix="/products", tags=["Products"], dependencies=[Depends(get_current_user)])

SORT_COLUMNS = {
    "name": Product.name,
    "sku": Product.sku,
    "quantity_on_hand": Product.quantity_on_hand,
    "unit_price": Product.unit_price,
    "cost_price": Product.cost_price,
    "created_at": Product.created_at,
    "updated_at": Product.updated_at,
}


def _product_stmt():
    return select(Product).options(selectinload(Product.category), selectinload(Product.supplier))


def _get_product(db: Session, product_id: int) -> Product:
    product = db.scalar(_product_stmt().where(Product.id == product_id))
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return product


def _get_category(db: Session, category_id: int) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Category {category_id} does not exist.",
        )
    return category


def _get_supplier(db: Session, supplier_id: int) -> Supplier:
    supplier = db.get(Supplier, supplier_id)
    if supplier is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Supplier {supplier_id} does not exist.",
        )
    return supplier


def _ensure_sku_unique(db: Session, sku: str, exclude_id: int | None = None) -> None:
    stmt = select(Product.id).where(func.upper(Product.sku) == sku.upper())
    if exclude_id is not None:
        stmt = stmt.where(Product.id != exclude_id)
    if db.scalar(stmt) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A product with SKU '{sku}' already exists.",
        )


@router.get("/options", response_model=list[ProductOption])
def product_options(db: Session = Depends(get_db)) -> list[Product]:
    return list(
        db.scalars(
            select(Product)
            .options(selectinload(Product.category))
            .where(Product.is_active.is_(True))
            .order_by(Product.name.asc())
        ).all()
    )


@router.get("", response_model=Page[ProductRead])
def list_products(
    q: str | None = Query(default=None, max_length=150),
    category_id: int | None = Query(default=None, gt=0),
    supplier_id: int | None = Query(default=None, gt=0),
    low_stock: bool | None = Query(default=None),
    out_of_stock: bool | None = Query(default=None),
    is_active: bool | None = Query(default=True),
    include_inactive: bool = Query(default=False),
    sort_by: Literal[
        "name", "sku", "quantity_on_hand", "unit_price", "cost_price", "created_at", "updated_at"
    ] = Query(default="name"),
    sort_order: Literal["asc", "desc"] = Query(default="asc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> Page[ProductRead]:
    conditions = []
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                Product.name.ilike(pattern),
                Product.sku.ilike(pattern),
                Product.description.ilike(pattern),
            )
        )
    if category_id is not None:
        conditions.append(Product.category_id == category_id)
    if supplier_id is not None:
        conditions.append(Product.supplier_id == supplier_id)
    if low_stock is True:
        conditions.append(Product.quantity_on_hand <= Product.reorder_level)
    if out_of_stock is True:
        conditions.append(Product.quantity_on_hand == 0)
    if not include_inactive and is_active is not None:
        conditions.append(Product.is_active.is_(is_active))

    total = db.scalar(select(func.count(Product.id)).where(*conditions)) or 0

    sort_column = SORT_COLUMNS[sort_by]
    order_clause = sort_column.desc() if sort_order == "desc" else sort_column.asc()
    items = list(
        db.scalars(
            _product_stmt()
            .where(*conditions)
            .order_by(order_clause, Product.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    pages = math.ceil(total / page_size) if total else 0
    return Page(items=items, total=total, page=page, page_size=page_size, pages=pages)


@router.post("", response_model=ProductRead, status_code=status.HTTP_201_CREATED)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)) -> Product:
    _ensure_sku_unique(db, payload.sku)
    category = _get_category(db, payload.category_id)
    supplier = _get_supplier(db, payload.supplier_id) if payload.supplier_id is not None else None

    product = Product(
        sku=payload.sku,
        name=payload.name,
        description=payload.description,
        category_id=category.id,
        supplier_id=supplier.id if supplier else None,
        unit=payload.unit,
        unit_price=payload.unit_price,
        cost_price=payload.cost_price,
        reorder_level=payload.reorder_level,
        warehouse_location=payload.warehouse_location,
        is_active=True,
        quantity_on_hand=0,
    )
    product.category = category
    product.supplier = supplier
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@router.get("/{product_id}", response_model=ProductRead)
def get_product(product_id: int, db: Session = Depends(get_db)) -> Product:
    return _get_product(db, product_id)


@router.put("/{product_id}", response_model=ProductRead)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)) -> Product:
    product = _get_product(db, product_id)
    updates = payload.model_dump(exclude_unset=True)

    if "sku" in updates:
        _ensure_sku_unique(db, updates["sku"], exclude_id=product_id)
    if "category_id" in updates:
        product.category = _get_category(db, updates["category_id"])
    if "supplier_id" in updates:
        product.supplier = _get_supplier(db, updates["supplier_id"]) if updates["supplier_id"] is not None else None

    for field, value in updates.items():
        setattr(product, field, value)

    db.commit()
    db.refresh(product)
    return product


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, db: Session = Depends(get_db)) -> Response:
    """Soft delete: keeps transaction history intact while hiding the product from stock operations."""
    product = _get_product(db, product_id)
    product.is_active = False
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
