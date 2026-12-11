import secrets

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app


@pytest.fixture
def client(tmp_path):
    app = create_app(f"sqlite:///{tmp_path}/test.db", secrets.token_hex(32))
    with TestClient(app) as test_client:
        yield test_client


def account(email="listener@example.org"):
    return {"email": email, "password": secrets.token_urlsafe(18)}


def test_register(client):
    response = client.post("/api/auth/register", json=account())
    assert response.status_code == 201
    assert response.json()["role"] == "user"
    assert "password" not in response.json()


def login(client, credentials):
    result = client.post("/api/auth/login", json=credentials)
    assert result.status_code == 200
    return {"Authorization": "Bearer " + result.json()["access_token"]}


def test_authentication(client):
    from argon2 import PasswordHasher
    from backend.db import User

    body = account()
    assert client.post("/api/auth/register", json=dict(body, role="admin")).status_code == 422
    assert client.post("/api/auth/register", json=body).status_code == 201
    assert client.post("/api/auth/register", json=body).status_code == 409
    with client.app.state.sessions() as db:
        assert PasswordHasher().verify(db.query(User).one().password_hash, body["password"])
    headers = login(client, body)
    assert client.get("/api/events", headers=headers).status_code == 200
    assert client.get("/api/events").status_code == 401
    assert client.get("/api/events", headers={"Authorization": "Bearer invalid"}).status_code == 401
    assert client.post("/api/auth/login", json=account()).status_code == 401


@pytest.fixture
def roles(client):
    from backend.db import User

    def make(email, admin=False):
        body = account(email)
        client.post("/api/auth/register", json=body).raise_for_status()
        if admin:
            with client.app.state.sessions.begin() as db:
                db.query(User).filter_by(email=email).one().role = "admin"
        return login(client, body)

    return make("director@example.org", True), make("guest@example.org")


def event(**changes):
    from datetime import datetime, timedelta, timezone
    return dict({"code": "JAZZ-01", "name": "Midnight Quartet", "venue": "Blue Hall",
                 "category": "Music", "starts_at": (datetime.now(timezone.utc) + timedelta(days=5)).isoformat(),
                 "price": "12.30", "seats_available": 3}, **changes)


def test_event_management(client, roles):
    admin, guest = roles
    path = "/api/events"
    first = event()
    for method, url, body in [("post", path, first), ("put", path + "/1", first),
                              ("delete", path + "/1", None), ("post", path + "/1/add-seats", {"seats": 1})]:
        assert client.request(method, url, headers=guest, json=body).status_code == 403
    create = lambda body: client.post(path, json=body, headers=admin)
    assert create(first).status_code == 201
    assert create(first).status_code == 409
    assert create(event(code="ALT")).status_code == 201
    assert client.put(path + "/2", json=first, headers=admin).status_code == 409
    first["name"] = "Updated"
    assert client.put(path + "/1", json=first, headers=admin).json()["name"] == "Updated"
    assert client.post(path + "/1/add-seats", json={"seats": 2}, headers=admin).json()["seats_available"] == 5
    assert client.delete(path + "/2", headers=admin).status_code == 204


def test_search(client, roles):
    admin, guest = roles
    rows = [event(starts_at="2098-04-01T12:00:00Z"),
            event(code="ALT", name="Spring Relay", venue="Track", category="Sport",
                  starts_at="2098-05-01T12:00:00Z", price="24.60"),
            event(code="OLD", starts_at="2000-01-01T12:00:00Z")]
    for row in rows:
        client.post("/api/events", headers=admin, json=row).raise_for_status()
    path = "/api/events"
    assert len(client.get(path, headers=guest).json()) == 2
    filters = {"name": "night", "venue": "blue", "category": "music",
               "date_to": "2098-04-01T12:00:00Z", "max_price": "12.30"}
    for params in [{k: v} for k, v in filters.items()] + [filters]:
        assert [e["code"] for e in client.get(path + "/search", params=params, headers=guest).json()] == ["JAZZ-01"]
    for params in [{"min_price": "24.60"}, {"date_from": "2098-05-01T12:00:00Z"}]:
        assert [e["code"] for e in client.get(path + "/search", params=params, headers=guest).json()] == ["ALT"]


def simultaneous(action):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    gate = Barrier(2)
    def request(_):
        gate.wait(timeout=5)
        return action().status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        return sorted(pool.map(request, range(2)))


