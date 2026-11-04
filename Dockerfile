FROM python:3.12-slim

WORKDIR /app
ENV FASTEMBED_CACHE_PATH=/app/models PYTHONUNBUFFERED=1 CITEWISE_DB=/data/citewise.db

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Include the embedding model in the image, so the first upload doesn't wait for a download.
RUN HF_HUB_DISABLE_XET=1 python -c "from fastembed import TextEmbedding; TextEmbedding('BAAI/bge-small-en-v1.5')"

COPY citewise citewise
COPY web web

RUN useradd --create-home app && mkdir /data && chown -R app /data /app/models
USER app
VOLUME /data

EXPOSE 8000
CMD ["uvicorn", "citewise.api:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
