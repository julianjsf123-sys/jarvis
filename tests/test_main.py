def test_status_is_public(client):
    r = client.get("/")
    assert r.status_code == 200
    assert r.json() == {"status": "online"}


def test_command_echo(client, auth):
    r = client.post("/command", json={"text": "  Hallo Jarvis "}, headers=auth)
    assert r.status_code == 200
    assert r.json() == {"response": "Echo: Hallo Jarvis", "action": None}


def test_command_rejects_empty_text(client, auth):
    assert client.post("/command", json={"text": ""}, headers=auth).status_code == 422


def test_command_rejects_too_long_text(client, auth):
    assert client.post("/command", json={"text": "x" * 2001}, headers=auth).status_code == 422


def test_docs_are_disabled(client):
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404
