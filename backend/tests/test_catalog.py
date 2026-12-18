from __future__ import annotations


def test_category_crud_and_duplicate_rules(client, auth_headers):
    created = client.post(
        "/api/v1/categories",
        json={"name": "Networking", "description": "Switches and routers"},
        headers=auth_headers,
    )
    assert created.status_code == 201, created.text
    category = created.json()
    assert category["name"] == "Networking"
    assert category["product_count"] == 0

    duplicate = client.post("/api/v1/categories", json={"name": "networking"}, headers=auth_headers)
    assert duplicate.status_code == 409

    updated = client.put(
        f"/api/v1/categories/{category['id']}",
        json={"description": "Updated description"},
        headers=auth_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["description"] == "Updated description"
    assert updated.json()["name"] == "Networking"

    listing = client.get("/api/v1/categories", headers=auth_headers)
    assert listing.status_code == 200
    assert [item["name"] for item in listing.json()] == ["Networking"]

    deleted = client.delete(f"/api/v1/categories/{category['id']}", headers=auth_headers)
    assert deleted.status_code == 204
    assert client.get("/api/v1/categories", headers=auth_headers).json() == []


def test_category_in_use_cannot_be_deleted(client, auth_headers, seed_refs, product_factory):
    product_factory()
    response = client.delete(
        f"/api/v1/categories/{seed_refs['category_id']}", headers=auth_headers
    )
    assert response.status_code == 409
    assert "still use it" in response.json()["detail"]

    categories = client.get("/api/v1/categories", headers=auth_headers).json()
    assert categories[0]["product_count"] == 1


def test_category_not_found(client, auth_headers):
    assert client.put("/api/v1/categories/999", json={"name": "X"}, headers=auth_headers).status_code == 404
    assert client.delete("/api/v1/categories/999", headers=auth_headers).status_code == 404


def test_supplier_crud_and_validation(client, auth_headers):
    created = client.post(
        "/api/v1/suppliers",
        json={
            "name": "Nordic Furniture Co",
            "contact_person": "Elena Larsen",
            "email": "hello@nordic.example",
            "phone": "+1-555-0103",
            "address": "45 Harbour Road",
        },
        headers=auth_headers,
    )
    assert created.status_code == 201, created.text
    supplier = created.json()
    assert supplier["email"] == "hello@nordic.example"
    assert supplier["product_count"] == 0

    duplicate = client.post(
        "/api/v1/suppliers", json={"name": "nordic furniture co"}, headers=auth_headers
    )
    assert duplicate.status_code == 409

    bad_email = client.post(
        "/api/v1/suppliers", json={"name": "Bad Email", "email": "not-an-email"}, headers=auth_headers
    )
    assert bad_email.status_code == 422

    updated = client.put(
        f"/api/v1/suppliers/{supplier['id']}",
        json={"phone": "+1-555-9999", "is_active": False},
        headers=auth_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["phone"] == "+1-555-9999"
    assert updated.json()["is_active"] is False

    deleted = client.delete(f"/api/v1/suppliers/{supplier['id']}", headers=auth_headers)
    assert deleted.status_code == 204


def test_supplier_in_use_cannot_be_deleted(client, auth_headers, seed_refs, product_factory):
    product_factory()
    response = client.delete(f"/api/v1/suppliers/{seed_refs['supplier_id']}", headers=auth_headers)
    assert response.status_code == 409
