// Thin wrappers over the citewise REST API.

async function errorMessage(response) {
  try {
    const { detail } = await response.json();
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return 'That question is empty or too long.';
  } catch { /* not JSON */ }
  return `Request failed (${response.status}).`;
}

export async function listDocuments() {
  const response = await fetch('/documents');
  if (!response.ok) throw new Error(await errorMessage(response));
  return response.json();
}

export async function uploadDocument(file) {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch('/documents', { method: 'POST', body });
  if (!response.ok) throw new Error(await errorMessage(response));
  const doc = await response.json();
  return { id: doc.id, filename: doc.filename, page_count: doc.pages, chunk_count: doc.chunks };
}

export async function deleteDocument(id) {
  const response = await fetch(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await errorMessage(response));
}

// Streams the server-sent events from POST /chat as plain objects.
export async function* chat(question, history) {
  const response = await fetch('/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const frames = buffer.split('\n\n');
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame.startsWith('data: ')) yield JSON.parse(frame.slice(6));
    }
  }
}
