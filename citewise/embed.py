import numpy as np
from fastembed import TextEmbedding


def _normalize(vectors: np.ndarray) -> np.ndarray:
    vectors = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(vectors, axis=-1, keepdims=True)
    return vectors / np.where(norms == 0, 1, norms)


class FastEmbedder:
    def __init__(self, model_name: str):
        self._model = TextEmbedding(model_name=model_name)

    def embed_passages(self, texts: list[str]) -> np.ndarray:
        return _normalize(np.stack(list(self._model.passage_embed(texts))))

    def embed_query(self, text: str) -> np.ndarray:
        return _normalize(next(iter(self._model.query_embed(text))))
