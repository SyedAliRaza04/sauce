// Sauce: wires the API to the city. One road, three stops: 1 Ask, 2 Upload, 3 Answers.
// The camera only moves to follow what the user just did, and the current stop is the one lit up.
import { createWorld, reduceMotion } from './world.js';
import {
  buildScenery, buildRoad, createFocusRing, createAskTower, createDepot, createAnswerBuilding, createAnswerLot, sendLight,
  createTower, takeSlot, freeSlot, towerHeight, COLORS, DEPOT, LIBRARY_SIZE,
} from './city.js';
import * as api from './api.js';

const $ = id => document.getElementById(id);
const MAX_TURNS = 6;

let world;
try {
  world = createWorld($('stage'));
} catch (error) {
  $('boot').textContent = 'Sauce needs WebGL. Try a recent version of Chrome, Firefox, Safari or Edge.';
  throw error;
}

// ---------- the city ----------
buildScenery(world);
buildRoad(world);
const ring = createFocusRing(world);
const tower = createAskTower(world, { onClick: () => go('ask') });
const depot = createDepot(world, { onClick: () => $('file').click() });
tower.attachTerminal($('terminal'));
let lot = createAnswerLot(world);

const towers = new Map();    // document id → document building
const answers = [];          // answer buildings, in the order they were asked
const history = [];          // conversation turns sent with follow-ups
let view = 'ask', current = null, selected = null, busy = false, uploads = Promise.resolve(), pendingUploads = 0;

// ---------- small UI helpers ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function toast(message, tone = '') {
  const t = el('div', `toast ${tone}`, message);
  $('toasts').append(t);
  setTimeout(() => t.classList.add('out'), 4500);
  setTimeout(() => t.remove(), 5000);
}

// ---------- navigation: every move goes to one stop, and that stop is the one in focus ----------
function go(name, arg, duration) {
  if (name !== 'doc' && selected !== null) { towers.get(selected)?.select(false); selected = null; }
  if (name === 'answer' && !answers[arg]) {
    if (!answers.length) { toast('Ask a question first. Its answer gets its own building.'); return go('ask'); }
    arg = answers.length - 1;
  }
  view = name;
  if (name === 'answer') current = arg;
  const target = {
    ask: () => tower.view(),
    upload: () => depot.view(),
    answer: () => answers[arg].view(),
    doc: () => towers.get(arg)?.view(),
  }[name]();
  if (!target) return go('ask');

  ring.moveTo(...{
    ask: [0, COLORS.ask],
    upload: [DEPOT.x, COLORS.upload],
    answer: [answers[arg]?.windowPoint.x ?? 0, COLORS.answer],
    doc: [DEPOT.x, COLORS.upload],
  }[name]);
  $('terminal').classList.toggle('dim', name !== 'ask');
  depot.setFocus(name === 'upload');
  answers.forEach((a, i) => a.setFocus(name === 'answer' && i === arg));
  const step = name === 'doc' ? 'upload' : name;
  document.querySelectorAll('[data-step]').forEach(b => b.setAttribute('aria-current', String(b.dataset.step === step)));

  const flight = world.flyTo(target.pos, target.look, duration);
  if (name === 'ask') flight.then(() => { if (view === 'ask' && towers.size) $('question').focus({ preventScroll: true }); });
  return flight;
}

function selectTower(id) {
  if (selected !== null && selected !== id) towers.get(selected)?.select(false);
  selected = id;
  towers.get(id).select(true);
  go('doc', id);
}

// ---------- documents: each one is a building in the library district ----------
function refreshDocs() {
  const empty = towers.size === 0;
  $('doc-count').textContent = towers.size;
  $('terminal').classList.toggle('empty', empty);
  $('question').disabled = empty;
  $('ask-btn').disabled = empty || busy;
  const list = $('docs-list');
  list.replaceChildren();
  if (empty) list.append(el('p', 'menu-empty', 'No documents yet.'));
  for (const [id, t] of towers) {
    const b = el('button', 'menu-item', t.doc.filename);
    b.type = 'button';
    b.addEventListener('click', () => { $('docs-menu').open = false; selectTower(id); });
    list.append(b);
  }
  if (!pendingUploads) depot.say(empty ? 'Drop a document to build your first building.' : '');
}

function addTower(doc, slot) {
  const t = createTower(world, doc, slot.position, {
    onSelect: selectTower,
    onClose: () => go('upload'),
    onDemolish: demolish,
  });
  t.slot = slot.index;
  towers.set(doc.id, t);
  refreshDocs();
  return t;
}

