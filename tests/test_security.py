import pytest

from backend.security import validate_token_config


def test_command_without_token_is_rejected(client):
    r = client.post("/command", json={"text": "hi"})
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == "Bearer"


def test_command_with_wrong_token_is_rejected(client):
    r = client.post("/command", json={"text": "hi"}, headers={"Authorization": "Bearer falsch"})
    assert r.status_code == 401


def test_command_rejected_when_server_has_no_token(client, auth, monkeypatch):
    monkeypatch.delenv("JARVIS_API_TOKEN")
    assert client.post("/command", json={"text": "hi"}, headers=auth).status_code == 401


def test_validate_token_config(monkeypatch):
    monkeypatch.delenv("JARVIS_API_TOKEN", raising=False)
    with pytest.raises(RuntimeError):
        validate_token_config()
    monkeypatch.setenv("JARVIS_API_TOKEN", "kurz")
    with pytest.raises(RuntimeError):
        validate_token_config()
    monkeypatch.setenv("JARVIS_API_TOKEN", "x" * 16)
    validate_token_config()
