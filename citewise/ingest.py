from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

from pypdf import PdfReader

MAX_BYTES = 25 * 1024 * 1024
ALLOWED_SUFFIXES = {".pdf", ".txt", ".md"}


class IngestError(ValueError):
    """The file can't be indexed. The message is safe to show the user."""


class FileTooLarge(IngestError):
    pass


@dataclass(frozen=True)
class Page:
    number: int
    text: str


def _read_pdf(data: bytes) -> list[Page]:
    # pypdf raises many exception types on malformed files, and uploads are untrusted.
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise IngestError("Could not read this PDF because it is password protected.")
        return [
            Page(number, (page.extract_text() or "").replace("\x00", ""))
            for number, page in enumerate(reader.pages, start=1)
        ]
    except IngestError:
        raise
    except Exception as error:
        raise IngestError("Could not read this PDF. The file may be damaged.") from error


def read_pages(filename: str, data: bytes) -> list[Page]:
    suffix = Path(filename).suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        raise IngestError("Unsupported file type. Upload a PDF, TXT or Markdown file.")
    if len(data) > MAX_BYTES:
        raise FileTooLarge("This file is over the 25 MB limit.")

    if suffix == ".pdf":
        pages = _read_pdf(data)
    else:
        pages = [Page(1, data.decode("utf-8", errors="replace"))]

    pages = [page for page in pages if page.text.strip()]
    if not pages:
        raise IngestError("No text found in this file. Scanned PDFs aren't supported.")
    return pages
