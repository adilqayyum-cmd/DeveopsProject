from __future__ import annotations


def _stock_in(client, headers, product_id, quantity, unit_cost=None, **extra):
    payload = {"product_id": product_id, "quantity": quantity, **extra}
    if unit_cost is not None:
        payload["unit_cost"] = str(unit_cost)
    return client.post("/api/v1/stock/in", json=payload, headers=headers)


def _stock_out(client, headers, product_id, quantity, **extra):
    payload = {"product_id": product_id, "quantity": quantity, **extra}
    return client.post("/api/v1/stock/out", json=payload, headers=headers)


def test_stock_in_updates_quantity_and_weighted_cost(client, auth_headers, product_factory):
    product = product_factory(cost_price="50.00")
    product_id = product["id"]

    first = _stock_in(client, auth_headers, product_id, 20, unit_cost="50.00", reference_number="PO-1")
    assert first.status_code == 201, first.text
    txn = first.json()
    assert txn["transaction_type"] == "IN"
    assert txn["previous_quantity"] == 0
    assert txn["new_quantity"] == 20
    assert txn["unit_cost"] == 50.0
    assert txn["product_sku"] == "SKU-001"
    assert txn["created_by_username"] == "admin"

    # Weighted average: (20*50 + 10*80) / 30 = 60.00
    second = _stock_in(client, auth_headers, product_id, 10, unit_cost="80.00")
    assert second.status_code == 201, second.text
    assert second.json()["previous_quantity"] == 20
    assert second.json()["new_quantity"] == 30

    detail = client.get(f"/api/v1/products/{product_id}", headers=auth_headers).json()
    assert detail["quantity_on_hand"] == 30
    assert detail["cost_price"] == 60.0
    assert detail["stock_value"] == 1800.0
    assert detail["is_low_stock"] is False

    # Stock-in without unit_cost leaves cost unchanged
    third = _stock_in(client, auth_headers, product_id, 5)
    assert third.status_code == 201
    assert third.json()["unit_cost"] is None
    detail = client.get(f"/api/v1/products/{product_id}", headers=auth_headers).json()
    assert detail["quantity_on_hand"] == 35
    assert detail["cost_price"] == 60.0


def test_stock_out_updates_quantity_and_records_snapshot_cost(client, auth_headers, product_factory):
    product = product_factory(cost_price="60.00")
    product_id = product["id"]
    assert _stock_in(client, auth_headers, product_id, 30, unit_cost="60.00").status_code == 201

    response = _stock_out(client, auth_headers, product_id, 12, reference_number="SO-77", note="Order 77")
    assert response.status_code == 201, response.text
    txn = response.json()
    assert txn["transaction_type"] == "OUT"
    assert txn["quantity"] == 12
    assert txn["previous_quantity"] == 30
    assert txn["new_quantity"] == 18
    assert txn["unit_cost"] == 60.0
    assert txn["reference_number"] == "SO-77"

    detail = client.get(f"/api/v1/products/{product_id}", headers=auth_headers).json()
    assert detail["quantity_on_hand"] == 18


def test_stock_out_never_goes_below_zero(client, auth_headers, product_factory):
    product = product_factory()
    product_id = product["id"]
    assert _stock_in(client, auth_headers, product_id, 10, unit_cost="60.00").status_code == 201

    response = _stock_out(client, auth_headers, product_id, 11)
    assert response.status_code == 409
    assert "Insufficient stock" in response.json()["detail"]
    assert "available 10" in response.json()["detail"]
    assert "requested 11" in response.json()["detail"]

    detail = client.get(f"/api/v1/products/{product_id}", headers=auth_headers).json()
    assert detail["quantity_on_hand"] == 10

    transactions = client.get("/api/v1/transactions", headers=auth_headers).json()
    assert transactions["total"] == 1  # only the stock-in was recorded

    # Exact remaining quantity is allowed
    exact = _stock_out(client, auth_headers, product_id, 10)
    assert exact.status_code == 201
    assert exact.json()["new_quantity"] == 0
    detail = client.get(f"/api/v1/products/{product_id}", headers=auth_headers).json()
    assert detail["quantity_on_hand"] == 0
    assert detail["is_out_of_stock"] is True


def test_stock_validation_rules(client, auth_headers, product_factory):
    product = product_factory()
    product_id = product["id"]

    assert _stock_in(client, auth_headers, product_id, 0).status_code == 422
    assert _stock_in(client, auth_headers, product_id, -5).status_code == 422
    assert _stock_out(client, auth_headers, product_id, 0).status_code == 422
    assert _stock_out(client, auth_headers, product_id, -1).status_code == 422
    assert _stock_in(client, auth_headers, product_id, 5, unit_cost="-2").status_code == 422
    assert _stock_in(client, auth_headers, 99999, 5).status_code == 404
    assert _stock_out(client, auth_headers, 99999, 1).status_code == 404

    # Inactive products cannot be stocked
    assert client.delete(f"/api/v1/products/{product_id}", headers=auth_headers).status_code == 204
    inactive_in = _stock_in(client, auth_headers, product_id, 5)
    assert inactive_in.status_code == 409
    assert "Inactive" in inactive_in.json()["detail"]
    inactive_out = _stock_out(client, auth_headers, product_id, 1)
    assert inactive_out.status_code == 409


