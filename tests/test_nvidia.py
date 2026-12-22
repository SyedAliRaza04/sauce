import asyncio
import json

import httpx
import pytest

from citewise.answer import answer_question
from citewise.api import create_app
from citewise.chunking import Chunk
from citewise.config import NVIDIA_DEFAULT_MODEL, Settings

SETTINGS = Settings(provider="nvidia", model=NVIDIA_DEFAULT_MODEL, min_similarity=0.0)


def nvidia(tokens=(), status=200, finish="stop", requests=None):
    """A fake NVIDIA endpoint: streams the tokens as OpenAI-style server-sent events."""
    def handler(request):
        body = json.loads(request.content)
        if requests is not None:
            requests.append(body)
        if status != 200:
            return httpx.Response(status, json={"detail": "nope"})
        if not body.get("stream"):
            return httpx.Response(200, json={"choices": [{"message": {"content": "rewritten"}}]})
        events = [{"choices": [{"delta": {"reasoning_content": "hmm"}, "finish_reason": None}]}]
        events += [{"choices": [{"delta": {"content": t}, "finish_reason": None}]} for t in tokens]
        events.append({"choices": [{"delta": {}, "finish_reason": finish}]})
        lines = [f"data: {json.dumps(e)}\n\n" for e in events] + ["data: [DONE]\n\n"]
        return httpx.Response(200, content="".join(lines).encode())
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://nvidia")


def run(client, store, embedder, question="how old must the president be", history=()):
    async def collect():
        return [e async for e in answer_question(client, store, embedder, SETTINGS, question, list(history))]
    return asyncio.run(collect())


@pytest.fixture
def two_docs(store, embedder):
    texts = ["the president must be thirty five years old", "a senator must be thirty years old"]
    store.add_document("constitution.pdf", 2, [Chunk(4, texts[0]), Chunk(2, texts[1])], embedder.embed_passages(texts))


def test_streamed_markers_become_citations_and_reasoning_is_hidden(store, embedder, two_docs):
    seen = []
    events = run(nvidia(["At least 35 [S", "1]. Senators: 30 [S2]."], requests=seen), store, embedder)
    assert "".join(e["text"] for e in events if e["type"] == "text") == "At least 35 . Senators: 30 ."
    assert {e["citation"]["page"] for e in events if e["type"] == "citation"} == {4, 2}
    assert events[-1] == {"type": "done"}
    [body] = seen
    assert body["model"] == NVIDIA_DEFAULT_MODEL and body["stream"] is True
    assert body["chat_template_kwargs"] == {"enable_thinking": False}
    assert "[S1] (constitution.pdf, page" in body["messages"][-1]["content"]


def test_follow_up_is_rewritten_without_streaming(store, embedder, two_docs):
    seen = []
    history = [{"role": "user", "content": "tell me about the president"}, {"role": "assistant", "content": "Sure."}]
    run(nvidia(["ok"], requests=seen), store, embedder, question="and a senator?", history=history)
    assert [b.get("stream", False) for b in seen] == [False, True]
    assert "Question: rewritten" in seen[1]["messages"][-1]["content"]


def test_cut_off_answer_says_so(store, embedder, two_docs):
    events = run(nvidia(["partial"], finish="length"), store, embedder)
    assert events[-1]["type"] == "error" and "cut off" in events[-1]["message"]


@pytest.mark.parametrize("status, words", [(401, "NVIDIA_API_KEY"), (429, "rate limited"), (404, "CITEWISE_MODEL"), (500, "(500)")])
def test_errors_name_the_fix(store, embedder, two_docs, status, words):
    events = run(nvidia(status=status), store, embedder)
    assert events[-1]["type"] == "error" and words in events[-1]["message"]


def test_needs_a_key(store, embedder, monkeypatch):
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    with pytest.raises(SystemExit, match="NVIDIA_API_KEY"):
        create_app(Settings(provider="nvidia"), store, embedder)
    monkeypatch.setenv("NVIDIA_API_KEY", "test-key")
    assert create_app(Settings(provider="nvidia"), store, embedder)


def test_settings_pick_nemotron_for_nvidia(monkeypatch):
    monkeypatch.setenv("CITEWISE_PROVIDER", "nvidia")
    monkeypatch.delenv("CITEWISE_MODEL", raising=False)
    assert Settings.from_env().model == NVIDIA_DEFAULT_MODEL
