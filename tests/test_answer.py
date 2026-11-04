import asyncio
from types import SimpleNamespace

import anthropic
import httpx2 as httpx  # the Anthropic SDK is built on httpx2, not httpx

from citewise.answer import NOT_COVERED, answer_question, citation_from, rewrite_question
from citewise.chunking import Chunk
from citewise.config import Settings
from citewise.store import StoredChunk
from tests.conftest import FakeClient, citation_event, text_event

SETTINGS = Settings(min_similarity=0.0)
HIT = StoredChunk(id=7, document_id=2, filename="a.pdf", page=4, text="apples grow on trees")


def run(client, store, embedder, question="where do apples grow?", history=()):
    async def collect():
        return [
            event
            async for event in answer_question(client, store, embedder, SETTINGS, question, list(history))
        ]

    return asyncio.run(collect())


def add_apples(store, embedder):
    text = "apples grow on trees"
    store.add_document("a.pdf", 1, [Chunk(4, text)], embedder.embed_passages([text]))


def status_error(cls, status):
    request = httpx.Request("POST", "https://example.invalid")
    return cls("failure", response=httpx.Response(status, request=request), body=None)


def test_citation_maps_document_index_to_our_own_page_record():
    citation = citation_event(0, "grow on trees").citation
    assert citation_from(citation, [HIT]) == {
        "chunk_id": 7,
        "document_id": 2,
        "filename": "a.pdf",
        "page": 4,
        "quote": "grow on trees",
    }


def test_citation_with_bad_index_or_other_type_is_dropped():
    assert citation_from(citation_event(5).citation, [HIT]) is None
    assert citation_from(citation_event(-1).citation, [HIT]) is None
    other = SimpleNamespace(type="char_location", document_index=0, cited_text="x")
    assert citation_from(other, [HIT]) is None


def test_streams_text_and_citations_then_done(store, embedder):
    add_apples(store, embedder)
    client = FakeClient(events=[text_event("On trees."), citation_event(0)])
    events = run(client, store, embedder)
    assert events[0] == {"type": "text", "text": "On trees."}
    assert events[1]["type"] == "citation"
    assert events[1]["citation"]["page"] == 4
    assert events[-1] == {"type": "done"}


def test_request_uses_citations_fallbacks_and_explicit_effort(store, embedder):
    add_apples(store, embedder)
    client = FakeClient(events=[text_event("x")])
    run(client, store, embedder)
    [call] = client.stream_calls
    assert call["model"] == "claude-opus-5-5"
    assert call["fallbacks"] == "default"
    assert call["betas"] == ["server-side-fallback-2026-07-01"]
    assert call["output_config"] == {"effort": "medium"}
    assert not {"temperature", "top_p", "top_k", "thinking"} & call.keys()
    [document, question] = call["messages"][-1]["content"]
    assert document["type"] == "document"
    assert document["citations"] == {"enabled": True}
    assert document["title"] == "a.pdf, page 4"
    assert document["source"]["type"] == "content"
    assert document["source"]["content"] == [{"type": "text", "text": "apples grow on trees"}]
    assert question == {"type": "text", "text": "where do apples grow?"}


def test_no_results_skips_the_model(store, embedder):
    client = FakeClient()
    events = run(client, store, embedder)
    assert events == [{"type": "text", "text": NOT_COVERED}, {"type": "done"}]
    assert client.stream_calls == []


def test_follow_up_is_rewritten_for_search_but_answered_as_asked(store, embedder):
    add_apples(store, embedder)
    client = FakeClient(events=[text_event("x")], rewrite="where do apples grow")
    history = [{"role": "user", "content": "tell me about apples"}, {"role": "assistant", "content": "Fruit."}]
    run(client, store, embedder, question="where do they grow?", history=history)
    assert len(client.create_calls) == 1
    call = client.stream_calls[0]
    assert call["messages"][:2] == history
    assert call["messages"][-1]["content"][-1]["text"] == "where do they grow?"


def test_first_question_is_not_rewritten(store, embedder):
    add_apples(store, embedder)
    client = FakeClient(events=[text_event("x")])
    run(client, store, embedder)
    assert client.create_calls == []


def test_history_is_trimmed_and_starts_with_a_user_turn(store, embedder):
    add_apples(store, embedder)
    history = [
        {"role": "user" if i % 2 == 0 else "assistant", "content": f"turn {i}"} for i in range(11)
    ]
    client = FakeClient(events=[text_event("x")])
    run(client, store, embedder, history=history)
    messages = client.stream_calls[0]["messages"]
    assert messages[0]["role"] == "user"
    assert len(messages) <= 7


def test_rewrite_falls_back_to_the_original_question():
    history = [{"role": "user", "content": "hi"}]
    client = FakeClient(rewrite="   ")
    assert asyncio.run(rewrite_question(client, "m", history, "original")) == "original"
    client = FakeClient(rewrite="anything", stop_reason="refusal")
    assert asyncio.run(rewrite_question(client, "m", history, "original")) == "original"


def test_refusal_reports_an_error_and_keeps_received_text(store, embedder):
    add_apples(store, embedder)
    client = FakeClient(events=[text_event("Partial")], stop_reason="refusal")
    events = run(client, store, embedder)
    assert events[0]["text"] == "Partial"
    assert events[-1]["type"] == "error"


def test_truncated_answer_reports_an_error(store, embedder):
    add_apples(store, embedder)
    events = run(FakeClient(events=[text_event("Partial")], stop_reason="max_tokens"), store, embedder)
    assert events[-1]["type"] == "error"
    assert "cut off" in events[-1]["message"]


def test_api_failures_become_safe_messages(store, embedder):
    add_apples(store, embedder)
    request = httpx.Request("POST", "https://example.invalid")
    cases = [
        (status_error(anthropic.AuthenticationError, 401), "API key"),
        (status_error(anthropic.RateLimitError, 429), "busy"),
        (status_error(anthropic.InternalServerError, 500), "service"),
        (anthropic.APIConnectionError(request=request), "connect"),
    ]
    for error, expected in cases:
        events = run(FakeClient(events=[text_event("Partial")], error=error), store, embedder)
        assert events[0]["text"] == "Partial"
        assert events[-1]["type"] == "error"
        assert expected in events[-1]["message"]
