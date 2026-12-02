import json

import pytest

from backend import memory
from backend.memory import INTERVIEW_QUESTIONS, MemoryStore


@pytest.fixture
def store(tmp_path):
    return MemoryStore(tmp_path / "sub" / "memory.json")


def test_unrelated_text_is_not_handled(store):
    assert memory.handle("Wie wird das Wetter?", store) is None
    assert not store.path.exists()


def test_save_fact_keeps_original_case(store):
    r = memory.handle("Merk dir: Mein Auto ist ein VW Golf", store)
    assert r == {"response": "Gemerkt: Mein Auto ist ein VW Golf", "action": "memory_save"}
    assert store.snapshot()["facts"] == [{"id": 1, "text": "Mein Auto ist ein VW Golf"}]


def test_facts_persist_across_instances(store):
    memory.handle("merke dir ich trinke keinen Kaffee", store)
    again = MemoryStore(store.path)
    assert again.snapshot()["facts"][0]["text"] == "ich trinke keinen Kaffee"


def test_facts_are_capped(store, monkeypatch):
    monkeypatch.setattr(memory, "MAX_FACTS", 3)
    for i in range(5):
        store.add_fact(f"Fakt {i}")
    facts = store.snapshot()["facts"]
    assert [f["text"] for f in facts] == ["Fakt 2", "Fakt 3", "Fakt 4"]
    assert [f["id"] for f in facts] == [3, 4, 5]


def test_full_interview(store):
    r = memory.handle("Interview starten", store)
    assert r["action"] == "profile_interview"
    assert INTERVIEW_QUESTIONS[0].text in r["response"]

    for i in range(len(INTERVIEW_QUESTIONS) - 1):
        r = memory.handle(f"Antwort {i}", store)
        assert r["action"] == "profile_interview"
        assert INTERVIEW_QUESTIONS[i + 1].text in r["response"]

    r = memory.handle("Antwort letzte", store)
    assert r["action"] == "memory_save"
    assert "abgeschlossen" in r["response"]
    assert not store.interview_active()

    profile = store.snapshot()["profile"]
    assert profile["name"] == "Antwort 0"
    assert profile[INTERVIEW_QUESTIONS[-1].key] == "Antwort letzte"
    # Nach dem Interview gilt normaler Text wieder nicht als Antwort.
    assert memory.handle("Wie wird das Wetter?", store) is None


def test_interview_skip_and_cancel(store):
    memory.handle("lerne mich kennen", store)
    r = memory.handle("überspringen", store)
    assert r["response"].startswith("Übersprungen.")
    memory.handle("Berlin", store)
    r = memory.handle("Abbrechen!", store)
    assert "abgebrochen" in r["response"]
    assert not store.interview_active()
    assert store.snapshot()["profile"] == {"location": "Berlin"}


def test_interview_answer_overwrites_old_value(store):
    memory.handle("Interview starten", store)
    memory.handle("Julian", store)
    memory.handle("abbrechen", store)
    memory.handle("Interview starten", store)
    memory.handle("Jules", store)
    assert store.snapshot()["profile"]["name"] == "Jules"


def test_recall(store):
    r = memory.handle("Was weißt du über mich?", store)
    assert "noch nichts" in r["response"]
    memory.handle("Merk dir: Ich mag Pizza", store)
    r = memory.handle("Was weißt du über mich?", store)
    assert "Ich mag Pizza" in r["response"]


def test_corrupt_file_is_not_overwritten(store):
    store.path.parent.mkdir(parents=True)
    store.path.write_text("{kaputt", encoding="utf-8")
    with pytest.raises(RuntimeError):
        memory.handle("Merk dir: x", store)
    assert store.path.read_text(encoding="utf-8") == "{kaputt"


def test_file_is_valid_json_with_umlauts(store):
    store.add_fact("Grüße aus München")
    data = json.loads(store.path.read_text(encoding="utf-8"))
    assert data["facts"][0]["text"] == "Grüße aus München"
    assert "Grüße" in store.path.read_text(encoding="utf-8")


# ── über die API ─────────────────────────────────────────────
def test_command_memory_flow(client, auth):
    r = client.post("/command", json={"text": "Merk dir: Lieblingsfarbe Blau"}, headers=auth)
    assert r.json() == {"response": "Gemerkt: Lieblingsfarbe Blau", "action": "memory_save"}

    r = client.post("/command", json={"text": "Profil-Interview"}, headers=auth)
    assert r.json()["action"] == "profile_interview"
    client.post("/command", json={"text": "Julian"}, headers=auth)

    r = client.get("/api/memory", headers=auth)
    assert r.status_code == 200
    assert r.json() == {
        "profile": {"name": "Julian"},
        "facts": [{"id": 1, "text": "Lieblingsfarbe Blau"}],
    }


def test_api_memory_requires_token(client):
    assert client.get("/api/memory").status_code == 401
