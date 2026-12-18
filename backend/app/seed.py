"""Idempotent admin and demo-data seeding."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models import Category, Product, StockTransaction, Supplier, User


def seed_admin(db: Session) -> User:
    existing = db.scalar(select(User).where(User.username == settings.admin_username))
    if existing is not None:
        return existing
    admin = User(
        username=settings.admin_username,
        email=settings.admin_email,
        full_name="Warehouse Administrator",
        hashed_password=hash_password(settings.admin_password),
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


def seed_demo_data(db: Session) -> None:
    if (db.scalar(select(func.count(Category.id))) or 0) > 0:
        return
    if (db.scalar(select(func.count(Product.id))) or 0) > 0:
        return

    admin = seed_admin(db)

    categories = {
        name: Category(name=name, description=description)
        for name, description in [
            ("Electronics", "Barcode scanners, printers, tablets and electronic accessories."),
            ("Office Supplies", "Everyday consumables and stationery for warehouse offices."),
            ("Furniture", "Shelving, workbenches, chairs and storage furniture."),
            ("Networking", "Routers, switches, access points and cabling."),
        ]
    }
    db.add_all(categories.values())

    suppliers = {
        name: Supplier(
            name=name,
            contact_person=contact,
            email=email,
            phone=phone,
            address=address,
        )
        for name, contact, email, phone, address in [
            (
                "Acme Components",
                "Sarah Mitchell",
                "sales@acmecomponents.example",
                "+1-555-0101",
                "1200 Industrial Parkway, Austin, TX",
            ),
            (
                "Global Office Traders",
                "Daniel Okafor",
                "orders@globaloffice.example",
                "+1-555-0102",
                "88 Commerce Street, Chicago, IL",
            ),
            (
                "Nordic Furniture Co",
                "Elena Larsen",
                "hello@nordicfurniture.example",
                "+1-555-0103",
                "45 Harbour Road, Seattle, WA",
            ),
        ]
    }
    db.add_all(suppliers.values())
    db.flush()

    # (sku, name, category, supplier, unit, unit_price, cost_price, reorder_level,
    #  final_quantity, location, description, out_quantity, in_days_ago, out_days_ago)
    product_specs = [
        ("ELC-1001", "Handheld Barcode Scanner", "Electronics", "Acme Components", "pcs", "149.00", "92.50", 15, 48, "A-01-01", "2D wireless scanner with charging cradle.", 22, 18, 4),
        ("ELC-1002", "Thermal Label Printer", "Electronics", "Acme Components", "pcs", "289.00", "181.00", 8, 7, "A-01-02", "Direct thermal 4x6 shipping label printer.", 9, 15, 6),
        ("ELC-1003", "Rugged Warehouse Tablet", "Electronics", "Acme Components", "pcs", "799.00", "545.00", 5, 12, "A-01-03", "IP67 tablet for receiving and cycle counts.", 6, 21, 8),
        ("ELC-1004", "USB Barcode Scanner", "Electronics", "Acme Components", "pcs", "69.00", "41.00", 10, 0, "A-01-04", "Wired laser scanner for packing stations.", 14, 16, 2),
        ("OFF-2001", "A4 Copy Paper (Box of 5 Reams)", "Office Supplies", "Global Office Traders", "box", "32.50", "21.75", 20, 64, "B-02-01", "80 gsm multipurpose copy paper.", 30, 20, 5),
        ("OFF-2002", "Heavy-Duty Packing Tape", "Office Supplies", "Global Office Traders", "roll", "4.25", "2.10", 50, 34, "B-02-02", "48 mm x 66 m acrylic packing tape.", 40, 14, 3),
        ("OFF-2003", "Shipping Label Roll (500)", "Office Supplies", "Global Office Traders", "roll", "18.90", "11.20", 25, 80, "B-02-03", "4x6 direct thermal labels, 500 per roll.", 30, 19, 7),
        ("OFF-2004", "Clipboard with Storage", "Office Supplies", "Global Office Traders", "pcs", "11.50", "6.40", 12, 9, "B-02-04", "Aluminium storage clipboard for pick lists.", 8, 11, 2),
        ("FUR-3001", "Steel Storage Rack (5 Tier)", "Furniture", "Nordic Furniture Co", "pcs", "189.00", "121.00", 6, 18, "C-01-01", "Heavy-duty powder-coated shelving unit.", 10, 22, 9),
        ("FUR-3002", "Packing Workbench 180 cm", "Furniture", "Nordic Furniture Co", "pcs", "349.00", "228.00", 4, 5, "C-01-02", "Steel workbench with lower shelf.", 3, 17, 10),
        ("FUR-3003", "Ergonomic Warehouse Chair", "Furniture", "Nordic Furniture Co", "pcs", "129.00", "78.00", 8, 14, "C-01-03", "Adjustable stool with foot ring.", 6, 13, 5),
        ("NET-4001", "24-Port Gigabit Switch", "Networking", "Acme Components", "pcs", "219.00", "142.00", 4, 6, "A-02-01", "Rack-mount managed switch for warehouse LAN.", 3, 12, 4),
        ("NET-4002", "CAT6 Patch Cable 2 m (Pack of 10)", "Networking", "Acme Components", "pack", "27.50", "15.80", 15, 28, "A-02-02", "Snagless copper patch cables.", 16, 9, 2),
        ("NET-4003", "Industrial Wi-Fi Access Point", "Networking", "Acme Components", "pcs", "179.00", "118.00", 5, 3, "A-02-03", "Ceiling-mount access point for scanner coverage.", 4, 16, 3),
    ]

    now = datetime.now(timezone.utc)
    products: list[tuple[Product, int, int, int, int]] = []
    for (
        sku,
        name,
        category_name,
        supplier_name,
        unit,
        unit_price,
        cost_price,
        reorder_level,
        final_quantity,
        location,
        description,
        out_quantity,
        in_days_ago,
        out_days_ago,
    ) in product_specs:
        product = Product(
            sku=sku,
            name=name,
            description=description,
            category_id=categories[category_name].id,
            supplier_id=suppliers[supplier_name].id,
            unit=unit,
            unit_price=Decimal(unit_price),
            cost_price=Decimal(cost_price),
            quantity_on_hand=final_quantity,
            reorder_level=reorder_level,
            warehouse_location=location,
            is_active=True,
        )
        db.add(product)
        db.flush()
        products.append((product, final_quantity, out_quantity, in_days_ago, out_days_ago))

    for product, final_quantity, out_quantity, in_days_ago, out_days_ago in products:
        received_quantity = final_quantity + out_quantity
        in_time = now - timedelta(days=in_days_ago, hours=2)
        db.add(
            StockTransaction(
                product_id=product.id,
                transaction_type="IN",
                quantity=received_quantity,
                unit_cost=product.cost_price,
                previous_quantity=0,
                new_quantity=received_quantity,
                reference_number=f"PO-{product.sku}-001",
                note="Opening stock received from supplier.",
                created_by=admin.id,
                created_at=in_time,
            )
        )
        if out_quantity > 0:
            out_time = now - timedelta(days=out_days_ago, hours=1)
            db.add(
                StockTransaction(
                    product_id=product.id,
                    transaction_type="OUT",
                    quantity=out_quantity,
                    unit_cost=product.cost_price,
                    previous_quantity=received_quantity,
                    new_quantity=final_quantity,
                    reference_number=f"SO-{product.sku}-001",
                    note="Stock issued to fulfilment team.",
                    created_by=admin.id,
                    created_at=out_time,
                )
            )

    db.commit()
