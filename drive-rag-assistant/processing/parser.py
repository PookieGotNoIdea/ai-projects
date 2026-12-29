import io, re
import pdfplumber, docx

GDOC = "application/vnd.google-apps.document"

def extract_text(name, mime, data):
    ext = name.lower().rsplit(".", 1)[-1]
    if mime == GDOC or ext == "txt" or mime == "text/plain":
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1252", errors="replace")
    elif ext == "pdf":
        with pdfplumber.open(io.BytesIO(data)) as pdf:
            text = "\n\n".join(p.extract_text() or "" for p in pdf.pages)
    elif ext == "docx":
        d = docx.Document(io.BytesIO(data))
        parts = [p.text for p in d.paragraphs]
        for t in d.tables:
            parts.append("\n".join(" | ".join(c.text for c in r.cells) for r in t.rows))
        text = "\n".join(parts)
    else:
        raise ValueError("unsupported file type")
    text = re.sub(r"[ \t]+", " ", text.replace("\r", ""))
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        raise ValueError("no readable text (empty or scanned)")
    return text
