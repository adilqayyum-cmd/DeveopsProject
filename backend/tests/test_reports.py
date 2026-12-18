from __future__ import annotations

from datetime import datetime, timezone


def test_dashboard_and_reports_overview(client, auth_headers, seed_refs, product_factory):
    category_two = client.post(
        "/api/v1/categories", json={"name": "Furniture"}, headers=auth_headers
    ).json()

    scanner = product_factory(
        sku="ELC-001", name="Scanner", unit_price="100.00", cost_price="60.00", reorder_level=10
    )
    rack = product_factory(
        sku="FUR-001",
        name="Steel Rack",
        category_id=category_two["id"],
        unit_price="200.00",
        cost_price="120.00",
        reorder_level=5,
    )

    client.post(
        "/api/v1/stock/in",
        json={"product_id": scanner["id"], "quantity": 20, "unit_cost": "60.00"},
        headers=auth_headers,
    )
    client.post(
        "/api/v1/stock/out",
        json={"product_id": scanner["id"], "quantity": 5},
        headers=auth_headers,
    )
    client.post(
        "/api/v1/stock/in",
        json={"product_id": rack["id"], "quantity": 4, "unit_cost": "120.00"},
        headers=auth_headers,
    )

    dashboard = client.get("/api/v1/dashboard/summary", headers=auth_headers)
    assert dashboard.status_code == 200, dashboard.text
    summary = dashboard.json()
    assert summary["total_products"] == 2
    assert summary["active_products"] == 2
    assert summary["total_categories"] == 2
    assert summary["total_suppliers"] == 1
    assert summary["total_units"] == 19  # 15 scanner + 4 rack
    assert summary["inventory_value_cost"] == 1380.0  # 15*60 + 4*120
    assert summary["inventory_value_retail"] == 2300.0  # 15*100 + 4*200
    assert summary["low_stock_count"] == 1  # rack 4 <= 5
    assert summary["out_of_stock_count"] == 0
    assert summary["today_stock_in"] == 24
    assert summary["today_stock_out"] == 5
    assert summary["low_stock_items"][0]["sku"] == "FUR-001"
    assert len(summary["recent_transactions"]) == 3

    report = client.get("/api/v1/reports/overview?days=7", headers=auth_headers)
    assert report.status_code == 200, report.text
    body = report.json()
    assert body["days"] == 7
    assert body["total_units"] == 19
    assert body["inventory_value_cost"] == 1380.0
    assert body["inventory_value_retail"] == 2300.0
    assert body["low_stock_count"] == 1
    assert body["period_stock_in"] == 24
    assert body["period_stock_out"] == 5
    assert len(body["movement_series"]) == 7
    today_key = datetime.now(timezone.utc).date().isoformat()
    assert body["movement_series"][-1] == {"date": today_key, "stock_in": 24, "stock_out": 5}
    assert sum(point["stock_in"] for point in body["movement_series"]) == 24
    assert sum(point["stock_out"] for point in body["movement_series"]) == 5

    breakdown = {row["category_name"]: row for row in body["category_breakdown"]}
    assert breakdown["Electronics"]["units"] == 15
    assert breakdown["Electronics"]["stock_value_cost"] == 900.0
    assert breakdown["Furniture"]["units"] == 4
    assert breakdown["Furniture"]["stock_value_cost"] == 480.0

    top = body["top_moving_products"]
    assert top[0]["sku"] == "ELC-001"
    assert top[0]["stock_in"] == 20
    assert top[0]["stock_out"] == 5
    assert top[0]["total_moved"] == 25
    assert top[1]["sku"] == "FUR-001"
    assert body["low_stock_items"][0]["sku"] == "FUR-001"


def test_report_days_validation(client, auth_headers):
    assert client.get("/api/v1/reports/overview?days=0", headers=auth_headers).status_code == 422
    assert client.get("/api/v1/reports/overview?days=366", headers=auth_headers).status_code == 422


def test_empty_database_dashboard_and_report(client, auth_headers):
    summary = client.get("/api/v1/dashboard/summary", headers=auth_headers).json()
    assert summary["total_products"] == 0
    assert summary["inventory_value_cost"] == 0.0
    assert summary["low_stock_items"] == []

    report = client.get("/api/v1/reports/overview?days=3", headers=auth_headers).json()
    assert len(report["movement_series"]) == 3
    assert report["category_breakdown"] == []
    assert report["top_moving_products"] == []
