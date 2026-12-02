"""Befehlsverarbeitung: übersetzt Text in eine Antwort und optional eine Aktion.

Platzhalter: erkennt noch keine Absichten, sondern bestätigt nur den Empfang.
Neue Absichten werden hier erkannt und an tools.py bzw. Feature-Module delegiert.
"""

from backend import tools


def handle(text: str) -> dict:
    """Gibt ein Ergebnis im Format des /command-Vertrags zurück (siehe AGENTS.md)."""
    cleaned = text.strip()
    if cleaned.lower() in {"zeit", "uhrzeit", "wie spät ist es"}:
        return {"response": f"Es ist {tools.current_time()} Uhr.", "action": None}
    return {"response": f"Befehl empfangen: {cleaned}", "action": None}
