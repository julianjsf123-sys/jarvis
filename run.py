"""Startpunkt: lädt .env und startet den Server mit uvicorn (HTTPS, falls Zertifikate vorhanden)."""

import os
from pathlib import Path

import uvicorn
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent


def main() -> None:
    load_dotenv(ROOT / ".env")

    host = os.getenv("JARVIS_HOST", "0.0.0.0")
    port = int(os.getenv("JARVIS_PORT", "8081"))
    certfile = os.getenv("JARVIS_SSL_CERTFILE", "")
    keyfile = os.getenv("JARVIS_SSL_KEYFILE", "")

    ssl_args = {}
    if certfile and keyfile and (ROOT / certfile).exists() and (ROOT / keyfile).exists():
        ssl_args = {"ssl_certfile": str(ROOT / certfile), "ssl_keyfile": str(ROOT / keyfile)}
    else:
        print("Hinweis: Keine Zertifikate gefunden, starte ohne HTTPS.")

    uvicorn.run("backend.main:app", host=host, port=port, **ssl_args)


if __name__ == "__main__":
    main()
