from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import get_current_user
from app.models import Product, StockTransaction, User
from app.schemas import ProductRead, StockInCreate, StockOutCreate, StockTransactionRead
from app.services import inventory

router = APIRouter(prefix="/stock", tags=["Stock Movements"], dependencies=[Depends(get_current_user)])


def _load_transaction(db: Session, transaction_id: int) -> StockTransaction:
    transaction = db.scalar(
        select(StockTransaction)
        .options(selectinload(StockTransaction.product), selectinload(StockTransaction.created_by_user))
        .where(StockTransaction.id == transaction_id)
    )
    assert transaction is not None
    return transaction


@router.post("/in", response_model=StockTransactionRead, status_code=status.HTTP_201_CREATED)
def stock_in(
    payload: StockInCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockTransaction:
    transaction = inventory.receive_stock(
        db,
        product_id=payload.product_id,
        quantity=payload.quantity,
        unit_cost=payload.unit_cost,
        reference_number=payload.reference_number,
        note=payload.note,
        user=current_user,
    )
    return _load_transaction(db, transaction.id)


@router.post("/out", response_model=StockTransactionRead, status_code=status.HTTP_201_CREATED)
def stock_out(
    payload: StockOutCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> StockTransaction:
    transaction = inventory.issue_stock(
        db,
        product_id=payload.product_id,
        quantity=payload.quantity,
        reference_number=payload.reference_number,
        note=payload.note,
        user=current_user,
    )
    return _load_transaction(db, transaction.id)


@router.get("/low-stock", response_model=list[ProductRead])
def low_stock_products(db: Session = Depends(get_db)) -> list[Product]:
    return list(
        db.scalars(
            select(Product)
            .options(selectinload(Product.category), selectinload(Product.supplier))
            .where(Product.is_active.is_(True), Product.quantity_on_hand <= Product.reorder_level)
            .order_by((Product.quantity_on_hand - Product.reorder_level).asc(), Product.name.asc())
            .limit(100)
        ).all()
    )
