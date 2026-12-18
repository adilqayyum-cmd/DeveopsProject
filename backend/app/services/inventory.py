"""Transactional inventory operations.

The stock-out path locks the product row with SELECT ... FOR UPDATE on PostgreSQL,
so concurrent requests are serialized and stock can never go below zero.
"""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Product, StockTransaction, User

TWO_PLACES = Decimal("0.01")


def _lock_product(db: Session, product_id: int) -> Product:
    product = db.execute(
        select(Product).where(Product.id == product_id).with_for_update()
    ).scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    if not product.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Inactive products cannot be stocked. Reactivate the product first.",
        )
    return product


def receive_stock(
    db: Session,
    *,
    product_id: int,
    quantity: int,
    unit_cost: Decimal | None,
    reference_number: str | None,
    note: str | None,
    user: User,
) -> StockTransaction:
    """Add stock and update weighted-average cost inside one transaction."""
    try:
        product = _lock_product(db, product_id)
        previous = product.quantity_on_hand
        new_quantity = previous + quantity
        old_cost = Decimal(product.cost_price or 0)

        if unit_cost is not None:
            received_cost = Decimal(unit_cost)
            weighted = (old_cost * previous + received_cost * quantity) / Decimal(new_quantity)
            product.cost_price = weighted.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

        product.quantity_on_hand = new_quantity
        transaction = StockTransaction(
            product_id=product.id,
            transaction_type="IN",
            quantity=quantity,
            unit_cost=Decimal(unit_cost) if unit_cost is not None else None,
            previous_quantity=previous,
            new_quantity=new_quantity,
            reference_number=reference_number,
            note=note,
            created_by=user.id,
        )
        db.add(transaction)
        db.commit()
        db.refresh(transaction)
        return transaction
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def issue_stock(
    db: Session,
    *,
    product_id: int,
    quantity: int,
    reference_number: str | None,
    note: str | None,
    user: User,
) -> StockTransaction:
    """Remove stock, refusing any movement that would make stock negative."""
    try:
        product = _lock_product(db, product_id)
        previous = product.quantity_on_hand
        if quantity > previous:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Insufficient stock for {product.sku}: available {previous}, "
                    f"requested {quantity}."
                ),
            )

        new_quantity = previous - quantity
        product.quantity_on_hand = new_quantity
        transaction = StockTransaction(
            product_id=product.id,
            transaction_type="OUT",
            quantity=quantity,
            unit_cost=Decimal(product.cost_price) if product.cost_price is not None else None,
            previous_quantity=previous,
            new_quantity=new_quantity,
            reference_number=reference_number,
            note=note,
            created_by=user.id,
        )
        db.add(transaction)
        db.commit()
        db.refresh(transaction)
        return transaction
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
