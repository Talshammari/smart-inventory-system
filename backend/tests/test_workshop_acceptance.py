"""Workshop acceptance tests using the real Flask API and temporary SQLite."""

import sqlite3
import sys
from pathlib import Path

import pytest
from werkzeug.security import check_password_hash, generate_password_hash

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import auth
from app import create_app

PASSWORD = "workshop-test-password"
WRITE = {"X-Smartstock-Request": "1"}


@pytest.fixture(scope="module")
def password_hash():
    return generate_password_hash(PASSWORD)


@pytest.fixture
def workshop(tmp_path, password_hash):
    path = tmp_path / "workshop.sqlite3"
    app = create_app(path)
    app.config["TESTING"] = True
    with sqlite3.connect(path) as db:
        db.executemany(
            "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
            [("manager-test", password_hash, "manager"), ("associate-test", password_hash, "associate")],
        )
    return app, path


def login(client, name="manager-test", password=PASSWORD):
    return client.post("/api/auth/login", json={"username": name, "password": password}, headers=WRITE)


@pytest.fixture
def manager(workshop):
    client = workshop[0].test_client()
    assert login(client).status_code == 200
    return client


def item(**changes):
    return {"sku": "SKU-001", "name": "Coffee", "category": "Coffee", "price_cents": 1000,
            "quantity": 10, "low_stock_threshold": 2, **changes}


def add(client, **changes):
    response = client.post("/api/products", json=item(**changes), headers=WRITE)
    assert response.status_code == 201
    return response.json


def sell(client, product, quantity=1, request_id="workshop-sale"):
    response = client.post("/api/sales", headers=WRITE,
                           json={"product_id": product["id"], "quantity": quantity, "request_id": request_id})
    assert response.status_code == 201
    return response.json


def test_ac_l1_login_and_password_hash(workshop):
    app, path = workshop
    client = app.test_client()
    assert login(client, password="incorrect").status_code == 401
    app.config["SESSION_COOKIE_SECURE"] = True
    response = login(client)
    assert response.status_code == 200
    assert response.json["user"]["role"] == "manager"
    cookie = response.headers["Set-Cookie"]
    assert all(flag in cookie for flag in ("HttpOnly", "SameSite=Strict", "Secure", "Max-Age=28800"))
    with sqlite3.connect(path) as db:
        stored = db.execute("SELECT password_hash FROM users WHERE username = 'manager-test'").fetchone()[0]
        digest = db.execute("SELECT token_hash FROM sessions").fetchone()[0]
    assert stored.startswith("scrypt:") and check_password_hash(stored, PASSWORD)
    assert digest == auth.session_digest(client.get_cookie(auth.SESSION_COOKIE).value)


def test_ac_l2_logout_invalidates_session(workshop, manager):
    token = manager.get_cookie(auth.SESSION_COOKIE).value
    assert manager.get("/api/auth/session").status_code == 200
    assert manager.post("/api/auth/logout", headers=WRITE).status_code == 204
    assert manager.get("/api/products").status_code == 401
    replay = workshop[0].test_client()
    replay.set_cookie(auth.SESSION_COOKIE, token)
    assert replay.get("/api/products").status_code == 401


def test_ac_l3_tc10_anonymous_and_role_access(workshop, manager):
    product = add(manager)
    url = f"/api/products/{product['id']}"
    anonymous = workshop[0].test_client()
    associate = workshop[0].test_client()
    for method, target in [("GET", "/api/products"), ("GET", url), ("GET", "/api/sales"),
                           ("POST", "/api/products"), ("POST", "/api/sales"), ("PUT", url), ("DELETE", url),
                           ("PATCH", "/api/sales/1"), ("POST", "/api/sales/1/cancel")]:
        assert anonymous.open(target, method=method, headers=WRITE).status_code == 401
    assert login(associate, "associate-test").status_code == 200
    assert associate.get(url).status_code == 200
    for method, target in [("POST", "/api/products"), ("PUT", url), ("DELETE", url),
                           ("PATCH", "/api/sales/1"), ("POST", "/api/sales/1/cancel")]:
        assert associate.open(target, method=method, headers=WRITE).status_code == 403
    assert sell(associate, product)["product"]["quantity"] == 9
    latest = manager.get(url).json
    assert manager.put(url, json=latest | {"name": "Manager edit"}, headers=WRITE).status_code == 200


