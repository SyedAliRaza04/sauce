from citewise.chunking import Chunk
from citewise.search import rank_fusion, search


def add(store, embedder, texts):
    chunks = [Chunk(page=i + 1, text=text) for i, text in enumerate(texts)]
    store.add_document("a.pdf", len(chunks), chunks, embedder.embed_passages(texts))


def test_rank_fusion_rewards_agreement_between_rankings():
    assert rank_fusion([[1, 2, 3], [3, 2]]) == [3, 2, 1]


def test_rank_fusion_handles_empty_rankings():
    assert rank_fusion([[], []]) == []
    assert rank_fusion([[5], []]) == [5]


def test_finds_relevant_chunk_and_limits_results(store, embedder):
    add(store, embedder, [f"filler text number {i}" for i in range(20)] + ["apples grow on trees"])
    result = search(store, embedder, "where do apples grow", min_similarity=0.0, limit=5)
    assert result.hits[0].text == "apples grow on trees"
    assert len(result.hits) == 5
    assert result.keyword_matches == 1


def test_returns_nothing_when_no_keywords_match_and_similarity_is_low(store, embedder):
    add(store, embedder, ["apples grow on trees"])
    result = search(store, embedder, "quantum zebra", min_similarity=0.5)
    assert result.hits == []
    assert result.keyword_matches == 0
    assert result.best_similarity < 0.5


def test_keyword_match_keeps_results_even_with_low_similarity(store, embedder):
    add(store, embedder, ["apples grow on trees and many other long words appear here"])
    result = search(store, embedder, "apples", min_similarity=0.99)
    assert len(result.hits) == 1


def test_high_similarity_keeps_results_without_keyword_match(store, embedder):
    add(store, embedder, ["the of"])
    result = search(store, embedder, "the of", min_similarity=0.5)
    assert result.keyword_matches == 0
    assert len(result.hits) == 1


def test_empty_store(store, embedder):
    result = search(store, embedder, "anything", min_similarity=0.0)
    assert result.hits == []
    assert result.best_similarity == 0.0
