# Embeddings kya hote hain?
# Embedding ka simple meaning hai:
# Text ko numbers ki ek list (vector) mein convert karna, jisse computer us text ka semantic meaning represent kar sake.
# Computer directly human language ka meaning understand nahi karta. Embedding model text ko numerical representation mein convert karta hai.




from functools import lru_cache
from threading import Lock
from typing import Literal

import numpy as np
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity

_model_lock = Lock()


@lru_cache(maxsize=1)
def _get_model() -> SentenceTransformer:
    # Loading is lazy so health and extraction routes don't load the embedding model.
    with _model_lock:
        return SentenceTransformer("intfloat/multilingual-e5-small")


def _with_task_prefix(text: str, task: Literal["query", "passage"]) -> str:
    text = text.strip()
    for prefix in ("query: ", "passage: "):
        if text.startswith(prefix):
            text = text[len(prefix):]
            break
    return f"{task}: {text}"


def generate_embeddings(
    texts: list[str], task: Literal["query", "passage"] = "passage"
) -> list[list[float]]:
    if not texts:
        return []
    prepared = [_with_task_prefix(text, task) for text in texts]
    vectors = _get_model().encode(prepared, normalize_embeddings=True)
    return vectors.tolist()


def generate_embedding(
    text: str, task: Literal["query", "passage"] = "passage"
) -> list[float]:
    return generate_embeddings([text], task=task)[0]


# Calculate cosine similarity
def calculate_similarity(
    embedding1: list[float],
    embedding2: list[float]
) -> float:

    vector1 = np.asarray([embedding1], dtype=np.float32)
    vector2 = np.asarray([embedding2], dtype=np.float32)

    score = cosine_similarity(vector1, vector2)

    return float(score[0, 0])



