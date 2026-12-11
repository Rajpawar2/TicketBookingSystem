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
