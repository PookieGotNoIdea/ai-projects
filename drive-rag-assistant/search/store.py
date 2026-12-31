import os, pickle
import numpy as np

PATH = "data/index.pkl"

def load():
    if not os.path.exists(PATH):
        return {}
    with open(PATH, "rb") as f:
        return pickle.load(f)

def save(docs):
    os.makedirs("data", exist_ok=True)
    with open(PATH + ".tmp", "wb") as f:
        pickle.dump(docs, f)
    os.replace(PATH + ".tmp", PATH)

def search(docs, query_vec, k=5, file_name=None):
    rows = [(d, c, v) for d in docs.values() if not file_name or d["file_name"] == file_name
            for c, v in zip(d["chunks"], d["vectors"])]
    if not rows:
        return []
    import faiss
    vecs = np.array([r[2] for r in rows], dtype="float32")
    index = faiss.IndexFlatIP(vecs.shape[1])
    index.add(vecs)
    _, ids = index.search(np.array([query_vec], dtype="float32"), min(k, len(rows)))
    return [(rows[i][0], rows[i][1]) for i in ids[0]]
