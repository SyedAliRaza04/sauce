import pytest

from citewise.ingest import MAX_BYTES, FileTooLarge, IngestError, Page, read_pages
from evals.pdf import make_pdf


def test_pdf_keeps_page_numbers():
    pages = read_pages("a.pdf", make_pdf(["alpha text", "beta text"]))
    assert [p.number for p in pages] == [1, 2]
    assert "alpha" in pages[0].text
    assert "beta" in pages[1].text


def test_pdf_skips_blank_pages_but_keeps_real_numbers():
    pages = read_pages("a.pdf", make_pdf(["", "beta text"]))
    assert [p.number for p in pages] == [2]


def test_text_and_markdown_are_one_page():
    assert read_pages("a.txt", b"hello") == [Page(1, "hello")]
    assert read_pages("a.MD", b"# Title") == [Page(1, "# Title")]


@pytest.mark.parametrize("name", ["a.exe", "a", "a.pdf.zip"])
def test_rejects_other_file_types(name):
    with pytest.raises(IngestError, match="Unsupported"):
        read_pages(name, b"data")


def test_rejects_oversized_file():
    with pytest.raises(FileTooLarge):
        read_pages("a.txt", b"x" * (MAX_BYTES + 1))


def test_pdf_without_text_is_an_error():
    with pytest.raises(IngestError, match="No text found"):
        read_pages("scan.pdf", make_pdf([""]))


def test_blank_text_file_is_an_error():
    with pytest.raises(IngestError, match="No text found"):
        read_pages("a.txt", b"   \n ")


def test_corrupt_pdf_is_an_error():
    with pytest.raises(IngestError, match="Could not read"):
        read_pages("a.pdf", b"not a pdf")
