import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    db_path: str = "citewise.db"
    model: str = "claude-opus-5-5"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    min_similarity: float = 0.25

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            db_path=os.environ.get("CITEWISE_DB", cls.db_path),
            model=os.environ.get("CITEWISE_MODEL", cls.model),
            embedding_model=os.environ.get("CITEWISE_EMBEDDING_MODEL", cls.embedding_model),
            min_similarity=float(os.environ.get("CITEWISE_MIN_SIMILARITY", cls.min_similarity)),
        )
