# citewise

Ask questions about your documents and get answers that link every claim to its source page.

Upload a PDF, TXT or Markdown file, ask a question, and click a citation to see the exact passage and page. If the documents don't cover the question, citewise says so instead of guessing.

## Run it

You need Docker and an [Anthropic API key](https://platform.claude.com/).

```bash
cp .env.example .env    # then add your key to .env
docker compose up --build
```

Open <http://localhost:8000>. API docs are at <http://localhost:8000/docs>.

> **Local use only.** citewise has no login. Don't expose it on a public network as is.

## How it works

1. **Upload:** text is extracted per page and split into chunks on headings and paragraphs. Each chunk belongs to exactly one page, is embedded locally with [fastembed](https://github.com/qdrant/fastembed), and is saved to SQLite in a single transaction.
2. **Search:** a follow-up question is first rewritten to stand alone. Keyword search (SQLite FTS5) and vector search then run side by side, and reciprocal rank fusion merges their rankings.
3. **Answer:** Claude answers from the top chunks. Each chunk is sent as its own citable document, so every citation identifies a chunk, and citewise looks up the page in its own records. The model can't invent a page number.

Chunking, search, ranking and citation mapping are written in this repo with no LLM framework.

## Design decisions

- **SQLite instead of a vector database:** one file and one container make it easy to try. Vectors are compared with an exact NumPy scan, which is fast enough for one user.
- **Local embeddings:** you only need one API key, and document text is sent to the model only when it's retrieved to answer a question.
- **Document text is untrusted:** the prompt treats it as evidence, not instructions, and the evals include a prompt-injection test document.

## Limits

- One user, with no accounts.
- English first. The embedding model can be changed with `CITEWISE_EMBEDDING_MODEL`, but changing it requires re-uploading documents.
- No OCR, so scanned PDFs are rejected with a clear message.
- TXT and Markdown files count as one page.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | none, required | Your API key |
| `CITEWISE_MODEL` | `claude-opus-5-5` | Claude model for answers and follow-up rewrites |
| `CITEWISE_DB` | `citewise.db` | SQLite file path |
| `CITEWISE_MIN_SIMILARITY` | see `citewise/config.py` | Below this, with no keyword match, citewise answers "not covered" without calling the model |

## Develop

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest
```

Unit tests use a fake model and need no API key.

To run without Docker:

```bash
.venv/bin/uvicorn citewise.api:create_app --factory --env-file .env
```

## Evaluation

```bash
.venv/bin/python -m evals
```

This calls the Claude API and costs money.
