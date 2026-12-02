"""Zugriffsschutz: API-Key-Prüfung und CORS-Konfiguration."""

import os
import secrets

from fastapi import Header, HTTPException, status


def cors_origins() -> list[str]:
    raw = os.getenv("JARVIS_CORS_ORIGINS", "")
    return [o.strip() for o in raw.split(",") if o.strip()]


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Prüft den Header X-API-Key, falls JARVIS_API_KEY gesetzt ist."""
    expected = os.getenv("JARVIS_API_KEY", "")
    if not expected:
        return
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Ungültiger API-Key")
