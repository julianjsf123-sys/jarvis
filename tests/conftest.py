import pytest
from fastapi.testclient import TestClient

TEST_TOKEN = "test-token-0123456789abcdef"


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setenv("JARVIS_API_TOKEN", TEST_TOKEN)
    monkeypatch.setenv("JARVIS_MEMORY_FILE", str(tmp_path / "memory.json"))
    from backend.main import app

    return TestClient(app)


@pytest.fixture
def auth():
    return {"Authorization": f"Bearer {TEST_TOKEN}"}
