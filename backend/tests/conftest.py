from __future__ import annotations

import os
from pathlib import Path

import pytest

TEST_DB = Path(__file__).resolve().parent / "test_inventory.db"

# Configure the application before importing app modules (settings are cached at import time).
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["ENVIRONMENT"] = "test"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-that-is-long-enough-for-tests"
os.environ["ADMIN_USERNAME"] = "admin"
os.environ["ADMIN_EMAIL"] = "admin@example.com"
os.environ["ADMIN_PASSWORD"] = "TestAdmin123!"
os.environ["SEED_DEMO_DATA"] = "false"

from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def auth_headers(client):
    response = client.post(
        "/api/v1/auth/login", json={"username": "admin", "password": "TestAdmin123!"}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture()
def seed_refs(client, auth_headers):
    """Create one category and one supplier; return their ids."""
    category = client.post(
        "/api/v1/categories", json={"name": "Electronics", "description": "Devices"}, headers=auth_headers
    )
    supplier = client.post(
        "/api/v1/suppliers",
        json={"name": "Acme Supply", "email": "sales@acme.example", "contact_person": "Sam"},
        headers=auth_headers,
    )
    assert category.status_code == 201, category.text
    assert supplier.status_code == 201, supplier.text
    return {"category_id": category.json()["id"], "supplier_id": supplier.json()["id"]}


@pytest.fixture()
def product_factory(client, auth_headers, seed_refs):
    def _create(**overrides):
        payload = {
            "sku": "SKU-001",
            "name": "Barcode Scanner",
            "category_id": seed_refs["category_id"],
            "supplier_id": seed_refs["supplier_id"],
            "unit": "pcs",
            "unit_price": "100.00",
            "cost_price": "60.00",
            "reorder_level": 10,
            "warehouse_location": "A-01-01",
        }
        payload.update(overrides)
        response = client.post("/api/v1/products", json=payload, headers=auth_headers)
        assert response.status_code == 201, response.text
        return response.json()

    return _create


@pytest.fixture(autouse=True)
def _cleanup_db_file():
    yield
    engine.dispose()
    for suffix in ("", "-wal", "-shm", "-journal"):
        candidate = Path(str(TEST_DB) + suffix)
        if candidate.exists():
            try:
                candidate.unlink()
            except PermissionError:
                pass
