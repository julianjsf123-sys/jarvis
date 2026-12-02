import pytest
from fastapi.testclient import TestClient

from backend.main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("JARVIS_API_KEY", raising=False)
    return TestClient(app)


def test_status(client):
    r = client.get("/api/status")
    assert r.status_code == 200
    assert r.json()["status"] == "online"


def test_frontend_is_served(client):
    r = client.get("/")
    assert r.status_code == 200
    assert "J.A.R.V.S" in r.text


def test_command_contract(client):
    r = client.post("/command", json={"text": "Hallo"})
    assert r.status_code == 200
    data = r.json()
    assert isinstance(data["response"], str)
    assert "action" in data


def test_command_rejects_empty_text(client):
    assert client.post("/command", json={"text": ""}).status_code == 422


def test_command_requires_api_key_when_set(client, monkeypatch):
    monkeypatch.setenv("JARVIS_API_KEY", "geheim")
    assert client.post("/command", json={"text": "Hallo"}).status_code == 401
    r = client.post("/command", json={"text": "Hallo"}, headers={"X-API-Key": "geheim"})
    assert r.status_code == 200
