"""Befehlsverarbeitung: übersetzt Text in eine Antwort und optional eine Aktion.

Fragt die Feature-Module der Reihe nach; das erste, das zuständig ist, antwortet.
Ohne Treffer gibt es vorerst ein Echo.
"""

from typing import Any

from backend import memory


def handle(text: str) -> dict[str, Any]:
    """Gibt ein Ergebnis im Format des /command-Vertrags zurück (siehe AGENTS.md)."""
    result = memory.handle(text)
    if result is not None:
        return result
    return {"response": f"Echo: {text.strip()}", "action": None}
