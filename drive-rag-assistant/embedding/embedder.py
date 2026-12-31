from functools import lru_cache
import torch  # noqa: F401 - Load PyTorch OpenMP runtime before FAISS
from sentence_transformers import SentenceTransformer

@lru_cache
def _model():
    return SentenceTransformer("all-MiniLM-L6-v2")

def embed(texts):
    return _model().encode(texts, batch_size=32, normalize_embeddings=True)
