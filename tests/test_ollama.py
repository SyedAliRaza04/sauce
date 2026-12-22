import asyncio
import json

import httpx
import pytest

from citewise.answer import answer_question
from citewise.chunking import Chunk
from citewise.config import OLLAMA_DEFAULT_MODEL, Settings

SETTINGS = Settings(provider="ollama", model="qwen2.5:7b-instruct", min_similarity=0.0)


def ollama(tokens=(), status=200, rewrite="rewritten question", requests=None, error=None):
    """A fake Ollama server: streams the tokens as NDJSON, like POST /api/chat."""
    def handler(request):
        body = json.loads(request.content)
        if requests is not None:
            requests.append(body)
        if error:
            raise error
        if status != 200:
            return httpx.Response(status, json={"error": "model not found"})
        if not body["stream"]:
            return httpx.Response(200, json={"message": {"content": rewrite}, "done": True})
        lines = [json.dumps({"message": {"content": t}, "done": False}) for t in tokens]
        lines.append(json.dumps({"message": {"content": ""}, "done": True, "done_reason": "stop"}))
        return httpx.Response(200, content="\n".join(lines).encode())
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://ollama")


def run(client, store, embedder, question="how old must the president be", history=()):
    async def collect():
        return [e async for e in answer_question(client, store, embedder, SETTINGS, question, list(history))]
    return asyncio.run(collect())


@pytest.fixture
def two_docs(store, embedder):
    texts = ["the president must be thirty five years old", "a senator must be thirty years old"]
    store.add_document("constitution.pdf", 2, [Chunk(4, texts[0]), Chunk(2, texts[1])], embedder.embed_passages(texts))


def test_markers_split_across_tokens_become_citations(store, embedder, two_docs):
    events = run(ollama(["At least 35 [S", "1]. Senators: 30 [S2", "]."]), store, embedder)
    text = "".join(e["text"] for e in events if e["type"] == "text")
    citations = [e["citation"] for e in events if e["type"] == "citation"]
    assert text == "At least 35 . Senators: 30 ."
    assert {c["page"] for c in citations} == {4, 2}
    assert all(c["filename"] == "constitution.pdf" and c["quote"] for c in citations)
    assert events[-1] == {"type": "done"}


def test_grouped_and_out_of_range_markers(store, embedder, two_docs):
    events = run(ollama(["Both ages [S1, S2] and nothing else [S9]."]), store, embedder)
    assert len([e for e in events if e["type"] == "citation"]) == 2
    assert "[S9]" not in "".join(e.get("text", "") for e in events)


def test_back_to_back_repeats_show_one_chip(store, embedder, two_docs):
    events = run(ollama(["Thirty-five [S1][s1]. Also [S1", ", S1]. Again later [S1]."]), store, embedder)
    assert len([e for e in events if e["type"] == "citation"]) == 3


def test_the_documents_own_numbers_stay_text(store, embedder, two_docs):
    events = run(ollama(["Verse [18] says so [S1]. See [the table]."]), store, embedder)
    assert "".join(e.get("text", "") for e in events) == "Verse [18] says so . See [the table]."
    assert len([e for e in events if e["type"] == "citation"]) == 1


def test_request_numbers_passages_and_uses_the_model(store, embedder, two_docs):
    seen = []
    run(ollama(["ok"], requests=seen), store, embedder)
    [body] = seen
    assert body["model"] == "qwen2.5:7b-instruct"
    assert body["stream"] is True
    assert body["keep_alive"] == "30m"
    assert "square brackets" in body["messages"][0]["content"]
    user = body["messages"][-1]["content"]
    assert "[S1] (constitution.pdf, page" in user and "[S2] (constitution.pdf, page" in user
    assert "Question: how old must the president be" in user and user.endswith("like [S1].")


def test_follow_up_is_rewritten_without_streaming(store, embedder, two_docs):
    seen = []
    history = [{"role": "user", "content": "tell me about the president"}, {"role": "assistant", "content": "Sure."}]
    run(ollama(["ok"], requests=seen), store, embedder, question="and a senator?", history=history)
    assert [b["stream"] for b in seen] == [False, True]


def test_missing_model_says_how_to_pull_it(store, embedder, two_docs):
    events = run(ollama(status=404), store, embedder)
    assert events[-1]["type"] == "error"
    assert "ollama pull qwen2.5:7b-instruct" in events[-1]["message"]


def test_ollama_not_running(store, embedder, two_docs):
    events = run(ollama(error=httpx.ConnectError("refused")), store, embedder)
    assert events[-1]["type"] == "error"
    assert "Could not reach Ollama" in events[-1]["message"]


def test_settings_pick_the_local_model_for_ollama(monkeypatch):
    monkeypatch.setenv("CITEWISE_PROVIDER", "Ollama")
    monkeypatch.delenv("CITEWISE_MODEL", raising=False)
    settings = Settings.from_env()
    assert (settings.provider, settings.model) == ("ollama", OLLAMA_DEFAULT_MODEL)
    monkeypatch.setenv("CITEWISE_MODEL", "llama3.1:latest")
    assert Settings.from_env().model == "llama3.1:latest"