def test_booking_rules(client, roles):
    admin, guest = roles
    body = event()
    client.post("/api/events", headers=admin, json=body).raise_for_status()
    book = lambda n: client.post("/api/events/1/book", headers=guest, json={"tickets": n})
    for n in (0, -1, 1.5, True, "2", 4):
        assert book(n).status_code in (409, 422)
    assert client.get("/api/bookings/me", headers=guest).json() == []
    assert client.get("/api/events", headers=guest).json()[0]["seats_available"] == 3
    assert book(2).status_code == 201
    assert client.get("/api/events", headers=guest).json()[0]["seats_available"] == 1
    body.update(price="20.55", starts_at="2000-01-01T00:00:00Z")
    body.pop("seats_available")
    client.put("/api/events/1", headers=admin, json=body).raise_for_status()
    assert book(1).status_code == 409
    assert client.delete("/api/events/1", headers=admin).status_code == 409
    row, = client.get("/api/bookings/me", headers=guest).json()
    assert (row["tickets"], row["total"], row["status"]) == (2, "24.60", "confirmed")
    assert row["booked_at"] and row["event"]["id"] == 1
    assert client.get("/api/bookings/me", headers=admin).json() == []


def test_last_seat(client, roles):
    admin, guest = roles
    client.post("/api/events", headers=admin, json=event(seats_available=1)).raise_for_status()
    book = lambda: client.post("/api/events/1/book", headers=guest, json={"tickets": 1})
    assert simultaneous(book) == [201, 409]
    assert len(client.get("/api/bookings/me", headers=guest).json()) == 1
    assert client.get("/api/events", headers=guest).json()[0]["seats_available"] == 0


def test_cancel(client, roles):
    admin, guest = roles
    body = event()
    client.post("/api/events", headers=admin, json=body).raise_for_status()
    book = lambda: client.post("/api/events/1/book", headers=guest, json={"tickets": 2})
    book().raise_for_status()
    path = "/api/bookings/1/cancel"
    assert client.post(path, headers=admin).status_code == 403
    assert simultaneous(lambda: client.post(path, headers=guest)) == [200, 409]
    assert client.get("/api/events", headers=guest).json()[0]["seats_available"] == 3
    assert client.get("/api/bookings/me", headers=guest).json()[0]["status"] == "cancelled"
    assert client.delete("/api/events/1", headers=admin).status_code == 409
    book().raise_for_status()
    body.pop("seats_available")
    body["starts_at"] = "2000-01-01T12:00:00Z"
    client.put("/api/events/1", headers=admin, json=body).raise_for_status()
    assert client.post("/api/bookings/2/cancel", headers=guest).status_code == 409
    latest = client.get("/api/bookings/me", headers=guest).json()[0]
    assert latest["status"] == "confirmed" and latest["event"]["seats_available"] == 1


def test_restart_preserves_receipt(tmp_path):
    url = f"sqlite:///{tmp_path}/persist.db"
    key = secrets.token_hex(32)
    body = account()
    with TestClient(create_app(url, key)) as first:
        first.post("/api/auth/register", json=body).raise_for_status()
        from backend.db import User
        with first.app.state.sessions.begin() as db:
            db.query(User).one().role = "admin"
        headers = login(first, body)
        first.post("/api/events", headers=headers, json=event()).raise_for_status()
        first.post("/api/events/1/book", headers=headers, json={"tickets": 2}).raise_for_status()
    with TestClient(create_app(url, key)) as restarted:
        row, = restarted.get("/api/bookings/me", headers=login(restarted, body)).json()
        assert row["total"] == "24.60" and row["event"]["seats_available"] == 1


@pytest.mark.parametrize(("method", "path", "body"), [
    ("GET", "/api/events", None),
    ("GET", "/api/events/search", None),
    ("POST", "/api/events", event()),
    ("PUT", "/api/events/1", event()),
    ("DELETE", "/api/events/1", None),
    ("POST", "/api/events/1/book", {"tickets": 1}),
    ("POST", "/api/events/1/add-seats", {"seats": 1}),
    ("GET", "/api/bookings/me", None),
    ("POST", "/api/bookings/1/cancel", None),
])
def test_every_protected_route_requires_login(client, method, path, body):
    assert client.request(method, path, json=body).status_code == 401


def test_filters_intersect_and_invalid_values_preserve_event(client, roles):
    admin, guest = roles
    client.post("/api/events", headers=admin, json=event()).raise_for_status()
    client.post("/api/events", headers=admin, json=event(code="ALT", venue="Arena", price="88")).raise_for_status()
    result = client.get("/api/events/search", headers=guest, params={"venue": "Arena", "max_price": "13"})
    assert result.json() == []
    for body in (event(price="-0.01"), event(price="1.001"), event(starts_at="2030-01-01T00:00:00")):
        assert client.put("/api/events/1", headers=admin, json=body).status_code == 422
    for seats in (0, -1, 1.5, True, "2"):
        assert client.post("/api/events/1/add-seats", headers=admin, json={"seats": seats}).status_code == 422
    rows = client.get("/api/events/search", headers=guest, params={"venue": "Blue Hall"}).json()
    assert len(rows) == 1 and rows[0]["price"] == "12.30" and rows[0]["seats_available"] == 3
