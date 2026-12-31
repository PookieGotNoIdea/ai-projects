import os
from connectors import gdrive
from processing.parser import extract_text
from processing.chunker import chunk
from embedding.embedder import embed
from search import store

def sync():
    old, new = store.load(), {}
    report = {"indexed": [], "unchanged": [], "skipped": [], "removed": []}
    excluded = {
        x.strip().lower()
        for x in os.getenv("EXCLUDE_FOLDERS", "Restricted,Archive").split(",")
        if x.strip()
    }
    for f in gdrive.list_files(os.environ["DRIVE_FOLDER_ID"]):
        name, fid = f["name"], f["id"]
        if excluded & set(f["folder"].lower().split("/")):
            report["skipped"].append({"file": name, "reason": "excluded folder"})
            continue
        stamp = (f["modifiedTime"], name, f["folder"])
        if fid in old and old[fid]["stamp"] == stamp:
            new[fid] = old[fid]
            report["unchanged"].append(name)
            continue
        try:
            data = gdrive.download(f)
        except Exception as e:
            if fid in old:
                new[fid] = old[fid]
            report["skipped"].append({"file": name, "reason": f"download failed: {e}"})
            continue
        try:
            chunks = chunk(extract_text(name, f["mimeType"], data))
        except Exception as e:
            report["skipped"].append({"file": name, "reason": str(e) or type(e).__name__})
            continue
        new[fid] = {"doc_id": fid, "file_name": name, "folder": f["folder"], "source": "gdrive",
                    "stamp": stamp, "chunks": chunks,
                    "vectors": embed([f"{name}\n{c}" for c in chunks])}
        report["indexed"].append(name)
    report["removed"] = [d["file_name"] for i, d in old.items() if i not in new]
    store.save(new)
    return report
