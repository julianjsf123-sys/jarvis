"""Gedächtnis: persistentes „Über mich“-Profil, freie Notizen und ein Fragen-Interview.

Idee: JARVIS stellt nacheinander feste Fragen zur Person und speichert jede Antwort
im Profil. Zusätzlich lassen sich einzelne Fakten mit „Merk dir …“ ablegen.
Alles liegt in einer JSON-Datei (Standard ``data/memory.json``, änderbar über
``JARVIS_MEMORY_FILE``).

Das Modul kennt FastAPI nicht (siehe AGENTS.md); ``handle`` liefert ein dict im
Format des ``/command``-Vertrags oder ``None``, wenn der Text nichts mit dem
Gedächtnis zu tun hat.

[Annahme] Die Fragenliste und die Auslösesätze sind ein erster Vorschlag.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import threading
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MEMORY_FILE_ENV = "JARVIS_MEMORY_FILE"
DEFAULT_MEMORY_FILE = "data/memory.json"
MAX_FACTS = 500
MAX_ENTRY_LENGTH = 500


@dataclass(frozen=True)
class Question:
    key: str
    text: str


# [Annahme] Reihenfolge und Inhalt der Interviewfragen.
INTERVIEW_QUESTIONS: tuple[Question, ...] = (
    Question("name", "Wie heißt du, und wie soll ich dich ansprechen?"),
    Question("location", "Wo wohnst du?"),
    Question("work", "Was machst du beruflich oder in der Ausbildung?"),
    Question("interests", "Was sind deine Hobbys und Interessen?"),
    Question("goals", "Woran arbeitest du gerade, was sind deine Ziele?"),
    Question("daily_routine", "Wie sieht ein typischer Tag bei dir aus?"),
    Question("preferences", "Wie soll ich mit dir reden: kurz und knapp oder ausführlich?"),
    Question("other", "Gibt es sonst etwas, das ich über dich wissen sollte?"),
)
_QUESTIONS_BY_KEY = {q.key: q for q in INTERVIEW_QUESTIONS}
PROFILE_LABELS = {
    "name": "Name",
    "location": "Wohnort",
    "work": "Beruf",
    "interests": "Interessen",
    "goals": "Ziele",
    "daily_routine": "Tagesablauf",
    "preferences": "Gesprächsstil",
    "other": "Sonstiges",
}

# [Annahme] Auslösesätze, kleingeschrieben verglichen.
_START_PATTERN = re.compile(
    r"^(starte? (das )?(profil[- ]?)?interview|profil[- ]?interview|interview starten"
    r"|lern(e)? mich kennen)\b"
)
_SAVE_PATTERN = re.compile(
    r"^(merk(e)? dir|notier(e)?( dir)?)[:,]?\s+(?P<fact>.+)$", re.DOTALL | re.IGNORECASE
)
_RECALL_PATTERN = re.compile(r"^(was weißt du (alles )?über mich|zeig(e)? (mir )?mein profil)\b")
_CANCEL_WORDS = {"abbrechen", "stopp", "stop", "interview beenden", "beenden"}
_SKIP_WORDS = {"überspringen", "weiter", "skip", "keine angabe"}

_lock = threading.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _empty() -> dict[str, Any]:
    return {"profile": {}, "facts": [], "interview": {"active": False, "index": 0}}


class MemoryStore:
    """Liest und schreibt die Gedächtnis-Datei. Jeder Aufruf lädt die Datei neu."""

    def __init__(self, path: str | os.PathLike[str] | None = None) -> None:
        self.path = Path(path or os.getenv(MEMORY_FILE_ENV) or DEFAULT_MEMORY_FILE)

    # ── Datei ────────────────────────────────────────────────
    def load(self) -> dict[str, Any]:
        try:
            raw = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return _empty()
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            # Kaputte Datei nicht stillschweigend überschreiben.
            raise RuntimeError(f"Gedächtnis-Datei {self.path} ist beschädigt: {e}") from e
        data = _empty()
        if isinstance(raw, dict):
            data.update({k: raw[k] for k in data if k in raw})
        return data

    def save(self, data: dict[str, Any]) -> None:
        """Schreibt atomar: erst Temp-Datei, dann umbenennen."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".memory-", suffix=".json")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            os.replace(tmp, self.path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    # ── Profil und Fakten ────────────────────────────────────
    def add_fact(self, text: str) -> dict[str, Any]:
        with _lock:
            data = self.load()
            facts = data["facts"]
            next_id = max((f["id"] for f in facts), default=0) + 1
            fact = {"id": next_id, "text": text[:MAX_ENTRY_LENGTH], "created_at": _now()}
            facts.append(fact)
            # Älteste zuerst verwerfen, damit die Datei nicht unbegrenzt wächst.
            del facts[:-MAX_FACTS]
            self.save(data)
            return fact

    def snapshot(self) -> dict[str, Any]:
        """Profil und Fakten für ``GET /api/memory``."""
        with _lock:
            data = self.load()
        return {
            "profile": {k: v["answer"] for k, v in data["profile"].items()},
            "facts": [{"id": f["id"], "text": f["text"]} for f in data["facts"]],
        }

    # ── Interview ────────────────────────────────────────────
    def interview_active(self) -> bool:
        with _lock:
            return bool(self.load()["interview"].get("active"))

    def start_interview(self) -> Question:
        with _lock:
            data = self.load()
            data["interview"] = {"active": True, "index": 0}
            self.save(data)
        return INTERVIEW_QUESTIONS[0]

    def answer_interview(self, answer: str | None) -> Question | None:
        """Speichert die Antwort (``None`` = übersprungen) und liefert die nächste Frage.

        Gibt ``None`` zurück, wenn das Interview damit abgeschlossen ist.
        """
        with _lock:
            data = self.load()
            state = data["interview"]
            index = int(state.get("index", 0))
            if not state.get("active") or not 0 <= index < len(INTERVIEW_QUESTIONS):
                data["interview"] = {"active": False, "index": 0}
                self.save(data)
                return None
            if answer:
                q = INTERVIEW_QUESTIONS[index]
                data["profile"][q.key] = {
                    "question": q.text,
                    "answer": answer[:MAX_ENTRY_LENGTH],
                    "updated_at": _now(),
                }
            index += 1
            done = index >= len(INTERVIEW_QUESTIONS)
            data["interview"] = {"active": not done, "index": 0 if done else index}
            self.save(data)
        return None if done else INTERVIEW_QUESTIONS[index]

    def cancel_interview(self) -> None:
        with _lock:
            data = self.load()
            data["interview"] = {"active": False, "index": 0}
            self.save(data)


