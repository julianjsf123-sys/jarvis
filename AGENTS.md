# AGENTS.md: Konventionen für J.A.R.V.S

Diese Datei gilt für alle, die an diesem Repo arbeiten, Menschen wie KI-Agenten.
Punkte mit **[Annahme]** sind Vorschläge und noch nicht bestätigt.

## Sprache

- Kommunikation, Commit-Messages, PR-Texte, Kommentare, Docstrings und UI-Texte: **Deutsch**.
- Bezeichner im Code (Variablen, Funktionen, Dateien, Routen, JSON-Felder): **Englisch**, damit sie zu Bibliotheken und HTTP-Konventionen passen. **[Annahme]**

## Struktur

```
run.py                  Startpunkt: lädt .env, startet uvicorn (HTTPS, wenn Zertifikate da sind)
.env.example            Vorlage für .env (die echte .env wird nie committet)
requirements.txt        Python-Abhängigkeiten
backend/
  main.py               FastAPI-App, Routen, Middleware, liefert frontend/ aus
  security.py           API-Key-Prüfung, CORS
  brain.py              Befehlsverarbeitung: Text -> Antwort + Aktion
  tools.py              kleine zustandslose Hilfsfunktionen
  <feature>.py          ein Modul pro Feature (z. B. weather.py, spotify.py, memory.py)
frontend/               statische PWA: index.html, app.js, style.css, manifest.webmanifest
tests/                  pytest, eine Datei pro Backend-Modul (test_<modul>.py)
```

Regeln:
- `main.py` enthält nur Routen und Verdrahtung, keine Logik. Logik gehört in `brain.py` oder ein Feature-Modul.
- Ein Feature-Modul kennt FastAPI nicht; es liefert Python-Daten zurück. So bleibt es ohne Server testbar.
- Das Frontend wird vom Backend ausgeliefert (gleicher Origin). Kein Build-Schritt, kein Framework. **[Annahme]**
- Die alte `index.html` im Repo-Wurzelverzeichnis ist das Frontend von JARVIS v6 und dient nur als Referenz. Sie wird nicht weiterentwickelt. **[Annahme]**

## API-Vertrag

Alle Antworten sind JSON. Feldnamen sind englisch und stabil; Änderungen am Vertrag werden hier zuerst eingetragen.

### `POST /command`

Request:
```json
{ "text": "Spiel Musik von Daft Punk" }
```
- `text`: 1 bis 2000 Zeichen, sonst `422`.

Response `200`:
```json
{ "response": "Gerne, Sir.", "action": "spotify_play", "tasks": null }
```
- `response` (string, Pflicht): Text, den das Frontend anzeigt und vorliest.
- `action` (string oder null): Aktion, die das Frontend ausführt. Zusätzliche Felder je Aktion (z. B. `url` bei `open_url`) stehen auf derselben Ebene.
- `tasks` (Liste oder null): nur bei `action: "multitask"`; jedes Element hat selbst die Form `{response, action, ...}`.

Bekannte Aktionsnamen aus v6, die weiterverwendet werden sollen: `open_url`, `open_app`, `timer`, `weather`, `system_info`, `memory_save`, `skill_learn`, `spotify_play`, `spotify_pause`, `spotify_next`, `spotify_prev`, `spotify_resume`, `twitch_watch`, `multitask`. Neue Aktionen in `snake_case`.

Fehler: `401` bei falschem oder fehlendem API-Key, `422` bei ungültigem Request. Body: `{ "detail": "<deutsche Meldung>" }`.

### `GET /api/status`

```json
{ "status": "online", "version": "0.1.0" }
```
Wird vom Frontend für die Online-Anzeige genutzt. Ohne API-Key erreichbar.

### Weitere Endpunkte

Lesende Feature-Endpunkte liegen unter `/api/<feature>` (z. B. `/api/weather`, `/api/memory`), geben strukturierte Felder statt vorformatierter Strings zurück und brauchen den API-Key. **[Annahme]**

## Sicherheit

- Geheimnisse (API-Keys, Tokens, Zertifikate) stehen nur in `.env` oder `certs/`, beide sind in `.gitignore`.
- Neue Konfigurationswerte werden in `.env.example` mit Kommentar und ohne echten Wert eingetragen.
- Ist `JARVIS_API_KEY` gesetzt, braucht jeder schreibende oder private Endpunkt den Header `X-API-Key`. Neue Routen bekommen `dependencies=[Depends(require_api_key)]`.
- CORS nur für die Origins aus `JARVIS_CORS_ORIGINS`, nie `*`.
- Befehle, die etwas auf dem Rechner ausführen, laufen über eine feste Liste erlaubter Aktionen, nie über frei übergebene Shell-Befehle.

## Code-Stil

- Python 3.11+, Typ-Hinweise an öffentlichen Funktionen.
- Formatierung und Linting mit `ruff` (Zeilenlänge 100). **[Annahme]**
- JavaScript ohne Framework, `const`/`let`, kein `innerHTML` mit Daten aus dem Backend (XSS); `textContent` verwenden.

## Tests

- `python -m pytest` muss vor jedem Commit grün sein.
- Jede neue Route bekommt mindestens einen Test für den Erfolgsfall und einen für den Fehlerfall.
- Tests rufen keine externen Dienste auf; externe Aufrufe werden gemockt.

## Starten

```bash
pip install -r requirements.txt
cp .env.example .env      # Werte anpassen
python run.py             # https://localhost:8081, wenn Zertifikate in certs/ liegen
```

Selbstsigniertes Zertifikat für lokal:
```bash
mkdir -p certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout certs/key.pem -out certs/cert.pem -subj "/CN=localhost"
```

## Git und Branches

- `main` ist immer lauffähig; niemand pusht direkt auf `main`.
- Arbeit passiert auf Feature-Branches: `feature/<kurzname>`, `fix/<kurzname>`; KI-Agenten nutzen den ihnen zugewiesenen Branch (z. B. `claude/...`). **[Annahme]**
- Änderungen kommen per Pull Request nach `main`, erst als Entwurf, und werden vom Projektinhaber gemergt.
- Commit-Messages auf Deutsch, im Imperativ, kurze erste Zeile (z. B. „Wetter-Endpunkt hinzufügen“).
- Ein PR = ein Thema. Keine generierten Dateien, keine `.env`, keine Zertifikate committen.
