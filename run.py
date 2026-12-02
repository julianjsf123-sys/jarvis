"""Startet das J.A.R.V.S Backend mit uvicorn über HTTPS.

Konfiguration über .env (siehe .env.example):
  JARVIS_API_TOKEN       Pflicht, mind. 16 Zeichen
  JARVIS_HOST / PORT     Standard 127.0.0.1:8081
  SSL_CERTFILE / KEYFILE Pfade zu Zertifikat und Schlüssel (Pflicht)
  JARVIS_ALLOW_HTTP=1    nur für lokale Entwicklung: ohne TLS starten
"""

import os
import sys

import uvicorn
from dotenv import load_dotenv

load_dotenv()

from backend.security import validate_token_config  # noqa: E402


def main() -> None:
    try:
        validate_token_config()
    except RuntimeError as e:
        sys.exit(f"Start abgebrochen: {e}")

    host = os.getenv("JARVIS_HOST", "127.0.0.1")
    port = int(os.getenv("JARVIS_PORT", "8081"))
    certfile = os.getenv("SSL_CERTFILE")
    keyfile = os.getenv("SSL_KEYFILE")
    allow_http = os.getenv("JARVIS_ALLOW_HTTP") == "1"

    ssl_kwargs = {}
    if certfile and keyfile:
        ssl_kwargs = {"ssl_certfile": certfile, "ssl_keyfile": keyfile}
    elif not allow_http:
        sys.exit("Start abgebrochen: SSL_CERTFILE und SSL_KEYFILE setzen (oder JARVIS_ALLOW_HTTP=1 für lokal).")
    else:
        print("WARNUNG: läuft ohne HTTPS (JARVIS_ALLOW_HTTP=1).", file=sys.stderr)

    uvicorn.run("backend.main:app", host=host, port=port, **ssl_kwargs)


if __name__ == "__main__":
    main()
