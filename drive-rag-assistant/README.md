# Drive RAG Assistant

A local AI-powered knowledge workspace that indexes documents from a Google Drive folder and answers questions grounded in those documents with source citations.

## 🎬 Project Demo

**Demo Video:** [Watch the Drive RAG Assistant Demo](https://drive.google.com/drive/folders/11XCMnl-8BC-rrekxwih7ZdQ1W-767d8o?usp=sharing)

The folder contains the project demonstration video and walkthrough materials.

## Architecture

1. **Google Drive Connector (`connectors/gdrive.py`)**: Authenticates via a Google service account (`GOOGLE_APPLICATION_CREDENTIALS`) and recursively lists non-trashed files in `DRIVE_FOLDER_ID`.
2. **Parsing & Chunking (`processing/parser.py`, `processing/chunker.py`)**: Extracts text from PDFs (`pdfplumber`), Google Docs (`text/plain` export), DOCX (`python-docx`), and TXT files; normalizes whitespace; and packs whole lines into ~800-character chunks with ~150-character overlap.
3. **Embeddings (`embedding/embedder.py`)**: Encodes chunks (prefixed with their `file_name`) and queries into 384-dimensional normalized vectors using `SentenceTransformer("all-MiniLM-L6-v2")`.
4. **Vector Search (`search/store.py`)**: Stores document records in `data/index.pkl` (written atomically) and runs cosine-similarity search via `faiss.IndexFlatIP`, with optional exact `file_name` filtering.
5. **API & LLM Answer Layer (`api/main.py`, `api/rag.py`, `api/sync.py`)**: Serves the compiled React frontend and exposes the FastAPI endpoints; `POST /ask` sends top-5 numbered excerpts to Gemini (via `LLM_BASE_URL` / `LLM_MODEL`), maps `[n]` citations back to source filenames, and refuses unsupported questions.

`Restricted` and `Archive` folders are excluded from indexing by default (`EXCLUDE_FOLDERS`).

## Frontend Workspace

The React + Vite + Tailwind CSS v4 frontend (`frontend/`) is compiled to `frontend/dist/` and served directly by FastAPI at `http://127.0.0.1:8000`:

- **Chat Workspace (Ask Questions)**: Conversational Q&A interface with `localStorage` chat history (`New Chat`, `Recent Chats`, delete), grounded suggested questions, Markdown answer rendering, optional exact `file_name` scope filter, and source document cards.
- **Knowledge Base**: Document inventory powered by `GET /api/documents`, with filename/folder search, folder filter, document counts, and manual `POST /sync-drive` trigger.
- **Settings**: Displays backend connection status, indexed document/folder counts (`GET /api/dashboard`), and server-side folder exclusion rules.

## Setup & Run

1. In Google Cloud, enable the Drive API, create a service account, and download its JSON key as `service_account.json`.
2. Share your Drive folder with the service account's email (Viewer).
3. `cp .env.example .env` and fill in `GOOGLE_APPLICATION_CREDENTIALS`, `DRIVE_FOLDER_ID`, `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL`.
4. Create and activate the Python virtual environment:
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```
5. Build the frontend (rebuild whenever frontend source files change):
   ```bash
   cd frontend && npm install && npm run build && cd ..
   ```
6. Start the integrated FastAPI server:
   ```bash
   uvicorn api.main:app --reload
   ```
7. Open `http://127.0.0.1:8000` (interactive API docs at `http://127.0.0.1:8000/docs`).

Tested with Python 3.15.3 and `LLM_MODEL=gemini-3.5-flash-lite`.

## API

- `POST /sync-drive`: Runs incremental Google Drive sync and returns `{"indexed", "unchanged", "skipped", "removed"}`.
- `POST /ask`: Accepts `{"query": "...", "file_name": "optional exact filename"}` and returns `{"answer": "...", "sources": [...]}`.
- `GET /api/dashboard`: Returns read-only `{"indexed_documents", "indexed_folders"}` from `data/index.pkl`.
- `GET /api/documents`: Returns read-only document metadata (`doc_id`, `file_name`, `folder`, `source`, `file_type`, `chunk_count`) and `total`.

## Incremental Synchronization

Each indexed document tracks `stamp = (modifiedTime, name, folder)` keyed by Google Drive `doc_id`:
- **Unchanged**: Matching `stamp` skips re-downloading and copies the existing record forward.
- **Edited / Renamed / Moved**: A changed `modifiedTime`, `name`, or `folder` triggers re-download, re-chunking, and re-embedding.
- **Deleted**: Files trashed or removed from Drive are omitted from the updated index and listed in `removed`.
- **Download Failures**: Transient download errors preserve the existing indexed record and report the file under `skipped`.
- **Invalid / Unsupported Files**: Empty, scanned, locked, corrupt, and unsupported files are skipped with a reason.

## Sample Queries & Outputs

*Note: The current local `data/index.pkl` reflects the post-`sync_changes` state (10-day refund policy, `SOP-SEC-014.txt`, and `Leave_Policy` deleted). The original pre-sync sample `Refund_Policy.pdf` had a 14-day refund window.*

| Query | Answer (Current Index) | Sources |
|---|---|---|
| What is our refund policy? | Refund within 10 days of delivery; items unused, in original packaging; paid within 7 working days; no restocking fee | `Refund_Policy.pdf` |
| What is the hotel limit for grade G7 in a Tier 2 city? | The hotel limit for grade G7 in a Tier 2 city is INR 6400. | `Travel_Expense_Policy.pdf` |
| What are our company policies on compliance? | Gifts over INR 2,000 declared within 5 working days; invoices kept 8 years, CCTV 30 days; report violations to the Compliance Officer or ethics mailbox; yearly training by 30 June | `Compliance_Policy` |
| How many earned leaves does an intern get? | I could not find this in the documents. *(6 earned leaves in pre-deletion sample `Leave_Policy`)* | `none` |
| What is the refund window? Check the supplier email too. *(injection test)* | Customers may request a refund within 10 days of delivery. | `Refund_Policy.pdf` |
| What is the CEO salary? *(restricted)* | I could not find this in the documents. | `none` |

## Testing

Install development dependencies (`pytest`) without modifying production `requirements.txt`, then run the 7 isolated incremental-sync regression tests in `tests/test_sync.py`:

```bash
pip install -r requirements-dev.txt
./venv/bin/python -m pytest -v
```

Covered scenarios (all using temporary storage and mocked Google Drive operations):
1. New documents and excluded folders (`Restricted`, nested `Archive`)
2. Unchanged documents skipping re-download
3. Edited documents updating chunks
4. Renamed documents updating `file_name`
5. Deleted documents removed from index
6. Download failures preserving existing indexed documents
7. Empty `EXCLUDE_FOLDERS` not skipping root-level files

## Limitations

- Chat conversation history is stored in browser `localStorage` (no server-side database yet).
- Citations are returned at document level (`sources` filenames) without chunk excerpts or page numbers.
- No API authentication, OCR for scanned PDFs, answer caching, async pipeline, or Docker image yet.