def test_low_stock_filter_notifications_and_dashboard(client, auth_headers, product_factory):
    low = product_factory(sku="LOW-001", name="Low Item", reorder_level=10)
    healthy = product_factory(sku="OK-001", name="Healthy Item", reorder_level=5)

    assert _stock_in(client, auth_headers, low["id"], 10).status_code == 201
    assert _stock_in(client, auth_headers, healthy["id"], 100).status_code == 201

    low_list = client.get("/api/v1/stock/low-stock", headers=auth_headers)
    assert low_list.status_code == 200
    assert [item["sku"] for item in low_list.json()] == ["LOW-001"]

    filtered = client.get("/api/v1/products?low_stock=true", headers=auth_headers).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["sku"] == "LOW-001"

    summary = client.get("/api/v1/dashboard/summary", headers=auth_headers).json()
    assert summary["low_stock_count"] == 1
    assert summary["out_of_stock_count"] == 0
    assert summary["low_stock_items"][0]["sku"] == "LOW-001"
    assert summary["today_stock_in"] == 110
    assert summary["today_stock_out"] == 0

    # Receiving more stock clears the low-stock alert; issuing a small amount keeps it cleared
    assert _stock_in(client, auth_headers, low["id"], 5).status_code == 201
    summary = client.get("/api/v1/dashboard/summary", headers=auth_headers).json()
    assert summary["low_stock_count"] == 0
    assert summary["low_stock_items"] == []

    assert _stock_out(client, auth_headers, low["id"], 1).status_code == 201
    summary = client.get("/api/v1/dashboard/summary", headers=auth_headers).json()
    assert summary["low_stock_count"] == 0
    assert summary["today_stock_in"] == 115
    assert summary["today_stock_out"] == 1


def test_transaction_history_filters_and_search(client, auth_headers, product_factory):
    first = product_factory(sku="TRX-001", name="First Product")
    second = product_factory(sku="TRX-002", name="Second Product")

    _stock_in(client, auth_headers, first["id"], 50, unit_cost="10.00", reference_number="PO-ALPHA", note="Initial receipt")
    _stock_in(client, auth_headers, second["id"], 20, unit_cost="5.00", reference_number="PO-BETA")
    _stock_out(client, auth_headers, first["id"], 5, reference_number="SO-GAMMA", note="Customer order")

    all_txns = client.get("/api/v1/transactions", headers=auth_headers).json()
    assert all_txns["total"] == 3
    # Newest first
    assert all_txns["items"][0]["reference_number"] == "SO-GAMMA"

    only_out = client.get("/api/v1/transactions?transaction_type=OUT", headers=auth_headers).json()
    assert only_out["total"] == 1
    assert only_out["items"][0]["transaction_type"] == "OUT"

    by_product = client.get(
        f"/api/v1/transactions?product_id={second['id']}", headers=auth_headers
    ).json()
    assert by_product["total"] == 1
    assert by_product["items"][0]["product_sku"] == "TRX-002"

    search_note = client.get("/api/v1/transactions?q=customer", headers=auth_headers).json()
    assert search_note["total"] == 1
    assert search_note["items"][0]["reference_number"] == "SO-GAMMA"

    search_sku = client.get("/api/v1/transactions?q=trx-002", headers=auth_headers).json()
    assert search_sku["total"] == 1
    assert search_sku["items"][0]["transaction_type"] == "IN"

    today = __import__("datetime").datetime.now(__import__("datetime").timezone.utc).date().isoformat()
    same_day = client.get(
        f"/api/v1/transactions?date_from={today}&date_to={today}", headers=auth_headers
    ).json()
    assert same_day["total"] == 3

    future = client.get(
        "/api/v1/transactions?date_from=2999-01-01&date_to=2999-01-02", headers=auth_headers
    ).json()
    assert future["total"] == 0

    bad_range = client.get(
        "/api/v1/transactions?date_from=2026-02-01&date_to=2026-01-01", headers=auth_headers
    )
    assert bad_range.status_code == 422

    paginated = client.get("/api/v1/transactions?page=1&page_size=2", headers=auth_headers).json()
    assert paginated["total"] == 3
    assert paginated["pages"] == 2
    assert len(paginated["items"]) == 2
