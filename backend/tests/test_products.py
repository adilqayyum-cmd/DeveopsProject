from __future__ import annotations


def test_create_product_normalizes_sku_and_starts_at_zero(client, auth_headers, seed_refs):
    response = client.post(
        "/api/v1/products",
        json={
            "sku": "  elc-1001 ",
            "name": "Handheld Scanner",
            "category_id": seed_refs["category_id"],
            "supplier_id": seed_refs["supplier_id"],
            "unit_price": "149.00",
            "cost_price": "92.50",
            "reorder_level": 15,
            "quantity_on_hand": 500,  # must be ignored: stock only changes through stock movements
        },
        headers=auth_headers,
    )
    assert response.status_code == 201, response.text
    product = response.json()
    assert product["sku"] == "ELC-1001"
    assert product["quantity_on_hand"] == 0
    assert product["category_name"] == "Electronics"
    assert product["supplier_name"] == "Acme Supply"
    assert product["is_low_stock"] is True
    assert product["is_out_of_stock"] is True
    assert product["unit_price"] == 149.0
    assert product["cost_price"] == 92.5


def test_product_validation_and_duplicates(client, auth_headers, seed_refs, product_factory):
    product_factory(sku="DUP-001")

    duplicate = client.post(
        "/api/v1/products",
        json={
            "sku": "dup-001",
            "name": "Duplicate",
            "category_id": seed_refs["category_id"],
            "unit_price": "1.00",
            "cost_price": "0.50",
        },
        headers=auth_headers,
    )
    assert duplicate.status_code == 409

    bad_sku = client.post(
        "/api/v1/products",
        json={
            "sku": "bad sku!",
            "name": "Bad SKU",
            "category_id": seed_refs["category_id"],
        },
        headers=auth_headers,
    )
    assert bad_sku.status_code == 422

    bad_category = client.post(
        "/api/v1/products",
        json={"sku": "NEW-001", "name": "No Category", "category_id": 9999},
        headers=auth_headers,
    )
    assert bad_category.status_code == 422

    bad_price = client.post(
        "/api/v1/products",
        json={
            "sku": "NEW-002",
            "name": "Negative Price",
            "category_id": seed_refs["category_id"],
            "unit_price": "-1.00",
        },
        headers=auth_headers,
    )
    assert bad_price.status_code == 422


def test_product_update_and_soft_delete(client, auth_headers, seed_refs, product_factory):
    product = product_factory(sku="UPD-001")
    product_id = product["id"]

    updated = client.put(
        f"/api/v1/products/{product_id}",
        json={"name": "Updated Scanner", "reorder_level": 5, "supplier_id": None},
        headers=auth_headers,
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["name"] == "Updated Scanner"
    assert body["reorder_level"] == 5
    assert body["supplier_id"] is None
    assert body["supplier_name"] is None
    assert body["sku"] == "UPD-001"

    null_name = client.put(
        f"/api/v1/products/{product_id}", json={"name": None}, headers=auth_headers
    )
    assert null_name.status_code == 422

    deleted = client.delete(f"/api/v1/products/{product_id}", headers=auth_headers)
    assert deleted.status_code == 204

    # Default listing hides soft-deleted products
    active_list = client.get("/api/v1/products", headers=auth_headers).json()
    assert active_list["total"] == 0

    inactive_list = client.get("/api/v1/products?is_active=false", headers=auth_headers).json()
    assert inactive_list["total"] == 1
    assert inactive_list["items"][0]["is_active"] is False

    # Reactivate through update
    reactivated = client.put(
        f"/api/v1/products/{product_id}", json={"is_active": True}, headers=auth_headers
    )
    assert reactivated.status_code == 200
    assert reactivated.json()["is_active"] is True
    assert client.get("/api/v1/products", headers=auth_headers).json()["total"] == 1


def test_product_search_filter_sort_and_pagination(client, auth_headers, seed_refs, product_factory):
    second_category = client.post(
        "/api/v1/categories", json={"name": "Furniture"}, headers=auth_headers
    ).json()

    product_factory(sku="ELC-001", name="Barcode Scanner", category_id=seed_refs["category_id"])
    product_factory(sku="ELC-002", name="Label Printer", category_id=seed_refs["category_id"])
    product_factory(sku="FUR-001", name="Steel Rack", category_id=second_category["id"])

    # Search matches name or SKU, case-insensitive
    result = client.get("/api/v1/products?q=printer", headers=auth_headers).json()
    assert result["total"] == 1
    assert result["items"][0]["sku"] == "ELC-002"

    result = client.get("/api/v1/products?q=fur-", headers=auth_headers).json()
    assert result["total"] == 1
    assert result["items"][0]["name"] == "Steel Rack"

    # Category filter
    result = client.get(
        f"/api/v1/products?category_id={second_category['id']}", headers=auth_headers
    ).json()
    assert result["total"] == 1
    assert result["items"][0]["sku"] == "FUR-001"

    # Supplier filter
    result = client.get(
        f"/api/v1/products?supplier_id={seed_refs['supplier_id']}", headers=auth_headers
    ).json()
    assert result["total"] == 3

    # Sorting descending by name
    result = client.get("/api/v1/products?sort_by=name&sort_order=desc", headers=auth_headers).json()
    names = [item["name"] for item in result["items"]]
    assert names == sorted(names, reverse=True)

    # Pagination
    page1 = client.get("/api/v1/products?page=1&page_size=2&sort_by=sku", headers=auth_headers).json()
    page2 = client.get("/api/v1/products?page=2&page_size=2&sort_by=sku", headers=auth_headers).json()
    assert page1["total"] == 3
    assert page1["pages"] == 2
    assert len(page1["items"]) == 2
    assert len(page2["items"]) == 1
    assert page1["items"][0]["sku"] == "ELC-001"
    assert page2["items"][0]["sku"] == "FUR-001"

    # Options endpoint returns only active products
    options = client.get("/api/v1/products/options", headers=auth_headers).json()
    assert len(options) == 3
    assert set(options[0].keys()) >= {"id", "sku", "name", "quantity_on_hand", "reorder_level"}
