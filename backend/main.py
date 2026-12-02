"""FastAPI-App: Routen, Middleware und Auslieferung des Frontends."""

from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import brain
from backend.security import cors_origins, require_api_key

VERSION = "0.1.0"
FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"

app = FastAPI(title="J.A.R.V.S", version=VERSION)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-API-Key"],
)


class CommandRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class CommandResponse(BaseModel):
    response: str
    action: str | None = None
    tasks: list[dict] | None = None


@app.get("/api/status")
def status() -> dict:
    return {"status": "online", "version": VERSION}


@app.post("/command", response_model=CommandResponse, dependencies=[Depends(require_api_key)])
def command(req: CommandRequest) -> dict:
    return brain.handle(req.text)


# Frontend zuletzt einhängen, damit es keine API-Routen überdeckt.
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
