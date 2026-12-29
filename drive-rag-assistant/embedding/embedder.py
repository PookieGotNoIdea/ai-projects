from functools import lru_cache

@lru_cache
def _model():
    from sentence_transformers import SentenceTransformer
    return SentenceTransformer("all-MiniLM-L6-v2")

def embed(texts):
    return _model().encode(texts, batch_size=32, normalize_embeddings=True)
