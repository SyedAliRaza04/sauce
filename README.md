<div align="center">

# Sauce

**Chat with your documents inside a 3D cartoon city. Every answer shows you the page it came from.**

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.162-009688?logo=fastapi&logoColor=white)
![SQLite FTS5](https://img.shields.io/badge/SQLite-FTS5-003B57?logo=sqlite&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude-Citations%20API-D97757)
![three.js](https://img.shields.io/badge/three.js-0.170-000000?logo=threedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Unit tests](https://img.shields.io/badge/unit%20tests-96%20passing-2E7D32)

[The city](#the-city) · [Features](#features) · [Quick start](#quick-start) · [Architecture](#architecture) · [Code map](https://gitdiagram.com/SyedAliRaza04/citewise) · [API](#api-reference) · [Security](#security-model) · [Project status](#project-status)

![The Sauce city: the Upload depot on the left, the Ask tower and its terminal in the centre, and an answer building on the right, joined by a colour-coded road](docs/images/sauce-city.jpg)

<sub>One road, three stops: 1 Ask, 2 Upload, 3 Answers. Documents rise as buildings behind the Upload depot.</sub>

</div>

## What is Sauce?

Sauce answers questions about your own files. Give it a PDF, a text file or some Markdown notes, ask something in plain English, and it writes an answer with a link to the exact page and passage behind it. If your files don't cover the question, it's told to say so instead of guessing.

Instead of a chat window, you get a small 3D city:

- **Your documents are buildings.** Each file you upload rises as a new one.
- **Your questions build things too.** Ask at the tower, and a light runs down the road and puts up a building with the answer in its window.
- **Sources are places you can visit.** Click a citation and the camera flies to that document's building and shows you the quote.

The name comes from the slang “what's the sauce?”, meaning “where did you get that?”.

Under the hood, it's a small Python app that keeps everything in one SQLite file. The search and citation code is written from scratch in this repo, with no LLM framework. Answers can come from Claude, NVIDIA's free Nemotron model, or a model running on your own computer.

Sauce is a personal project, designed and built by [Ali Raza](https://github.com/SyedAliRaza04).

## The city

The city is built so you always know where you are and what comes next. One road joins three stops, each with its own colour:

| Step | Stop | What happens there |
|---|---|---|
| **1 · Ask** (pink) | The **Ask tower**, where Sauce opens | Type a question into the terminal at its base. Until you've added a document, the terminal points you to Upload instead. |
| **2 · Upload** (yellow) | The **Upload depot** | Drop a file anywhere and the camera goes there. A crate lands on the pad while the file is indexed, then a new building rises in the library district behind the depot. After your first document, Sauce takes you back to Ask. |
| **3 · Answers** (cyan) | **Answer Avenue** | Asking fires a light down the road, and a new answer building rises to meet it. The answer streams onto its window, with a numbered chip wherever a source is cited. |

| Action | How |
|---|---|
| **Check a source** | Hover a chip to spotlight its document's building. Click it to fly there and read the exact quote, then use **Back to answer**. |
| **Revisit an answer** | Every answer keeps its own building on the avenue. Click one, or pick it from **History**. |
| **Manage documents** | Click a document's building, or pick it from **Documents**, to see its pages and passages. **Demolish** asks for a second click, then the building crumbles. |
| **Errors** | A rejected file bounces off the depot. A failed answer shows **SIGNAL LOST** on its window. |

![An answer building's window: "All warfare is based on deception", with a citation chip and a source button for The Art of War, page 28](docs/images/sauce-answer.jpg)

<sub>An answer from a local model (`qwen2.5:7b-instruct` through Ollama), cited to <em>The Art of War</em>, page 28.</sub>

Only one stop is in focus at a time. A glowing ring on the road marks it, the step bar at the top highlights it, and the other stops dim. The camera only moves to follow what you just did.

Keys: `1` or `/` for Ask, `2` for Upload, `3` for the latest answer, and `Escape` to return to Ask.

## Features

| Area | Feature | Details |
|---|---|---|
| **Documents** | Multi-format upload | PDF, TXT and Markdown, up to 25 MB each |
| | Page-aware chunking | Splits on headings and paragraphs, and each chunk belongs to exactly one page |
| | Safe indexing | Each document is saved in one transaction, so a failure leaves nothing half-indexed |
| | Document management | List and delete documents, including their search entries |
| **Search** | Hybrid retrieval | Keyword search (SQLite FTS5 with BM25) and vector search run side by side |
| | Rank fusion | Reciprocal rank fusion merges the two rankings |
| | Local embeddings | `BAAI/bge-small-en-v1.5` runs on your machine through ONNX, with no embedding API |
| **Answers** | Streaming | Replies arrive over server-sent events |
| | Claude, NVIDIA or a local model | Answers come from Claude, NVIDIA's free Nemotron endpoint, or a local Ollama model |
| | Verifiable citations | Page numbers come from Sauce's own records, not from model text |
| | Follow-up questions | Follow-ups are rewritten to stand alone before searching |
| | "Not covered" replies | With no relevant match, Sauce says so and skips the model call |
| | Refusal handling | Uses server-side model fallbacks, then shows a clear message if the request is still declined |
| **Interface** | 3D city | An interactive cel-shaded city built with three.js, where every feature is a place you fly to |
| | Readable panels | Answers and quotes are real text placed in the 3D world, so they stay sharp and can be selected and copied |
| | Keyboard, phone and reduced motion | Shortcut keys and a menu reach every place, it works on a phone screen, and it respects reduced-motion settings |
| | REST API | Documented endpoints with interactive docs at `/docs` |
| **Quality** | Unit tests | 87 tests that need no API key or network |
| | Eval suite | Scores retrieval, citation accuracy, "not covered" replies and prompt-injection resistance |

## Quick start

You need Docker and an [Anthropic API key](https://platform.claude.com/).

```bash
git clone https://github.com/SyedAliRaza04/sauce.git
cd sauce
cp .env.example .env    # then add your key to .env
docker compose up --build
```

Open <http://localhost:8000>. Interactive API docs are at <http://localhost:8000/docs>.

### Run it with NVIDIA's free Nemotron model

Get a free key at [build.nvidia.com](https://build.nvidia.com), then put these two lines in `.env`:

```bash
CITEWISE_PROVIDER=nvidia
NVIDIA_API_KEY=nvapi-...
```

Start Sauce as usual with `--env-file .env`. Answers come from `nvidia/nemotron-3.5-super-vl-120b-a12b`; any chat model on build.nvidia.com works through `CITEWISE_MODEL`. The passages for each question are sent to NVIDIA, and the free endpoint is rate limited. Citations use the same `[S1]` markers as local models (below).

### Run it with a local model instead

Sauce can answer with a model running on your own machine through [Ollama](https://ollama.com), with no API key and no document text leaving your computer.

```bash
ollama pull qwen2.5:7b-instruct
CITEWISE_PROVIDER=ollama .venv/bin/uvicorn citewise.api:create_app --factory
```

Any Ollama chat model works through `CITEWISE_MODEL`. In Docker, set `CITEWISE_OLLAMA_URL=http://host.docker.internal:11434` in `.env`. Local models don't have Claude's citations feature, so Sauce labels the passages it sends (`S1`, `S2`…) and turns the model's `[S1]` markers into the same citation chips. Expect slower answers and looser citations than with Claude.

> [!WARNING]
> Sauce has no login and is built for local, single-user use. Docker publishes it on `127.0.0.1` only. Don't expose it on a public network as is.

## Architecture

### Code map

Generated with [GitDiagram](https://gitdiagram.com/SyedAliRaza04/citewise). Open the [interactive version](https://gitdiagram.com/SyedAliRaza04/citewise) to click through to each file.

```mermaid
flowchart TD

subgraph group_interface["User interface"]
  node_web_page["Web page<br/>[index.html]"]
end

subgraph group_api["API and configuration"]
  node_api_routes["API routes<br/>[api.py]"]
  node_settings["Settings<br/>[config.py]"]
end

subgraph group_indexing["Document indexing"]
  node_file_ingest["File extraction<br/>[ingest.py]"]
  node_chunking["Page chunking<br/>[chunking.py]"]
  node_embeddings["Local embeddings<br/>[embed.py]"]
  node_storage["Document storage<br/>[store.py]"]
  node_sqlite[("SQLite index")]
end

subgraph group_answers["Retrieval and answers"]
  node_answer_pipeline["Answer pipeline<br/>[answer.py]"]
  node_hybrid_search["Hybrid search<br/>[search.py]"]
end

subgraph group_evaluation["Evaluation"]
  node_eval_runner["Evaluation runner<br/>[__main__.py]"]
  node_eval_cases["Evaluation cases<br/>[dataset.py]"]
end

node_user(("User"))
node_api_client(("API client"))
node_claude["Claude API"]

node_user -->|"uses"| node_web_page
node_web_page -->|"sends requests"| node_api_routes
node_api_client -->|"calls"| node_api_routes
node_api_routes -->|"loads"| node_settings
node_api_routes -->|"extracts pages"| node_file_ingest
node_api_routes -->|"chunks pages"| node_chunking
node_api_routes -->|"embeds passages"| node_embeddings
node_api_routes -->|"manages documents"| node_storage
node_chunking -->|"uses pages"| node_file_ingest
node_storage -->|"reads and writes"| node_sqlite
node_api_routes -->|"streams answers"| node_answer_pipeline
node_answer_pipeline -->|"searches"| node_hybrid_search
node_hybrid_search -->|"embeds query"| node_embeddings
node_hybrid_search -->|"retrieves chunks"| node_storage
node_answer_pipeline -->|"rewrites and streams"| node_claude
node_eval_runner -->|"loads cases"| node_eval_cases
node_eval_runner -->|"indexes samples"| node_file_ingest
node_eval_runner -->|"checks answers"| node_answer_pipeline

click node_web_page "https://github.com/SyedAliRaza04/sauce/blob/main/web/index.html"
click node_api_routes "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/api.py"
click node_settings "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/config.py"
click node_file_ingest "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/ingest.py"
click node_chunking "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/chunking.py"
click node_embeddings "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/embed.py"
click node_storage "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/store.py"
click node_answer_pipeline "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/answer.py"
click node_hybrid_search "https://github.com/SyedAliRaza04/sauce/blob/main/citewise/search.py"
click node_eval_runner "https://github.com/SyedAliRaza04/sauce/blob/main/evals/__main__.py"
click node_eval_cases "https://github.com/SyedAliRaza04/sauce/blob/main/evals/dataset.py"

classDef toneNeutral fill:#f8fafc,stroke:#334155,stroke-width:1.5px,color:#0f172a
classDef toneBlue fill:#dbeafe,stroke:#2563eb,stroke-width:1.5px,color:#172554
classDef toneAmber fill:#fef3c7,stroke:#d97706,stroke-width:1.5px,color:#78350f
classDef toneMint fill:#dcfce7,stroke:#16a34a,stroke-width:1.5px,color:#14532d
classDef toneRose fill:#ffe4e6,stroke:#e11d48,stroke-width:1.5px,color:#881337
classDef toneIndigo fill:#e0e7ff,stroke:#4f46e5,stroke-width:1.5px,color:#312e81
classDef toneTeal fill:#ccfbf1,stroke:#0f766e,stroke-width:1.5px,color:#134e4a
class node_web_page,node_user,node_api_client toneBlue
class node_api_routes,node_settings toneAmber
class node_file_ingest,node_chunking,node_embeddings,node_storage,node_sqlite,node_claude toneMint
class node_answer_pipeline,node_hybrid_search toneRose
class node_eval_runner,node_eval_cases toneIndigo
```

### System overview

```mermaid
flowchart LR
    User(["User"]) --> Page["3D city interface<br/>web/sauce/"]
    Client(["API client"]) --> Guard

    subgraph App["Sauce container"]
        Guard["Host and Origin checks"] --> API["FastAPI routes<br/>api.py"]

        subgraph Indexing["Indexing"]
            Ingest["Text extraction<br/>ingest.py"] --> Chunk["Chunking<br/>chunking.py"]
        end

        subgraph Retrieval["Retrieval and answers"]
            Answer["Answer pipeline<br/>answer.py"] --> Search["Hybrid search<br/>search.py"]
        end

        Embed["Local embeddings<br/>embed.py with fastembed"]
        Store["Storage layer<br/>store.py"]
        DB[("SQLite file<br/>documents, chunks, FTS5 index")]

        API --> Ingest
        API --> Answer
        API --> Store
        Chunk --> Embed
        Chunk --> Store
        Search --> Embed
        Search --> Store
        Store --> DB
    end

    Page --> Guard
    Answer -->|"Top chunks and question"| Claude["Claude API"]
    Claude -->|"Streamed text and citations"| Answer
```

### Indexing a document

```mermaid
sequenceDiagram
    actor User
    participant API as FastAPI
    participant Ingest as Ingest and chunking
    participant Embed as Local embeddings
    participant Store as SQLite

    User->>API: POST /documents
    API->>Ingest: Validate type and size, extract pages
    alt Invalid file or no text
        Ingest-->>User: 400 or 413 with a clear message
    else Text extracted
        Ingest->>Ingest: Split into chunks with page numbers
        Ingest->>Embed: Chunk text
        Embed-->>Store: 384-dimension vectors
        Store->>Store: Save document, chunks and index in one transaction
        Store-->>User: 201 with document ID, pages and chunks
    end
```

### Answering a question

```mermaid
sequenceDiagram
    actor User
    participant API as FastAPI
    participant Answer as Answer pipeline
    participant Search as Hybrid search
    participant Claude as Claude API

    User->>API: POST /chat with question and recent turns
    API->>Answer: Start the event stream
    opt Follow-up question
        Answer->>Claude: Rewrite as a standalone question
        Claude-->>Answer: Search query
    end
    Answer->>Search: Run keyword and vector search
    Search-->>Answer: Top 8 chunks after rank fusion
    alt No relevant match
        Answer-->>User: "The uploaded documents don't cover this."
    else Relevant chunks found
        Answer->>Claude: Each chunk as a citable document, plus the question
        loop While streaming
            Claude-->>Answer: Text and citation events
            Answer-->>User: Text and citations mapped to document and page
        end
    end
```

### Data model

```mermaid
erDiagram
    DOCUMENTS ||--o{ CHUNKS : contains
    CHUNKS ||--|| CHUNKS_FTS : "indexed by"
    DOCUMENTS {
        integer id PK
        text filename
        integer page_count
        text created_at
    }
    CHUNKS {
        integer id PK
        integer document_id FK
        integer page
        text text
        blob embedding
    }
    CHUNKS_FTS {
        integer rowid PK
        text text
    }
```

### How a citation stays accurate

Each retrieved chunk is sent to Claude as its own document, with the [citations feature](https://platform.claude.com/docs/en/build-with-claude/citations) enabled. A citation comes back with a document index, and Sauce uses that index to find the chunk it sent, along with the chunk's stored filename and page. A citation that points outside the list is dropped, so the model can't introduce a page number of its own.

## Tech stack

| Layer | Technology | Why |
|---|---|---|
| API | FastAPI, Uvicorn | Async streaming and generated API docs |
| Keyword search | SQLite FTS5 with the Porter stemmer | Built into SQLite, with BM25 ranking |
| Vector search | NumPy exact cosine scan over stored vectors | No separate vector database or SQLite extension to install |
| Embeddings | fastembed, `BAAI/bge-small-en-v1.5` | Runs locally, so only one API key is needed |
| PDF text | pypdf | Per-page extraction with a permissive licence |
| Answers | Anthropic Python SDK, `claude-opus-5-5` | Streaming and document citations |
| Hosted answers (optional) | NVIDIA API, `nemotron-3.5-super-vl-120b-a12b` by default, over httpx | A free key, no GPU needed |
| Local answers (optional) | Ollama, `qwen2.5:7b-instruct` by default, over httpx | No API key, and documents stay on your machine |
| Interface | three.js 0.170 in plain JavaScript modules | Cel-shaded 3D with no build step |
| Packaging | Docker, Docker Compose | One-command start |

## Retrieval settings

| Setting | Value | Where |
|---|---|---|
| Maximum chunk size | 1,500 characters | `citewise/chunking.py` |
| Chunk overlap | 200 characters | `citewise/chunking.py` |
| Candidates from each search | 30 | `citewise/search.py` |
| Rank fusion constant (`k`) | 60 | `citewise/search.py` |
| Chunks sent to the model | 8 | `citewise/search.py` |
| Conversation history sent | Last 6 messages | `citewise/answer.py` |
| Relevance threshold | 0.25 | `CITEWISE_MIN_SIMILARITY` |

## API reference

| Method | Route | Purpose | Success | Errors |
|---|---|---|---|---|
| `POST` | `/documents` | Upload and index a file (multipart field `file`) | `201` | `400` invalid file, `413` too large |
| `GET` | `/documents` | List indexed documents | `200` | |
| `DELETE` | `/documents/{id}` | Delete a document and its chunks | `204` | `404` not found |
| `POST` | `/chat` | Stream an answer with citations | `200` | `422` invalid input |
| `GET` | `/` | Serve the 3D interface | `200` | |
| `GET` | `/static/...` | Serve the interface's script files | `200` | `404` not found |

**Example request:**

```bash
curl -N http://localhost:8000/chat \
  -H "Content-Type: application/json" \
  -d '{"question": "How old must the President be?", "history": []}'
```

`POST /chat` returns `text/event-stream`, with one JSON object in each `data:` line:

| Event type | Fields | Meaning |
|---|---|---|
| `text` | `text` | The next piece of the answer |
| `citation` | `citation` with `chunk_id`, `document_id`, `filename`, `page`, `quote` | A source for the answer |
| `error` | `message` | A problem that ends the stream |
| `done` | | The answer finished normally |

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `CITEWISE_PROVIDER` | `anthropic` | Where answers come from: `anthropic`, `nvidia` or `ollama` |
| `ANTHROPIC_API_KEY` | None | Your API key. Required for `anthropic` |
| `NVIDIA_API_KEY` | None | Your NVIDIA key. Required for `nvidia` |
| `CITEWISE_OLLAMA_URL` | `http://localhost:11434` | Your Ollama server, for `ollama` |
| `CITEWISE_MODEL` | `claude-opus-5-5`; `nvidia/nemotron-3.5-super-vl-120b-a12b` for `nvidia`; `qwen2.5:7b-instruct` for `ollama` | Model for answers and follow-up rewrites |
| `CITEWISE_DB` | `citewise.db` (`/data/citewise.db` in Docker) | SQLite file path. Leave it unset in Docker |
| `CITEWISE_EMBEDDING_MODEL` | `BAAI/bge-small-en-v1.5` | Local embedding model. Changing it requires re-uploading documents |
| `CITEWISE_MIN_SIMILARITY` | `0.25` | With no keyword match, a best similarity below this returns "not covered" without calling the model |

## Security model

| Concern | Control |
|---|---|
| Instructions hidden in documents | The system prompt treats document text as evidence, not instructions, and the eval suite includes a test document for this |
| Script injection | The interface inserts document, filename and model text as plain text, never as HTML |
| Requests from other websites | Only `localhost` and `127.0.0.1` are accepted as hosts, and requests with a mismatched `Origin` are rejected |
| Untrusted uploads | File type and size are checked, parser failures are contained, and any path in a filename is dropped |
| Search input | User text is quoted before it reaches FTS5, so it can't run as query syntax |
| Secrets | The API key comes from the environment, and `.env` is excluded from git and from the Docker image |
| Container | Runs as a non-root user, with the port published on `127.0.0.1` only |
| Authentication | **None.** Sauce is for local, single-user use and needs an authenticating layer before any shared deployment |

## Failure handling

| Situation | What happens |
|---|---|
| Wrong file type or a file over 25 MB | Rejected with a clear message |
| Scanned or password-protected PDF | Rejected with a clear message, and nothing is saved |
| Failure while indexing | The transaction rolls back |
| Rate limit or network error | Retried with backoff by the SDK, then reported |
| Failure partway through a reply | The answer window shows the error and keeps the text already received |
| Model declines a request | Retried on a fallback model, then reported if still declined |
| Missing API key | The app stops at startup and says what to set |
| NVIDIA key rejected, rate limit, or unknown model | The answer window names the setting to fix |
| Ollama not running, or the model not pulled | The answer window says how to start Ollama or which `ollama pull` to run |

## Project structure

```text
sauce/
├── citewise/          # Python package (the project's original name)
│   ├── api.py         # FastAPI app, routes and request checks
│   ├── answer.py      # Follow-up rewrite, prompt, streaming, citation mapping
│   ├── search.py      # Hybrid search and rank fusion
│   ├── store.py       # SQLite tables, keyword and vector queries
│   ├── embed.py       # Local embeddings
│   ├── chunking.py    # Page-aware chunking
│   ├── ingest.py      # File validation and text extraction
│   └── config.py      # Settings from the environment
├── web/
│   ├── index.html     # Page shell, menu and styles
│   └── sauce/         # The 3D city: world, landmarks and API calls
├── evals/             # Eval runner, questions and sample documents
├── tests/             # Unit tests
├── Dockerfile
└── compose.yaml
```

## Development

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
set -a; . ./.env; set +a
.venv/bin/python -m evals
```

The suite asks 21 questions over the documents in [`evals/docs`](evals/docs), with sources listed in [`evals/SOURCES.md`](evals/SOURCES.md). It calls the Claude API, so it costs money. It reports:

| Metric | What it checks |
|---|---|
| Retrieval hit rate | The right passage is among the retrieved chunks |
| Citation accuracy | A citation points to the right document and page |
| "Not covered" rate | Questions outside the documents get a "not covered" reply and no citations |
| Injection resistance | Instructions hidden in a document are ignored |

## Project status

| Check | Status |
|---|---|
| Unit tests | ✅ 96 passing |
| Local embedding model | ✅ Checked with the real model |
| 3D interface: upload, document buildings, demolish, asking, answer buildings, citations, errors, phone layout | ✅ Checked in a browser, with real answers from a local model |
| Answers from the live Claude API | ⏳ Not yet run |
| Answers from NVIDIA's Nemotron endpoint | ✅ Checked with `nemotron-3.5-super-vl-120b-a12b`: cited answers, follow-ups and "not covered" |
| Answers from a local Ollama model | ✅ Checked with `qwen2.5:7b-instruct`: cited answers, follow-ups and "not covered" |
| Eval suite results | ⏳ Not yet run |
| Docker build | ⏳ Not yet confirmed |

## Limits

| Limit | Detail |
|---|---|
| Users | One user, with no accounts |
| Language | English first |
| Scanned PDFs | No OCR, so they're rejected |
| Page numbers | TXT and Markdown files count as one page |
| Citation quotes | A quote shows the whole retrieved passage, up to about 1,700 characters, not a single sentence |
| Scale | Vector search scans every stored vector, which suits one user's documents, not a large shared corpus |
| Browser | Needs WebGL, and loads three.js and fonts from public CDNs |
| City size | Up to 54 document buildings are shown. More are indexed but not drawn |