async function demolish(id) {
  const t = towers.get(id);
  if (!t) return;
  try {
    await api.deleteDocument(id);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  towers.delete(id);
  selected = null;
  await t.demolish();
  freeSlot(t.slot);
  refreshDocs();
  toast(`Demolished ${t.doc.filename}`);
  if (view === 'doc') go('upload');
}

async function upload(file) {
  pendingUploads++;
  const wasEmpty = towers.size === 0;
  go('upload');
  const crate = depot.startCrate(file.name);
  try {
    // Keep the crate on the pad long enough to read, even when indexing is instant.
    const [doc] = await Promise.all([api.uploadDocument(file), new Promise(r => setTimeout(r, reduceMotion ? 0 : 1300))]);
    const slot = takeSlot();
    if (!slot) {
      await crate.reject(`Indexed, but the library is full (${LIBRARY_SIZE} buildings). Demolish one to see it.`);
      return;
    }
    const t = addTower(doc, slot);
    t.group.scale.y = .01;
    await crate.deliver(slot.position, towerHeight(doc.page_count));
    await t.build();
    toast(`Built a building for ${doc.filename}`);
    // The first document unlocks asking, so lead the user straight to the next step.
    if (wasEmpty && pendingUploads === 1) { toast('Now ask a question about it.'); go('ask'); }
  } catch (error) {
    await crate.reject(error.message);
    toast(error.message, 'error');
  } finally {
    pendingUploads--;
    refreshDocs();
  }
}
function queueUploads(files) {
  for (const file of files) uploads = uploads.then(() => upload(file));
}
$('file').addEventListener('change', event => {
  queueUploads([...event.target.files]);
  event.target.value = '';
});

// Drag a file anywhere: the camera goes to the Upload depot and its door lights up.
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (dragDepth++ === 0) { depot.highlight(true); if (view !== 'upload') go('upload'); }
});
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', e => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) { dragDepth = 0; depot.highlight(false); }
});
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  depot.highlight(false);
  queueUploads([...e.dataTransfer.files]);
});

// ---------- answers: each question builds its own building on Answer Avenue ----------
function makePanel(question) {
  const root = $('answer-template').content.firstElementChild.cloneNode(true);
  const q = root.querySelector('.board-q'), a = root.querySelector('.board-a');
  const sources = root.querySelector('.board-sources'), status = root.querySelector('.board-status');
  q.textContent = question;
  const numbers = new Map();
  let textNode = null;

  function sourceHandlers(node, citation, answerIndex) {
    const t = () => towers.get(citation.document_id);
    node.addEventListener('pointerenter', () => t()?.spotlight(true));
    node.addEventListener('pointerleave', () => t()?.spotlight(false));
    node.addEventListener('focus', () => t()?.spotlight(true));
    node.addEventListener('blur', () => t()?.spotlight(false));
    node.addEventListener('click', () => openSource(citation, answerIndex));
  }
  return {
    root,
    setStatus(text, tone = '') { status.textContent = text; root.dataset.tone = tone; },
    text(chunk) {
      if (!textNode) { textNode = document.createTextNode(''); a.append(textNode); }
      textNode.data += chunk;
      a.scrollTop = a.scrollHeight;
    },
    citation(c, answerIndex) {
      let n = numbers.get(c.chunk_id);
      if (!n) {
        n = numbers.size + 1;
        numbers.set(c.chunk_id, n);
        const s = el('button', 'source', `${n} · ${c.filename} · p. ${c.page}`);
        s.type = 'button';
        s.setAttribute('aria-label', `Source ${n}: ${c.filename}, page ${c.page}. Go to its building.`);
        sourceHandlers(s, c, answerIndex);
        sources.append(s);
      }
      const chip = el('button', 'chip', String(n));
      chip.type = 'button';
      chip.setAttribute('aria-label', `Source ${n}: ${c.filename}, page ${c.page}`);
      sourceHandlers(chip, c, answerIndex);
      a.append(chip);
      textNode = null;
    },
    error(message) {
      a.append(el('p', 'board-error', message));
      root.classList.remove('glitch');
      void root.offsetWidth;
      root.classList.add('glitch');
    },
  };
}

