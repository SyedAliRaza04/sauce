import json

import pytest
from fastapi.testclient import TestClient

from citewise.api import create_app
from citewise.config import Settings
from citewise.ingest import MAX_BYTES
from evals.pdf import make_pdf
from tests.conftest import FakeClient, citation_event, text_event


@pytest.fixture
def anthropic_client():
    return FakeClient(events=[text_event("On trees."), citation_event(0, "apples grow")])


@pytest.fixture
def http(store, embedder, anthropic_client):
    app = create_app(Settings(min_similarity=0.0), store, embedder, anthropic_client)
    return TestClient(app, base_url="http://localhost")


def upload(http, name="a.pdf", data=None):
    data = make_pdf(["apples grow on trees", "bananas are yellow"]) if data is None else data
    return http.post("/documents", files={"file": (name, data)})


def sse_events(response):
    return [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]


def test_upload_list_and_delete(http):
    response = upload(http)
    assert response.status_code == 201
    body = response.json()
    assert body["filename"] == "a.pdf"
    assert body["pages"] == 2
    assert body["chunks"] == 2

    [row] = http.get("/documents").json()
    assert row["id"] == body["id"]

    assert http.delete(f"/documents/{body['id']}").status_code == 204
    assert http.get("/documents").json() == []
    assert http.delete(f"/documents/{body['id']}").status_code == 404


def test_upload_rejects_bad_files_with_clear_messages(http):
    wrong_type = upload(http, name="a.exe", data=b"x")
    assert wrong_type.status_code == 400
    assert "Unsupported" in wrong_type.json()["detail"]

    no_text = upload(http, name="scan.pdf", data=make_pdf([""]))
    assert no_text.status_code == 400
    assert "No text found" in no_text.json()["detail"]
    assert http.get("/documents").json() == []


def test_upload_rejects_oversized_files(http):
    assert upload(http, name="a.txt", data=b"x" * (MAX_BYTES + 1)).status_code == 413


def test_upload_drops_any_path_from_the_filename(http):
    assert upload(http, name="../../etc/notes.txt", data=b"hello").json()["filename"] == "notes.txt"


def test_chat_streams_text_and_citations(http):
    upload(http)
    response = http.post("/chat", json={"question": "where do apples grow?", "history": []})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = sse_events(response)
    assert events[0] == {"type": "text", "text": "On trees."}
    assert events[1]["type"] == "citation"
    assert events[1]["citation"]["filename"] == "a.pdf"
    assert events[1]["citation"]["page"] in {1, 2}
    assert events[-1] == {"type": "done"}


@pytest.mark.parametrize(
    "payload",
    [
        {"question": ""},
        {"question": "x" * 4001},
        {"question": "ok", "history": [{"role": "system", "content": "x"}]},
        {"question": "ok", "history": [{"role": "user", "content": ""}]},
        {"question": "ok", "history": [{"role": "user", "content": "x"}] * 21},
    ],
)
def test_chat_validates_input(http, payload):
    assert http.post("/chat", json=payload).status_code == 422


def test_rejects_unknown_hosts(store, embedder, anthropic_client):
    app = create_app(Settings(), store, embedder, anthropic_client)
    assert TestClient(app, base_url="http://evil.example").get("/documents").status_code == 400


def test_rejects_cross_site_requests(http):
    response = http.delete("/documents/1", headers={"Origin": "https://evil.example"})
    assert response.status_code == 403
    assert http.get("/documents", headers={"Origin": "http://localhost"}).status_code == 200


def test_serves_the_page(http):
    response = http.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]


def test_serves_the_page_scripts(http):
    response = http.get("/static/sauce/main.js")
    assert response.status_code == 200
    assert "javascript" in response.headers["content-type"]
    assert http.get("/static/../citewise/config.py").status_code == 404


def test_stops_at_startup_without_credentials(store, embedder, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    with pytest.raises(SystemExit, match="ANTHROPIC_API_KEY"):
        create_app(Settings(), store, embedder)


def test_ollama_needs_no_api_key(store, embedder, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)
    assert create_app(Settings(provider="ollama"), store, embedder)


def test_rejects_an_unknown_provider(store, embedder):
    with pytest.raises(SystemExit, match="CITEWISE_PROVIDER"):
        create_app(Settings(provider="gpt"), store, embedder)
