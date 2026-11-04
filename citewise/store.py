import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

import numpy as np

from citewise.chunking import Chunk

SCHEMA = """
CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY,
    filename TEXT NOT NULL,
    page_count INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY,
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    page INTEGER NOT NULL,
    text TEXT NOT NULL,
    embedding BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS chunks_document ON chunks(document_id);
CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(text, tokenize='porter');
"""

STOPWORDS = frozenset(
    "a an and are as at be but by can could did do does for from had has have how i in is it "
    "me my of on or say says should that the their them they this to was we were what when "
    "where which who why will with would you your".split()
)


@dataclass(frozen=True)
class StoredChunk:
    id: int
    document_id: int
    filename: str
    page: int
    text: str


def _fts_query(text: str) -> str:
    # Quoting every term stops user text being parsed as FTS5 query syntax.
    terms = [term for term in re.findall(r"\w+", text.lower()) if term not in STOPWORDS]
    return " OR ".join(f'"{term}"' for term in terms)


class Store:
    def __init__(self, path: str):
        self.path = path
        with self._connection() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(SCHEMA)

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        try:
            with connection:  # commits on success, rolls back on any exception
                yield connection
        finally:
            connection.close()

    def add_document(self, filename: str, page_count: int, chunks: list[Chunk], vectors: np.ndarray) -> int:
        with self._connection() as connection:
            document_id = connection.execute(
                "INSERT INTO documents (filename, page_count) VALUES (?, ?)", (filename, page_count)
            ).lastrowid
            for chunk, vector in zip(chunks, vectors, strict=True):
                chunk_id = connection.execute(
                    "INSERT INTO chunks (document_id, page, text, embedding) VALUES (?, ?, ?, ?)",
                    (document_id, chunk.page, chunk.text, np.asarray(vector, dtype=np.float32).tobytes()),
                ).lastrowid
                connection.execute("INSERT INTO chunks_fts (rowid, text) VALUES (?, ?)", (chunk_id, chunk.text))
        return document_id

    def list_documents(self) -> list[dict]:
        with self._connection() as connection:
            rows = connection.execute(
                "SELECT d.id, d.filename, d.page_count, d.created_at, COUNT(c.id) AS chunk_count "
                "FROM documents d LEFT JOIN chunks c ON c.document_id = d.id "
                "GROUP BY d.id ORDER BY d.id DESC"
            ).fetchall()
        return [dict(row) for row in rows]

    def delete_document(self, document_id: int) -> bool:
        with self._connection() as connection:
            connection.execute(
                "DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE document_id = ?)",
                (document_id,),
            )
            return connection.execute("DELETE FROM documents WHERE id = ?", (document_id,)).rowcount > 0

    def keyword_search(self, query: str, limit: int) -> list[int]:
        fts_query = _fts_query(query)
        if not fts_query:
            return []
        with self._connection() as connection:
            rows = connection.execute(
                "SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY bm25(chunks_fts) LIMIT ?",
                (fts_query, limit),
            ).fetchall()
        return [row["rowid"] for row in rows]

    def vector_search(self, vector: np.ndarray, limit: int) -> list[tuple[int, float]]:
        # Limit: exact scan that reads every vector per query. About 8 ms of math at 50k chunks,
        # plus the read. Move to an approximate index if one install holds far more than that.
        with self._connection() as connection:
            rows = connection.execute("SELECT id, embedding FROM chunks").fetchall()
        if not rows:
            return []
        matrix = np.stack([np.frombuffer(row["embedding"], dtype=np.float32) for row in rows])
        scores = matrix @ np.asarray(vector, dtype=np.float32)
        best = np.argsort(-scores)[:limit]
        return [(rows[int(i)]["id"], float(scores[i])) for i in best]

    def get_chunks(self, ids: list[int]) -> list[StoredChunk]:
        if not ids:
            return []
        placeholders = ",".join("?" * len(ids))
        with self._connection() as connection:
            rows = connection.execute(
                "SELECT c.id, c.document_id, d.filename, c.page, c.text "
                f"FROM chunks c JOIN documents d ON d.id = c.document_id WHERE c.id IN ({placeholders})",
                ids,
            ).fetchall()
        by_id = {row["id"]: StoredChunk(**dict(row)) for row in rows}
        return [by_id[i] for i in ids if i in by_id]