function openSource(citation, answerIndex) {
  const t = towers.get(citation.document_id);
  if (!t) { toast('That document has been demolished.', 'error'); return; }
  t.spotlight(false);
  if (selected !== null && selected !== citation.document_id) towers.get(selected)?.select(false);
  selected = citation.document_id;
  t.showQuote(citation, () => go('answer', answerIndex));
  go('doc', citation.document_id);
}

function addHistoryItem(index, question) {
  const b = el('button', 'menu-item', `${index + 1}. ${question}`);
  b.type = 'button';
  b.addEventListener('click', () => { $('history-menu').open = false; go('answer', index); });
  $('history-list').querySelector('.menu-empty')?.remove();
  $('history-list').prepend(b);
}

async function ask(question) {
  if (busy) return;
  if (!towers.size) { go('upload'); return; }
  busy = true;
  $('ask-btn').disabled = true;

  const index = answers.length;
  lot?.remove();
  lot = null;
  const panel = makePanel(question);
  const building = createAnswerBuilding(world, index, panel.root, { onClick: () => go('answer', index) });
  answers.push(building);
  addHistoryItem(index, question);
  panel.setStatus('SEARCHING YOUR DOCUMENTS…', 'search');

  // The tower fires, a light runs down the road, and the answer building rises to meet it.
  tower.fire();
  tower.setSearching(true);
  towers.forEach(t => t.pulse());
  const travel = reduceMotion ? 0 : Math.min(3.4, 1.6 + index * .3);
  building.build();
  sendLight(world, tower.origin, building, travel);
  go('answer', index, travel + .3);

  let searching = true, reply = '', failure = null;
  const stopSearching = () => {
    if (!searching) return;
    searching = false;
    tower.setSearching(false);
    panel.setStatus('ON AIR', 'live');
  };
  try {
    for await (const event of api.chat(question, history.slice(-MAX_TURNS))) {
      if (event.type === 'text') {
        stopSearching();
        reply += event.text;
        panel.text(event.text);
      } else if (event.type === 'citation') {
        panel.citation(event.citation, index);
        towers.get(event.citation.document_id)?.pulse();
      } else if (event.type === 'error') {
        failure = event.message;
      }
    }
  } catch (error) {
    failure = reply ? 'The connection was lost. The text above is what arrived.' : error.message;
  }
  stopSearching();
  if (failure) {
    panel.error(failure);
    panel.setStatus('SIGNAL LOST', 'error');
  } else {
    panel.setStatus('ANSWER COMPLETE', 'done');
  }
  if (reply) history.push({ role: 'user', content: question }, { role: 'assistant', content: reply });
  busy = false;
  refreshDocs();
}

$('terminal').addEventListener('submit', event => {
  event.preventDefault();
  const question = $('question').value.trim();
  if (!question) return;
  $('question').value = '';
  // The camera leaves the terminal, so let the number keys move between stops again.
  $('question').blur();
  ask(question);
});
$('question').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $('terminal').requestSubmit();
  }
});
$('go-upload').addEventListener('click', () => go('upload'));

// ---------- step bar, menus and keyboard ----------
document.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.step === 'answer') go('answer', current ?? answers.length - 1); else go(b.dataset.step);
}));
document.querySelectorAll('details.menu').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.menu').forEach(o => { if (o !== d) o.open = false; });
}));
addEventListener('keydown', event => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  if (event.key === 'Escape') {
    document.querySelectorAll('details.menu[open]').forEach(d => { d.open = false; });
    if (typing) event.target.blur();
    go('ask');
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === '1' || event.key === '/') { event.preventDefault(); go('ask'); }
  else if (event.key === '2') { event.preventDefault(); go('upload'); }
  else if (event.key === '3') { event.preventDefault(); go('answer', current ?? answers.length - 1); }
});

// ---------- arrival: the camera glides down to the Ask tower while the library builds ----------
world.camera.position.set(10, 40, 70);
go('ask', undefined, 2.6);
(async () => {
  try {
    const docs = await api.listDocuments();
    docs.sort((a, b) => a.id - b.id);
    docs.forEach((doc, i) => {
      const slot = takeSlot();
      if (!slot) return;
      const t = addTower(doc, slot);
      t.group.scale.y = .01;
      setTimeout(() => t.build(), reduceMotion ? 0 : 600 + i * 140);
    });
  } catch (error) {
    toast(`Couldn't load your documents: ${error.message}`, 'error');
  }
  refreshDocs();
  $('boot').classList.add('done');
  setTimeout(() => $('boot').remove(), 800);
})();
