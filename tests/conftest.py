import re
import zlib
from types import SimpleNamespace

import numpy as np
import pytest

from citewise.store import Store


class FakeEmbedder:
    """Deterministic bag-of-words vectors: shared words produce similar vectors."""

    def _vector(self, text: str) -> np.ndarray:
        vector = np.zeros(64, dtype=np.float32)
        for word in re.findall(r"\w+", text.lower()):
            vector[zlib.crc32(word.encode()) % 64] += 1
        norm = np.linalg.norm(vector)
        return vector / norm if norm else vector

    def embed_passages(self, texts: list[str]) -> np.ndarray:
        return np.stack([self._vector(text) for text in texts])

    def embed_query(self, text: str) -> np.ndarray:
        return self._vector(text)


@pytest.fixture
def embedder():
    return FakeEmbedder()


@pytest.fixture
def store(tmp_path):
    return Store(str(tmp_path / "test.db"))


class FakeStream:
    def __init__(self, events, stop_reason, error):
        self.events, self.stop_reason, self.error = events, stop_reason, error

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc_info):
        return False

    def __aiter__(self):
        return self._iterate()

    async def _iterate(self):
        for event in self.events:
            yield event
        if self.error:
            raise self.error

    async def get_final_message(self):
        return SimpleNamespace(stop_reason=self.stop_reason)


class FakeClient:
    """Matches the parts of AsyncAnthropic that answer.py uses."""

    def __init__(self, events=(), rewrite="rewritten question", stop_reason="end_turn", error=None):
        self.stream_calls, self.create_calls = [], []
        self.events, self.rewrite, self.stop_reason, self.error = list(events), rewrite, stop_reason, error
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._stream, create=self._create))

    def _stream(self, **kwargs):
        self.stream_calls.append(kwargs)
        return FakeStream(self.events, self.stop_reason, self.error)

    async def _create(self, **kwargs):
        self.create_calls.append(kwargs)
        return SimpleNamespace(
            stop_reason=self.stop_reason,
            content=[
                SimpleNamespace(type="thinking", thinking=""),
                SimpleNamespace(type="text", text=self.rewrite),
            ],
        )


def text_event(text):
    return SimpleNamespace(type="text", text=text)


def citation_event(document_index, cited_text="quoted words"):
    return SimpleNamespace(
        type="citation",
        citation=SimpleNamespace(
            type="content_block_location", document_index=document_index, cited_text=cited_text
        ),
    )
