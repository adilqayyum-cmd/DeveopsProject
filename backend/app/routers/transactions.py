from __future__ import annotations

import math
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import get_current_user
from app.models import Product, StockTransaction
from app.schemas import Page, StockTransactionRead

router = APIRouter(
    prefix="/transactions", tags=["Transactions"], dependencies=[Depends(get_current_user)]
)


@router.get("", response_model=Page[StockTransactionRead])
def list_transactions(
    product_id: int | None = Query(default=None, gt=0),
    transaction_type: Literal["IN", "OUT"] | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    q: str | None = Query(default=None, max_length=150),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> Page[StockTransactionRead]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="date_from must be on or before date_to.",
        )

    conditions = []
    if product_id is not None:
        conditions.append(StockTransaction.product_id == product_id)
    if transaction_type is not None:
        conditions.append(StockTransaction.transaction_type == transaction_type)
    if date_from is not None:
        start = datetime.combine(date_from, time.min, tzinfo=timezone.utc)
        conditions.append(StockTransaction.created_at >= start)
    if date_to is not None:
        end_exclusive = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc)
        conditions.append(StockTransaction.created_at < end_exclusive)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        conditions.append(
            or_(
                StockTransaction.reference_number.ilike(pattern),
                StockTransaction.note.ilike(pattern),
                Product.sku.ilike(pattern),
                Product.name.ilike(pattern),
            )
        )

    base = select(StockTransaction).join(Product, StockTransaction.product_id == Product.id)
    total = db.scalar(select(func.count()).select_from(base.where(*conditions).subquery())) or 0

    items = list(
        db.scalars(
            base.options(
                selectinload(StockTransaction.product),
                selectinload(StockTransaction.created_by_user),
            )
            .where(*conditions)
            .order_by(StockTransaction.created_at.desc(), StockTransaction.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    pages = math.ceil(total / page_size) if total else 0
    return Page(items=items, total=total, page=page, page_size=page_size, pages=pages)
