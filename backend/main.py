"""FastAPI-App: minimale Schnittstelle für das bestehende Frontend.

GET  /         Status-Check (öffentlich, das Frontend pingt ihn alle 30 s)
POST /command  {"text": str} -> {"response": str, "action": str | None}
GET  /api/memory  {"profile": {key: answer}, "facts": [{id, text}]}
"""

import os

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from backend import brain
from backend.memory import MemoryStore
from backend.security import require_token

app = FastAPI(title="J.A.R.V.S", docs_url=None, redoc_url=None, openapi_url=None)

# Erlaubte Frontend-Origins, kommagetrennt. Leer = keine Cross-Origin-Anfragen.
_origins = [o.strip() for o in os.getenv("JARVIS_ALLOWED_ORIGINS", "").split(",") if o.strip()]
if _origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )


class CommandRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)


class CommandResponse(BaseModel):
    response: str
    action: str | None = None


@app.get("/")
def status() -> dict:
    return {"status": "online"}


@app.post("/command", response_model=CommandResponse, dependencies=[Depends(require_token)])
def command(req: CommandRequest) -> CommandResponse:
    return CommandResponse(**brain.handle(req.text))


@app.get("/api/memory", dependencies=[Depends(require_token)])
def memory_snapshot() -> dict:
    return MemoryStore().snapshot()
