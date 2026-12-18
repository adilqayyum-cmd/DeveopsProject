from __future__ import annotations


def test_health_endpoints(client):
    for path in ("/health", "/api/v1/health"):
        response = client.get(path)
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["status"] == "ok"
        assert body["database"] == "ok"


def test_login_and_me(client):
    response = client.post(
        "/api/v1/auth/login", json={"username": "admin", "password": "TestAdmin123!"}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]
    assert body["user"]["username"] == "admin"
    assert body["user"]["role"] == "admin"

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "admin@example.com"
    assert "hashed_password" not in me.json()


def test_login_rejects_bad_credentials(client):
    response = client.post("/api/v1/auth/login", json={"username": "admin", "password": "wrong"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password."

    response = client.post("/api/v1/auth/login", json={"username": "nobody", "password": "wrong"})
    assert response.status_code == 401


def test_protected_routes_require_token(client):
    for path in ("/api/v1/products", "/api/v1/categories", "/api/v1/dashboard/summary"):
        response = client.get(path)
        assert response.status_code == 401

    response = client.get("/api/v1/products", headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401
