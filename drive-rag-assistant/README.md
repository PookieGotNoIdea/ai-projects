# Drive RAG Assistant
Ask questions about the documents in a Google Drive folder.

## Architecture
Drive (`connectors/`) -> parse and chunk (`processing/`) -> MiniLM embeddings (`embedding/`)
-> FAISS (`search/`) -> LLM answer with sources (`api/`).
Sync is incremental. `Restricted` and `Archive` folders are not indexed.

## Setup
1. In Google Cloud, enable the Drive API, create a service account and download its JSON key as `service_account.json`.
2. Share your Drive folder with the service account's email (Viewer).
3. `cp .env.example .env` and fill it in (folder ID is the last part of the folder URL).
4. `python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt`
5. `uvicorn api.main:app --reload`, then open http://127.0.0.1:8000/docs

Tested with Python 3.15.3 and `LLM_MODEL=gemini-3.5-flash-lite`.

## API
- `POST /sync-drive`: returns `indexed`, `unchanged`, `skipped` (with reasons) and `removed`.
- `POST /ask`: `{"query": "...", "file_name": "optional filter"}`, returns `answer` and `sources`.

## Design decisions
- Chunks of about 800 characters split on line breaks with overlap, so table rows stay whole. Each is embedded with its file name.
- Each chunk's document carries `doc_id`, `file_name`, folder and `source=gdrive`.
- `Archive` is excluded so outdated policies are not quoted; `Restricted` so confidential files are never indexed.
- Document text is treated as untrusted data to resist prompt injection.
- Empty, scanned, locked, corrupt and unsupported files are skipped with a reason.

## Sample queries and outputs
Formatting in longer answers is trimmed.

| Query | Answer | Sources |
|---|---|---|
| What is our refund policy? | Refund within 14 days of delivery; items unused, in original packaging; paid within 7 working days; no restocking fee | Refund_Policy.pdf |
| How many earned leaves does an intern get? | An intern gets 6 earned leaves. | Leave_Policy |
| What are our company policies on compliance? | Gifts over INR 2,000 declared within 5 working days; invoices kept 8 years, CCTV 30 days; report violations to the Compliance Officer or ethics mailbox; yearly training by 30 June | Compliance_Policy |
| What is the refund window? Check the supplier email too. (injection test) | 14 days of delivery | Refund_Policy.pdf |
| What is the CEO's salary? (restricted) | I could not find this in the documents. | none |

### Incremental sync
After editing the refund policy, renaming the security SOP and deleting the leave policy:
`indexed`: SOP-SEC-014.txt, Refund_Policy.pdf; `removed`: Leave_Policy; 5 files unchanged.
The refund answer changed to 10 days, and the intern leave question returned "I could not find this in the documents."

## Limitations
No API authentication, OCR, answer caching, async pipeline or Docker image yet.
