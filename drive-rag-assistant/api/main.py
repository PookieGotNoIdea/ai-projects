import logging
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

load_dotenv()
from api.sync import sync
from api.rag import ask

app = FastAPI(title="Drive RAG Assistant")

class Question(BaseModel):
    query: str = Field(min_length=1)
    file_name: str | None = None

@app.post("/sync-drive")
def sync_drive():
    try:
        return sync()
    except Exception:
        logging.exception("sync failed")
        raise HTTPException(502, "Drive sync failed. Check the folder ID, key file and sharing; see server log.")

@app.post("/ask")
def ask_question(q: Question):
    try:
        return ask(q.query, q.file_name)
    except requests.Timeout:
        raise HTTPException(504, "The language model took too long to reply. Try again.")
    except requests.HTTPError as e:
        code = e.response.status_code
        if code in (429, 503):
            raise HTTPException(503, "The language model is busy or rate limited. Try again shortly.")
        raise HTTPException(502, f"The language model rejected the request ({code}). Check the LLM settings in .env.")
    except requests.RequestException:
        raise HTTPException(502, "Could not reach the language model. Check your connection and LLM_BASE_URL.")
