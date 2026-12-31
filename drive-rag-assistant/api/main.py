import logging
from pathlib import Path

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

load_dotenv()

from api.rag import ask
from api.sync import sync
from search import store

app = FastAPI(title="Drive RAG Assistant")


class Question(BaseModel):
    query: str = Field(min_length=1)
    file_name: str | None = None

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Query cannot be empty.")
        return cleaned


@app.get("/api/dashboard")
def dashboard_stats():
    """Return read-only counts from the current local document index."""
    try:
        docs = store.load()
        folders = {
            folder.strip()
            for doc in docs.values()
            if isinstance(doc, dict)
            and isinstance((folder := doc.get("folder")), str)
            and folder.strip()
        }
        return {"indexed_documents": len(docs), "indexed_folders": len(folders)}
    except Exception:
        logging.exception("Dashboard statistics failed")
        raise HTTPException(status_code=500, detail="Unable to load dashboard statistics.")


@app.get("/api/documents")
def list_documents():
    """Return document metadata from the local index; never changes the index."""
    try:
        docs = store.load()
        result = []
        for doc_id, doc in docs.items():
            if not isinstance(doc, dict):
                continue
            file_name = doc.get("file_name")
            if not isinstance(file_name, str) or not file_name.strip():
                continue
            suffix = Path(file_name).suffix.lower().lstrip(".")
            chunks = doc.get("chunks")
            result.append({
                "doc_id": str(doc.get("doc_id") or doc_id),
                "file_name": file_name,
                "folder": doc.get("folder") if isinstance(doc.get("folder"), str) else "",
                "source": doc.get("source") if isinstance(doc.get("source"), str) else "unknown",
                "file_type": suffix,
                "chunk_count": len(chunks) if isinstance(chunks, list) else 0,
            })
        result.sort(key=lambda item: item["file_name"].casefold())
        return {"documents": result, "total": len(result)}
    except Exception:
        logging.exception("Document listing failed")
        raise HTTPException(status_code=500, detail="Unable to load indexed documents.")


@app.post("/sync-drive")
def sync_drive():
    try:
        return sync()
    except Exception:
        logging.exception("sync failed")
        raise HTTPException(
            status_code=502,
            detail="Drive sync failed. Check the folder ID, key file and sharing; see server log.",
        )


@app.post("/ask")
def ask_question(q: Question):
    """Answer a question using the existing RAG pipeline and indexed documents."""
    try:
        return ask(q.query, q.file_name)
    except requests.Timeout:
        raise HTTPException(
            status_code=504,
            detail="The language model took too long to reply. Try again.",
        )
    except requests.HTTPError as e:
        code = e.response.status_code if e.response is not None else 502
        if code in (429, 503):
            raise HTTPException(
                status_code=503,
                detail="The language model is busy or rate limited. Try again shortly.",
            )
        raise HTTPException(
            status_code=502,
            detail=f"The language model rejected the request ({code}). Check the LLM settings in .env.",
        )
    except requests.RequestException:
        raise HTTPException(
            status_code=502,
            detail="Could not reach the language model. Check your connection and LLM_BASE_URL.",
        )
    except Exception:
        logging.exception("ask failed")
        raise HTTPException(
            status_code=500,
            detail="Unable to generate an answer. Check the local index and server log.",
        )


FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
FRONTEND_INDEX = FRONTEND_DIST / "index.html"

if FRONTEND_DIST.is_dir() and FRONTEND_INDEX.is_file():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        normalized = full_path.lstrip("/")
        if normalized == "api" or normalized.startswith("api/") or normalized == "sync-drive":
            raise HTTPException(status_code=404, detail="Not Found")
        if normalized:
            candidate = (FRONTEND_DIST / normalized).resolve()
            if not candidate.is_relative_to(FRONTEND_DIST.resolve()):
                raise HTTPException(status_code=404, detail="Not Found")
            if candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(FRONTEND_INDEX)
