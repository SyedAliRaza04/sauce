"""Downloads public-domain texts and writes them as PDFs. Run once: python -m evals.build_docs"""

import textwrap
import urllib.request
from pathlib import Path

from evals.pdf import make_pdf

DOCS = Path(__file__).parent / "docs"
SOURCES = {
    "constitution.pdf": "https://www.gutenberg.org/cache/epub/5/pg5.txt",
    "art_of_war.pdf": "https://www.gutenberg.org/cache/epub/132/pg132.txt",
}
LINES_PER_PAGE = 50
WIDTH = 90


def body_of(text: str) -> str:
    start = text.index("\n", text.index("*** START OF")) + 1
    return text[start : text.index("*** END OF")]


def paginate(text: str) -> list[str]:
    # The PDF writer uses Latin-1, so convert curly quotes and dashes rather than lose them.
    text = text.translate(str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"', "—": "--"}))
    lines: list[str] = []
    for paragraph in text.replace("\r\n", "\n").split("\n\n"):
        joined = " ".join(paragraph.split())
        if joined:
            lines += textwrap.wrap(joined, WIDTH) + [""]
    return ["\n".join(lines[i : i + LINES_PER_PAGE]) for i in range(0, len(lines), LINES_PER_PAGE)]


def main() -> None:
    DOCS.mkdir(exist_ok=True)
    for name, url in SOURCES.items():
        request = urllib.request.Request(url, headers={"User-Agent": "citewise-sample-builder"})
        with urllib.request.urlopen(request, timeout=60) as response:
            text = response.read().decode("utf-8-sig")
        pages = paginate(body_of(text))
        (DOCS / name).write_bytes(make_pdf(pages))
        print(f"{name}: {len(pages)} pages")


if __name__ == "__main__":
    main()
