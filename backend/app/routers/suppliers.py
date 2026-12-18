from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import get_current_user
from app.models import Supplier
from app.schemas import SupplierCreate, SupplierRead, SupplierUpdate

router = APIRouter(prefix="/suppliers", tags=["Suppliers"], dependencies=[Depends(get_current_user)])


def _get_supplier(db: Session, supplier_id: int) -> Supplier:
    supplier = db.scalar(
        select(Supplier).options(selectinload(Supplier.products)).where(Supplier.id == supplier_id)
    )
    if supplier is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier not found.")
    return supplier


@router.get("", response_model=list[SupplierRead])
def list_suppliers(db: Session = Depends(get_db)) -> list[Supplier]:
    return list(
        db.scalars(
            select(Supplier).options(selectinload(Supplier.products)).order_by(func.lower(Supplier.name))
        ).all()
    )


@router.post("", response_model=SupplierRead, status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierCreate, db: Session = Depends(get_db)) -> Supplier:
    duplicate = db.scalar(select(Supplier).where(func.lower(Supplier.name) == payload.name.lower()))
    if duplicate is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A supplier named '{payload.name}' already exists.",
        )
    supplier = Supplier(
        name=payload.name,
        contact_person=payload.contact_person,
        email=str(payload.email) if payload.email else None,
        phone=payload.phone,
        address=payload.address,
        is_active=payload.is_active,
    )
    db.add(supplier)
    db.commit()
    db.refresh(supplier)
    return supplier


@router.put("/{supplier_id}", response_model=SupplierRead)
def update_supplier(supplier_id: int, payload: SupplierUpdate, db: Session = Depends(get_db)) -> Supplier:
    supplier = _get_supplier(db, supplier_id)
    updates = payload.model_dump(exclude_unset=True)

    if "name" in updates:
        duplicate = db.scalar(
            select(Supplier).where(
                func.lower(Supplier.name) == updates["name"].lower(), Supplier.id != supplier_id
            )
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A supplier named '{updates['name']}' already exists.",
            )

    if "email" in updates and updates["email"] is not None:
        updates["email"] = str(updates["email"])

    for field, value in updates.items():
        setattr(supplier, field, value)
    db.commit()
    db.refresh(supplier)
    return supplier


@router.delete("/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_supplier(supplier_id: int, db: Session = Depends(get_db)) -> Response:
    supplier = _get_supplier(db, supplier_id)
    if supplier.products:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Cannot delete supplier '{supplier.name}' because {len(supplier.products)} "
                "product(s) still reference it."
            ),
        )
    db.delete(supplier)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
