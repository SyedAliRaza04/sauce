from citewise.chunking import Chunk, chunk_pages
from citewise.ingest import Page


def test_short_page_is_one_chunk():
    assert chunk_pages([Page(3, "hello world")]) == [Chunk(3, "hello world")]


def test_chunks_never_span_pages():
    chunks = chunk_pages([Page(1, "first page"), Page(2, "second page")])
    assert chunks == [Chunk(1, "first page"), Chunk(2, "second page")]


def test_splits_on_paragraphs_within_the_limit():
    text = "\n\n".join(["a" * 60, "b" * 60, "c" * 60])
    chunks = chunk_pages([Page(1, text)], max_chars=100, overlap_chars=0)
    assert [c.text for c in chunks] == ["a" * 60, "b" * 60, "c" * 60]


def test_long_paragraph_splits_on_spaces_and_stays_bounded():
    text = " ".join(["word"] * 500)
    chunks = chunk_pages([Page(1, text)], max_chars=100, overlap_chars=20)
    assert len(chunks) > 1
    assert all(len(c.text) <= 122 for c in chunks)
    assert all(not c.text.startswith("ord") for c in chunks)


def test_unbroken_text_still_splits():
    chunks = chunk_pages([Page(1, "x" * 250)], max_chars=100, overlap_chars=0)
    assert [len(c.text) for c in chunks] == [100, 100, 50]


def test_overlap_repeats_the_end_of_the_previous_chunk():
    text = "one two three four five\n\nsix seven eight nine ten"
    chunks = chunk_pages([Page(1, text)], max_chars=30, overlap_chars=10)
    assert chunks[1].text.startswith("four five")


def test_markdown_heading_starts_a_new_chunk_without_overlap():
    text = "intro paragraph\n\n# Heading\n\nbody"
    chunks = chunk_pages([Page(1, text)], max_chars=1000, overlap_chars=50)
    assert [c.text for c in chunks] == ["intro paragraph", "# Heading\n\nbody"]