def test_ac_l4_lock_after_five_consecutive_failures(workshop, monkeypatch):
    client = workshop[0].test_client()
    clock = [2_000_000_000]
    monkeypatch.setattr(auth.time, "time", lambda: clock[0])
    for _ in range(4):
        assert login(client, password="incorrect").status_code == 401
    assert login(client).status_code == 200
    for _ in range(4):
        assert login(client, password="incorrect").status_code == 401
    locked = login(client, password="incorrect")
    assert locked.status_code == 429
    assert locked.headers["Retry-After"] == "900"
    clock[0] += 899
    assert login(client).status_code == 429
    assert login(client, "associate-test").status_code == 200
    clock[0] += 1
    assert login(client).status_code == 200


def test_ac_l5_session_expiry_and_write_protection(workshop, manager):
    assert manager.post("/api/products", json=item()).status_code == 403
    assert manager.post("/api/auth/logout").status_code == 403
    assert manager.post("/api/products", json=item(), headers=WRITE | {"Origin": "https://other.test"}).status_code == 403
    with sqlite3.connect(workshop[1]) as db:
        db.execute("UPDATE sessions SET expires_at = 0")
    assert manager.get("/api/auth/session").status_code == 401
    assert manager.get("/api/sales").headers["Cache-Control"] == "no-store"


def test_ac_p1_product_edit_validation(manager):
    saved = add(manager)
    url = f"/api/products/{saved['id']}"
    for invalid in ({"name": " "}, {"price_cents": -1}, {"quantity": True}, {"sku": "a" * 65}, {"version": None}):
        assert manager.put(url, json=saved | invalid, headers=WRITE).status_code == 400
    add(manager, sku="SKU-002")
    assert manager.put(url, json=saved | {"sku": "sku-002"}, headers=WRITE).status_code == 409
    assert manager.get(url).json == saved


def test_ac_p2_price_change_preserves_sale_snapshot(manager):
    product = add(manager)
    old_sale = sell(manager, product, quantity=3)
    url = f"/api/products/{product['id']}"
    edit = manager.put(url, json=old_sale["product"] | {"price_cents": 1250}, headers=WRITE)
    assert edit.status_code == 200
    new_sale = sell(manager, edit.json, quantity=2, request_id="after-price-change")
    history = {sale["id"]: sale for sale in manager.get("/api/sales").json}
    assert history[old_sale["sale"]["id"]]["total_cents"] == 3000
    assert history[old_sale["sale"]["id"]]["unit_price_cents"] == 1000
    assert history[new_sale["sale"]["id"]]["total_cents"] == 2500


def test_ac_p3_archive_products_with_sales(workshop, manager):
    product = add(manager)
    transaction = sell(manager, product)
    url = f"/api/products/{product['id']}"
    assert manager.delete(url, json={"version": transaction["product"]["version"]}, headers=WRITE).json == {"archived": True}
    assert manager.get("/api/products").json == []
    assert manager.get(url).status_code == 404
    assert manager.post("/api/sales", headers=WRITE, json={
        "product_id": product["id"], "quantity": 1, "request_id": "archived",
    }).status_code == 404
    assert manager.get("/api/sales").json == [transaction["sale"]]
    cancel = manager.post(f"/api/sales/{transaction['sale']['id']}/cancel", headers=WRITE)
    assert cancel.status_code == 200
    assert cancel.json["product"]["quantity"] == 10
    with sqlite3.connect(workshop[1]) as db:
        assert db.execute("SELECT archived_at FROM products").fetchone()[0]


def test_ac_p4_delete_validation_and_unsold_product(manager):
    product = add(manager)
    url = f"/api/products/{product['id']}"
    assert manager.delete(url, json={}, headers=WRITE).status_code == 400
    assert manager.delete(url, json={"version": product["version"] + 1}, headers=WRITE).status_code == 409
    assert manager.delete(url, json={"version": product["version"]}, headers=WRITE).status_code == 204
    assert manager.delete(url, json={"version": product["version"]}, headers=WRITE).status_code == 404


def test_ac_p5_sale_rejects_stale_edit_and_removal(manager):
    product = add(manager)
    url = f"/api/products/{product['id']}"
    sell(manager, product, quantity=3)
    assert manager.put(url, json=product | {"name": "Stale edit"}, headers=WRITE).status_code == 409
    assert manager.delete(url, json={"version": product["version"]}, headers=WRITE).status_code == 409
    latest = manager.get(url).json
    assert latest["quantity"] == 7
    edit = manager.put(url, json=latest | {"name": "Reviewed edit"}, headers=WRITE)
    assert edit.status_code == 200
    assert edit.json["quantity"] == 7
