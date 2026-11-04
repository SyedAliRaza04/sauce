import re
from collections.abc import Iterator
from dataclasses import dataclass

from citewise.ingest import Page


@dataclass(frozen=True)
class Chunk:
    page: int
    text: str


def _pieces(text: str, max_chars: int) -> Iterator[str]:
    for paragraph in re.split(r"\n\s*\n", text):
        paragraph = paragraph.strip()
        while len(paragraph) > max_chars:
            cut = paragraph.rfind(" ", 0, max_chars + 1)
            cut = cut if cut > 0 else max_chars
            yield paragraph[:cut].strip()
            paragraph = paragraph[cut:].strip()
        if paragraph:
            yield paragraph


def _tail(text: str, overlap_chars: int) -> str:
    if overlap_chars <= 0:
        return ""
    tail = text[-overlap_chars:]
    # Start on a whole word. find() returns -1 when there is no space, which keeps the tail.
    return tail[tail.find(" ") + 1 :]


def chunk_pages(pages: list[Page], max_chars: int = 1500, overlap_chars: int = 200) -> list[Chunk]:
    # Limit: a sentence crossing a page break is split, so each chunk has one exact page.
    # Merge across pages and store page ranges if evals show this hurts retrieval.
    chunks: list[Chunk] = []
    for page in pages:
        current = ""
        for piece in _pieces(page.text, max_chars):
            starts_section = piece.startswith("#")
            if current and (starts_section or len(current) + len(piece) + 2 > max_chars):
                chunks.append(Chunk(page.number, current))
                current = "" if starts_section else _tail(current, overlap_chars)
            current = f"{current}\n\n{piece}" if current else piece
        if current:
            chunks.append(Chunk(page.number, current))
    return chunks
