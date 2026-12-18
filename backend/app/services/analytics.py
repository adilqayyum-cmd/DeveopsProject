"""Dashboard and report aggregations."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Category, Product, StockTransaction, Supplier
from app.schemas import (
    CategoryBreakdown,
    DashboardSummary,
    MovementPoint,
    ReportOverview,
    TopMovingProduct,
)


def _count(db: Session, model, *conditions) -> int:
    return int(db.scalar(select(func.count(model.id)).where(*conditions)) or 0)


def _active_product_query():
    return (
        select(Product)
        .options(selectinload(Product.category), selectinload(Product.supplier))
        .where(Product.is_active.is_(True))
    )


def _low_stock_items(db: Session, limit: int) -> list[Product]:
    return list(
        db.scalars(
            _active_product_query()
            .where(Product.quantity_on_hand <= Product.reorder_level)
            .order_by((Product.quantity_on_hand - Product.reorder_level).asc(), Product.name.asc())
            .limit(limit)
        ).all()
    )


def _recent_transactions(db: Session, limit: int) -> list[StockTransaction]:
    return list(
        db.scalars(
            select(StockTransaction)
            .options(
                selectinload(StockTransaction.product),
                selectinload(StockTransaction.created_by_user),
            )
            .order_by(StockTransaction.created_at.desc(), StockTransaction.id.desc())
            .limit(limit)
        ).all()
    )


def _active_totals(db: Session) -> tuple[int, float, float]:
    units, cost_value, retail_value = db.execute(
        select(
            func.coalesce(func.sum(Product.quantity_on_hand), 0),
            func.coalesce(func.sum(Product.quantity_on_hand * Product.cost_price), 0),
            func.coalesce(func.sum(Product.quantity_on_hand * Product.unit_price), 0),
        ).where(Product.is_active.is_(True))
    ).one()
    return int(units or 0), float(cost_value or 0), float(retail_value or 0)


def _utc_day_start(day) -> datetime:
    return datetime.combine(day, time.min, tzinfo=timezone.utc)


def _to_utc_date(value: datetime):
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).date()
    return value.date()


def build_dashboard_summary(db: Session) -> DashboardSummary:
    today_start = _utc_day_start(datetime.now(timezone.utc).date())
    units, cost_value, retail_value = _active_totals(db)

    movement = {"IN": 0, "OUT": 0}
    rows = db.execute(
        select(StockTransaction.transaction_type, func.coalesce(func.sum(StockTransaction.quantity), 0))
        .where(StockTransaction.created_at >= today_start)
        .group_by(StockTransaction.transaction_type)
    ).all()
    for txn_type, quantity in rows:
        movement[txn_type] = int(quantity or 0)

    return DashboardSummary(
        total_products=_count(db, Product),
        active_products=_count(db, Product, Product.is_active.is_(True)),
        total_categories=_count(db, Category),
        total_suppliers=_count(db, Supplier),
        total_units=units,
        inventory_value_cost=round(cost_value, 2),
        inventory_value_retail=round(retail_value, 2),
        low_stock_count=_count(
            db,
            Product,
            Product.is_active.is_(True),
            Product.quantity_on_hand <= Product.reorder_level,
        ),
        out_of_stock_count=_count(
            db, Product, Product.is_active.is_(True), Product.quantity_on_hand == 0
        ),
        today_stock_in=movement["IN"],
        today_stock_out=movement["OUT"],
        low_stock_items=_low_stock_items(db, 8),
        recent_transactions=_recent_transactions(db, 6),
    )


def build_report_overview(db: Session, days: int) -> ReportOverview:
    now = datetime.now(timezone.utc)
    today = now.date()
    period_start = _utc_day_start(today - timedelta(days=days - 1))

    units, cost_value, retail_value = _active_totals(db)

    # Movement series and period totals
    series: dict[str, list[int]] = {
        (today - timedelta(days=offset)).isoformat(): [0, 0] for offset in range(days - 1, -1, -1)
    }
    period_in = 0
    period_out = 0
    txn_rows = db.execute(
        select(
            StockTransaction.transaction_type,
            StockTransaction.quantity,
            StockTransaction.created_at,
        ).where(StockTransaction.created_at >= period_start)
    ).all()
    for txn_type, quantity, created_at in txn_rows:
        day_key = _to_utc_date(created_at).isoformat()
        if txn_type == "IN":
            period_in += int(quantity)
            if day_key in series:
                series[day_key][0] += int(quantity)
        else:
            period_out += int(quantity)
            if day_key in series:
                series[day_key][1] += int(quantity)

    movement_series = [
        MovementPoint(date=day_key, stock_in=values[0], stock_out=values[1])
        for day_key, values in series.items()
    ]

    # Category breakdown (active products only)
    categories = db.scalars(
        select(Category).options(selectinload(Category.products)).order_by(func.lower(Category.name))
    ).all()
    category_breakdown = []
    for category in categories:
        active_products = [p for p in category.products if p.is_active]
        category_breakdown.append(
            CategoryBreakdown(
                category_id=category.id,
                category_name=category.name,
                product_count=len(active_products),
                units=sum(p.quantity_on_hand for p in active_products),
                stock_value_cost=round(sum(p.stock_value for p in active_products), 2),
                stock_value_retail=round(sum(p.retail_value for p in active_products), 2),
            )
        )
    category_breakdown.sort(key=lambda row: (-row.stock_value_cost, row.category_name.lower()))

    # Top moving products in the period
    moving: dict[int, dict] = {}
    top_rows = db.execute(
        select(
            Product.id,
            Product.sku,
            Product.name,
            StockTransaction.transaction_type,
            func.sum(StockTransaction.quantity),
        )
        .join(Product, Product.id == StockTransaction.product_id)
        .where(StockTransaction.created_at >= period_start)
        .group_by(Product.id, Product.sku, Product.name, StockTransaction.transaction_type)
    ).all()
    for product_id, sku, name, txn_type, quantity in top_rows:
        entry = moving.setdefault(
            product_id, {"sku": sku, "name": name, "stock_in": 0, "stock_out": 0}
        )
        if txn_type == "IN":
            entry["stock_in"] = int(quantity or 0)
        else:
            entry["stock_out"] = int(quantity or 0)

    top_moving = [
        TopMovingProduct(
            product_id=product_id,
            sku=entry["sku"],
            name=entry["name"],
            stock_in=entry["stock_in"],
            stock_out=entry["stock_out"],
            total_moved=entry["stock_in"] + entry["stock_out"],
        )
        for product_id, entry in moving.items()
    ]
    top_moving.sort(key=lambda item: (-item.total_moved, item.sku))

    return ReportOverview(
        days=days,
        generated_at=now,
        total_units=units,
        inventory_value_cost=round(cost_value, 2),
        inventory_value_retail=round(retail_value, 2),
        low_stock_count=_count(
            db,
            Product,
            Product.is_active.is_(True),
            Product.quantity_on_hand <= Product.reorder_level,
        ),
        out_of_stock_count=_count(
            db, Product, Product.is_active.is_(True), Product.quantity_on_hand == 0
        ),
        period_stock_in=period_in,
        period_stock_out=period_out,
        category_breakdown=category_breakdown,
        movement_series=movement_series,
        top_moving_products=top_moving[:5],
        low_stock_items=_low_stock_items(db, 10),
    )
