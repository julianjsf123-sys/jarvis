"""Token-Authentifizierung für das J.A.R.V.S Backend.

Das Frontend schickt den Token als ``Authorization: Bearer <token>``.
Der erwartete Token kommt aus der Umgebungsvariable ``JARVIS_API_TOKEN``.
Ist sie nicht gesetzt, wird jede geschützte Anfrage abgelehnt (fail closed).
"""

import hmac
import os

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

TOKEN_ENV = "JARVIS_API_TOKEN"
MIN_TOKEN_LENGTH = 16

_bearer = HTTPBearer(auto_error=False)


def get_expected_token() -> str | None:
    token = os.getenv(TOKEN_ENV, "").strip()
    return token or None


def validate_token_config() -> None:
    """Beim Start aufrufen: bricht ab, wenn kein brauchbarer Token gesetzt ist."""
    token = get_expected_token()
    if token is None:
        raise RuntimeError(f"{TOKEN_ENV} ist nicht gesetzt.")
    if len(token) < MIN_TOKEN_LENGTH:
        raise RuntimeError(f"{TOKEN_ENV} muss mindestens {MIN_TOKEN_LENGTH} Zeichen lang sein.")


def require_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> None:
    """FastAPI-Dependency für geschützte Endpunkte."""
    expected = get_expected_token()
    supplied = credentials.credentials if credentials else ""
    if expected is None or not hmac.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nicht autorisiert.",
            headers={"WWW-Authenticate": "Bearer"},
        )
