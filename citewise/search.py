from collections import defaultdict
from dataclasses import dataclass

from citewise.store import Store, StoredChunk


@dataclass(frozen=True)
class SearchResult:
    hits: list[StoredChunk]
    best_similarity: float
    keyword_matches: int


def rank_fusion(rankings: list[list[int]], k: int = 60) -> list[int]:
    """Reciprocal rank fusion: score each item by 1 / (k + rank) across all rankings."""
    scores: dict[int, float] = defaultdict(float)
    for ranking in rankings:
        for rank, item in enumerate(ranking, start=1):
            scores[item] += 1 / (k + rank)
    return sorted(scores, key=scores.__getitem__, reverse=True)


def search(
    store: Store, embedder, query: str, min_similarity: float, limit: int = 8, candidates: int = 30
) -> SearchResult:
    keyword_ids = store.keyword_search(query, candidates)
    vector_hits = store.vector_search(embedder.embed_query(query), candidates)
    best_similarity = vector_hits[0][1] if vector_hits else 0.0

    if not keyword_ids and best_similarity < min_similarity:
        return SearchResult([], best_similarity, 0)

    merged = rank_fusion([keyword_ids, [chunk_id for chunk_id, _ in vector_hits]])
    return SearchResult(store.get_chunks(merged[:limit]), best_similarity, len(keyword_ids))
