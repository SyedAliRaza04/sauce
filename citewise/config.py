import os
from dataclasses import dataclass

OLLAMA_DEFAULT_MODEL = "qwen2.5:7b-instruct"
NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"
NVIDIA_URL = "https://integrate.api.nvidia.com/v1"


@dataclass(frozen=True)
class Settings:
    db_path: str = "citewise.db"
    model: str = "claude-opus-5-5"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    min_similarity: float = 0.25
    provider: str = "anthropic"
    ollama_url: str = "http://localhost:11434"

    @classmethod
    def from_env(cls) -> "Settings":
        provider = os.environ.get("CITEWISE_PROVIDER", cls.provider).strip().lower()
        default_model = {"ollama": OLLAMA_DEFAULT_MODEL, "nvidia": NVIDIA_DEFAULT_MODEL}.get(provider, cls.model)
        return cls(
            db_path=os.environ.get("CITEWISE_DB", cls.db_path),
            model=os.environ.get("CITEWISE_MODEL", default_model),
            embedding_model=os.environ.get("CITEWISE_EMBEDDING_MODEL", cls.embedding_model),
            min_similarity=float(os.environ.get("CITEWISE_MIN_SIMILARITY", cls.min_similarity)),
            provider=provider,
            ollama_url=os.environ.get("CITEWISE_OLLAMA_URL", cls.ollama_url),
        )