# ── Befehle ──────────────────────────────────────────────────
def _progress(question: Question) -> str:
    n = INTERVIEW_QUESTIONS.index(question) + 1
    return f"({n}/{len(INTERVIEW_QUESTIONS)}) {question.text}"


def _summary(store: MemoryStore) -> str:
    snap = store.snapshot()
    lines = [f"{PROFILE_LABELS.get(k, k)}: {v}" for k, v in snap["profile"].items()]
    lines += [f"Notiz: {f['text']}" for f in snap["facts"]]
    if not lines:
        return "Ich weiß noch nichts über dich. Sag „Interview starten“, dann lerne ich dich kennen."
    return "Das weiß ich über dich:\n" + "\n".join(lines)


def handle(text: str, store: MemoryStore | None = None) -> dict[str, Any] | None:
    """Verarbeitet gedächtnisbezogene Befehle. ``None`` heißt: nicht zuständig."""
    store = store or MemoryStore()
    cleaned = text.strip()
    lowered = cleaned.lower().rstrip(".!?")

    # Läuft ein Interview, ist jede Eingabe die Antwort auf die offene Frage.
    if store.interview_active():
        if lowered in _CANCEL_WORDS:
            store.cancel_interview()
            return {"response": "Interview abgebrochen. Bisherige Antworten bleiben gespeichert.",
                    "action": "profile_interview"}
        answer = None if lowered in _SKIP_WORDS else cleaned
        nxt = store.answer_interview(answer)
        if nxt is None:
            return {"response": "Danke, das Interview ist abgeschlossen. Ich habe mir alles gemerkt.",
                    "action": "memory_save"}
        prefix = "Übersprungen. " if answer is None else "Gespeichert. "
        return {"response": prefix + _progress(nxt), "action": "profile_interview"}

    if _START_PATTERN.match(lowered):
        first = store.start_interview()
        return {
            "response": "Gern, ich stelle dir ein paar Fragen. Mit „überspringen“ geht es weiter, "
                        "mit „abbrechen“ hörst du auf. " + _progress(first),
            "action": "profile_interview",
        }

    m = _SAVE_PATTERN.match(cleaned)
    if m:
        fact = m.group("fact").strip()
        if fact:
            store.add_fact(fact)
            return {"response": f"Gemerkt: {fact}", "action": "memory_save"}

    if _RECALL_PATTERN.match(lowered):
        return {"response": _summary(store), "action": None}

    return None
