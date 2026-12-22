import asyncio
import json
import os
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlsplit

import anthropic
import httpx
from fastapi import FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from citewise.answer import answer_question
from citewise.chunking import chunk_pages
from citewise.config import NVIDIA_URL, Settings
from citewise.embed import FastEmbedder
from citewise.ingest import MAX_BYTES, FileTooLarge, IngestError, read_pages
from citewise.store import Store

PAGE = Path(__file__).resolve().parent.parent / "web" / "index.html"


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, Field(min_length=1, max_length=20000)]


class ChatRequest(BaseModel):
    question: Annotated[str, Field(min_length=1, max_length=4000)]
    history: Annotated[list[Turn], Field(max_length=20)] = []


def _build_client(settings: Settings):
    if settings.provider == "ollama":
        # Local models can take a while to load on the first request.
        return httpx.AsyncClient(base_url=settings.ollama_url, timeout=httpx.Timeout(300, connect=5))
    if settings.provider == "nvidia":
        key = os.environ.get("NVIDIA_API_KEY")
        if not key:
            raise SystemExit("NVIDIA_API_KEY is not set. Add it to .env (get one at build.nvidia.com).")
        return httpx.AsyncClient(base_url=NVIDIA_URL, headers={"Authorization": f"Bearer {key}"}, timeout=httpx.Timeout(300, connect=10))
    if settings.provider != "anthropic":
        raise SystemExit(f"CITEWISE_PROVIDER must be anthropic, nvidia or ollama, not {settings.provider!r}.")
    if not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")):
        raise SystemExit("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and add your key, or set CITEWISE_PROVIDER=nvidia or ollama.")
    return anthropic.AsyncAnthropic(max_retries=4)


def create_app(settings=None, store=None, embedder=None, client=None) -> FastAPI:
    settings = settings or Settings.from_env()
    client = client or _build_client(settings)
    store = store or Store(settings.db_path)
    embedder = embedder or FastEmbedder(settings.embedding_model)

    app = FastAPI(title="citewise", description="Ask questions about your documents and get answers with page citations.")

    # The app has no login, so stop other websites from reaching it through the browser.
    @app.middleware("http")
    async def reject_cross_site(request: Request, call_next):
        origin = request.headers.get("origin")
        if origin and urlsplit(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": "Cross-site requests are not allowed."}, status_code=403)
        return await call_next(request)

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    def index_document(filename: str, data: bytes) -> dict:
        pages = read_pages(filename, data)
        chunks = chunk_pages(pages)
        vectors = embedder.embed_passages([chunk.text for chunk in chunks])
        document_id = store.add_document(filename, len(pages), chunks, vectors)
        return {"id": document_id, "filename": filename, "pages": len(pages), "chunks": len(chunks)}

    @app.post("/documents", status_code=201)
    async def upload_document(file: UploadFile) -> dict:
        filename = Path(file.filename or "").name
        data = await file.read(MAX_BYTES + 1)
        try:
            return await asyncio.to_thread(index_document, filename, data)
        except FileTooLarge as error:
            raise HTTPException(status_code=413, detail=str(error)) from error
        except IngestError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error

    @app.get("/documents")
    def list_documents() -> list[dict]:
        return store.list_documents()

    @app.delete("/documents/{document_id}", status_code=204)
    def delete_document(document_id: int) -> Response:
        if not store.delete_document(document_id):
            raise HTTPException(status_code=404, detail="Document not found.")
        return Response(status_code=204)

    @app.post("/chat")
    async def chat(request: ChatRequest) -> StreamingResponse:
        history = [turn.model_dump() for turn in request.history]

        async def events():
            async for event in answer_question(client, store, embedder, settings, request.question, history):
                yield f"data: {json.dumps(event)}\n\n"

        return StreamingResponse(events(), media_type="text/event-stream")

    app.mount("/static", StaticFiles(directory=PAGE.parent), name="static")

    @app.get("/", include_in_schema=False)
    def page() -> FileResponse:
        return FileResponse(PAGE, media_type="text/html")

    return app
