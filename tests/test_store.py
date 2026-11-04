import sqlite3

import pytest

from citewise.chunking import Chunk


def add(store, embedder, filename, texts):
    chunks = [Chunk(page=i + 1, text=text) for i, text in enumerate(texts)]
    return store.add_document(filename, len(chunks), chunks, embedder.embed_passages(texts))


def test_add_and_list_documents(store, embedder):
    document_id = add(store, embedder, "a.pdf", ["one", "two"])
    [row] = store.list_documents()
    assert row["id"] == document_id
    assert row["filename"] == "a.pdf"
    assert row["page_count"] == 2
    assert row["chunk_count"] == 2
    assert row["created_at"]


def test_failed_add_leaves_nothing_behind(store, embedder):
    chunks = [Chunk(1, "good"), Chunk(2, None)]
    with pytest.raises(sqlite3.IntegrityError):
        store.add_document("a.pdf", 2, chunks, embedder.embed_passages(["good", "bad"]))
    assert store.list_documents() == []
    assert store.keyword_search("good", 5) == []
    assert store.vector_search(embedder.embed_query("good"), 5) == []


def test_keyword_search_ranks_and_ignores_stopwords(store, embedder):
    add(store, embedder, "a.pdf", ["the the the of of", "apples and more apples", "one pear"])
    ids = store.keyword_search("what is the apples", 5)
    assert [c.text for c in store.get_chunks(ids)] == ["apples and more apples"]


def test_keyword_search_handles_fts_syntax_in_user_text(store, embedder):
    add(store, embedder, "a.pdf", ["apples"])
    for query in ['"', "NEAR(", "a:b*", "???"]:
        assert store.keyword_search(query, 5) == []
    assert len(store.keyword_search("apples AND (", 5)) == 1


def test_vector_search_returns_best_first_with_similarity(store, embedder):
    add(store, embedder, "a.pdf", ["red apples", "blue whales"])
    [(best_id, best_score), (_, other_score)] = store.vector_search(embedder.embed_query("blue whales"), 2)
    assert store.get_chunks([best_id])[0].text == "blue whales"
    assert best_score == pytest.approx(1.0)
    assert other_score < best_score


def test_search_on_an_empty_store(store, embedder):
    assert store.keyword_search("apples", 5) == []
    assert store.vector_search(embedder.embed_query("apples"), 5) == []
    assert store.get_chunks([]) == []


def test_get_chunks_keeps_requested_order_and_details(store, embedder):
    document_id = add(store, embedder, "a.pdf", ["first", "second"])
    ids = [hit for hit, _ in store.vector_search(embedder.embed_query("first second"), 2)]
    rows = store.get_chunks(list(reversed(ids)))
    assert [row.id for row in rows] == list(reversed(ids))
    assert all(row.filename == "a.pdf" and row.document_id == document_id for row in rows)
    assert {row.page for row in rows} == {1, 2}


def test_delete_removes_chunks_and_index_entries(store, embedder):
    document_id = add(store, embedder, "a.pdf", ["apples"])
    assert store.delete_document(document_id) is True
    assert store.list_documents() == []
    assert store.keyword_search("apples", 5) == []
    assert store.vector_search(embedder.embed_query("apples"), 5) == []
    assert store.delete_document(document_id) is False
