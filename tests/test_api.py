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
