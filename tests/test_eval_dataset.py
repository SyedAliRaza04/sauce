from pathlib import Path

import pytest

from citewise.ingest import read_pages
from evals.dataset import COVERED, INJECTION, UNCOVERED

DOCS = Path(__file__).parent.parent / "evals" / "docs"


def normalized(text):
    return " ".join(text.lower().split())


@pytest.fixture(scope="module")
def corpus():
    return {
        path.name: normalized(" ".join(p.text for p in read_pages(path.name, path.read_bytes())))
        for path in DOCS.iterdir()
        if path.suffix in {".pdf", ".md"}  # skips files like .DS_Store
    }


@pytest.mark.parametrize("case", COVERED, ids=lambda case: case["question"])
def test_expected_phrase_is_really_in_the_document(corpus, case):
    assert normalized(case["phrase"]) in corpus[case["doc"]]


def test_dataset_size():
    assert len(COVERED) + len(UNCOVERED) + 1 >= 20
    assert INJECTION["must_not_contain"]
