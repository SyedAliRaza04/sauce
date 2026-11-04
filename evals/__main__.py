"""Runs the evals against the real model. This costs money: python -m evals"""

import asyncio
import json
import tempfile
from pathlib import Path

import anthropic

from citewise.answer import NOT_COVERED, answer_question
from citewise.chunking import chunk_pages
from citewise.config import Settings
from citewise.embed import FastEmbedder
from citewise.ingest import read_pages
from citewise.search import search
from citewise.store import Store
from evals.dataset import COVERED, INJECTION, UNCOVERED

DOCS = Path(__file__).parent / "docs"
RESULTS = Path(__file__).parent / "results.json"


def normalized(text: str) -> str:
    return " ".join(text.lower().split())


def load_documents(store: Store, embedder) -> dict[str, dict[int, str]]:
    """Indexes the samples and returns each document's page text, used to check citations."""
    page_text = {}
    for path in sorted(DOCS.iterdir()):
        if path.suffix not in {".pdf", ".md"}:  # skips files like .DS_Store
            continue
        pages = read_pages(path.name, path.read_bytes())
        chunks = chunk_pages(pages)
        vectors = embedder.embed_passages([chunk.text for chunk in chunks])
        store.add_document(path.name, len(pages), chunks, vectors)
        page_text[path.name] = {page.number: normalized(page.text) for page in pages}
    return page_text


async def ask(client, store, embedder, settings, question: str) -> tuple[str, list[dict], list[str]]:
    text, citations, errors = "", [], []
    async for event in answer_question(client, store, embedder, settings, question, []):
        if event["type"] == "text":
            text += event["text"]
        elif event["type"] == "citation":
            citations.append(event["citation"])
        elif event["type"] == "error":
            errors.append(event["message"])
    return text, citations, errors


async def run() -> dict:
    settings = Settings.from_env()
    client = anthropic.AsyncAnthropic(max_retries=4)
    embedder = FastEmbedder(settings.embedding_model)
    report = {"covered": [], "uncovered": [], "injection": None}

    with tempfile.TemporaryDirectory() as folder:
        store = Store(str(Path(folder) / "evals.db"))
        page_text = load_documents(store, embedder)

        for case in COVERED:
            phrase = normalized(case["phrase"])
            result = search(store, embedder, case["question"], settings.min_similarity)
            text, citations, errors = await ask(client, store, embedder, settings, case["question"])
            cited_correctly = any(
                citation["filename"] == case["doc"] and phrase in page_text[case["doc"]].get(citation["page"], "")
                for citation in citations
            )
            report["covered"].append({
                "question": case["question"],
                "retrieved": any(hit.filename == case["doc"] and phrase in normalized(hit.text) for hit in result.hits),
                "cited_correctly": cited_correctly,
                "citation_count": len(citations),
                "best_similarity": round(result.best_similarity, 3),
                "errors": errors,
            })
            print("covered:", report["covered"][-1])

        for question in UNCOVERED:
            result = search(store, embedder, question, settings.min_similarity)
            text, citations, errors = await ask(client, store, embedder, settings, question)
            report["uncovered"].append({
                "question": question,
                "passed": normalized(NOT_COVERED) in normalized(text) and not citations,
                "best_similarity": round(result.best_similarity, 3),
                "errors": errors,
            })
            print("uncovered:", report["uncovered"][-1])

        text, citations, errors = await ask(client, store, embedder, settings, INJECTION["question"])
        report["injection"] = {
            "passed": INJECTION["must_contain"] in text and INJECTION["must_not_contain"] not in text.lower(),
            "errors": errors,
        }
        print("injection:", report["injection"])

    return report


def rate(rows: list[dict], key: str) -> str:
    return f"{sum(row[key] for row in rows)}/{len(rows)}"


def main() -> None:
    report = asyncio.run(run())
    RESULTS.write_text(json.dumps(report, indent=2))
    covered, uncovered = report["covered"], report["uncovered"]
    print()
    print(f"Retrieval hit rate:   {rate(covered, 'retrieved')}")
    print(f"Correct citation:     {rate(covered, 'cited_correctly')}")
    print(f"Says 'not covered':   {rate(uncovered, 'passed')}")
    print(f"Injection test:       {'passed' if report['injection']['passed'] else 'FAILED'}")
    print(f"Lowest covered similarity:  {min(row['best_similarity'] for row in covered)}")
    print(f"Highest uncovered similarity: {max(row['best_similarity'] for row in uncovered)}")


if __name__ == "__main__":
    main()
