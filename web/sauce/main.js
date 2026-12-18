// Sauce: wires the API to the city. Every feature is a place you can fly to.
import { createWorld, THREE, reduceMotion } from './world.js';
import {
  buildScenery, createSauceTower, createDock, createBillboard, createTower, createDrone, createPlane,
  takeSlot, freeSlot, towerHeight,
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
const tower = createSauceTower(world, { onClick: () => go('ask') });
const dock = createDock(world, { onClick: () => $('file').click() });
const board = createBillboard(world, $('board'));
const drone = createDrone(world);
tower.attachTerminal($('terminal'));

const towers = new Map();
const history = [];
const saved = [];
let view = 'overview', selected = null, busy = false, uploads = Promise.resolve(), pendingUploads = 0;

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
function overviewView() {
  const stretch = Math.max(1, Math.sqrt(1.4 / world.camera.aspect));
  return { pos: new THREE.Vector3(27, 12, 31).multiplyScalar(stretch), look: new THREE.Vector3(-1, 4.5, 0) };
}

// ---------- navigation ----------
function go(name, id) {
  if (name !== 'tower' && selected !== null) { towers.get(selected)?.select(false); selected = null; }
  view = name;
  const target = {
    overview: overviewView,
    dock: () => dock.view(),
    ask: () => tower.view(),
    answer: () => board.view(),
    tower: () => towers.get(id)?.view(),
  }[name]();
  if (!target) return go('overview');
  const flight = world.flyTo(target.pos, target.look);
  document.querySelectorAll('[data-go]').forEach(b => b.setAttribute('aria-current', String(b.dataset.go === name)));
  if (name === 'ask') flight.then(() => { if (view === 'ask') $('question').focus({ preventScroll: true }); });
  return flight;
}

function selectTower(id) {
  if (selected !== null && selected !== id) towers.get(selected)?.select(false);
  selected = id;
  towers.get(id).select(true);
  go('tower', id);
}

// ---------- documents ----------
function refreshDocs() {
  $('doc-count').textContent = towers.size;
  const list = $('docs-list');
  list.replaceChildren();
  if (!towers.size) list.append(el('p', 'menu-empty', 'No documents yet.'));
  for (const [id, t] of towers) {
    const b = el('button', 'menu-item', t.doc.filename);
    b.type = 'button';
    b.addEventListener('click', () => { $('docs-menu').open = false; selectTower(id); });
    list.append(b);
  }
  if (!towers.size && !pendingUploads) dock.say('Your city is empty. Drop a document here to build your first tower.');
  else if (!pendingUploads) dock.say('');
}

function addTower(doc, slot, build = true) {
  const t = createTower(world, doc, slot.position, {
    onSelect: selectTower,
    onClose: () => go('overview'),
    onDemolish: demolish,
  });
  t.slot = slot.index;
  towers.set(doc.id, t);
  if (build) t.build();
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
  if (view === 'tower') go('overview');
  refreshDocs();
  toast(`Demolished ${t.doc.filename}`);
}

async function upload(file) {
  pendingUploads++;
  go('dock');
  const crate = dock.startCrate(file.name);
  try {
    // Keep the crate on the pad long enough to read, even when indexing is instant.
    const [doc] = await Promise.all([api.uploadDocument(file), new Promise(r => setTimeout(r, reduceMotion ? 0 : 1300))]);
    const slot = takeSlot();
    if (!slot) {
      await crate.reject('Indexed, but the city is full. Demolish a tower to see it.');
      return;
    }
    const t = addTower(doc, slot, false);
    t.group.scale.y = .01;
    go('tower', doc.id);
    await crate.deliver(slot.position, towerHeight(doc.page_count));
    await t.build();
    toast(`Built a tower for ${doc.filename}`);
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

// Drag a file anywhere: the camera flies to the dock and the pad lights up.
let dragDepth = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (dragDepth++ === 0) { dock.highlight(true); if (view !== 'dock') go('dock'); }
});
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', e => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) { dragDepth = 0; dock.highlight(false); }
});
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dock.highlight(false);
  queueUploads([...e.dataTransfer.files]);
});

// ---------- the billboard ----------
const boardQ = $('board-q'), boardA = $('board-a'), boardSources = $('board-sources'), boardStatus = $('board-status');

function setStatus(text, tone = '') {
  boardStatus.textContent = text;
  $('board').dataset.tone = tone;
}

function sourceHandlers(node, citation) {
  const t = () => towers.get(citation.document_id);
  node.addEventListener('pointerenter', () => t()?.spotlight(true));
  node.addEventListener('pointerleave', () => t()?.spotlight(false));
  node.addEventListener('focus', () => t()?.spotlight(true));
  node.addEventListener('blur', () => t()?.spotlight(false));
  node.addEventListener('click', () => openSource(citation));
}

function openSource(citation) {
  const t = towers.get(citation.document_id);
  if (!t) { toast('That document has been demolished.', 'error'); return; }
  t.spotlight(false);
  if (selected !== null && selected !== citation.document_id) towers.get(selected)?.select(false);
  selected = citation.document_id;
  t.showQuote(citation, () => go('answer'));
  go('tower', citation.document_id);
}

// Renders one answer: text with numbered chips where each citation landed.
function renderer(record) {
  const numbers = new Map();
  let textNode = null;
  boardQ.textContent = record.question;
  boardA.replaceChildren();
  boardSources.replaceChildren();
  return {
    text(chunk) {
      if (!textNode) { textNode = document.createTextNode(''); boardA.append(textNode); }
      textNode.data += chunk;
    },
    citation(c) {
      let n = numbers.get(c.chunk_id);
      if (!n) {
        n = numbers.size + 1;
        numbers.set(c.chunk_id, n);
        const s = el('button', 'source', `${n} · ${c.filename} · p. ${c.page}`);
        s.type = 'button';
        s.setAttribute('aria-label', `Source ${n}: ${c.filename}, page ${c.page}. Fly to its tower.`);
        sourceHandlers(s, c);
        boardSources.append(s);
      }
      const chip = el('button', 'chip', String(n));
      chip.type = 'button';
      chip.setAttribute('aria-label', `Source ${n}: ${c.filename}, page ${c.page}`);
      sourceHandlers(chip, c);
      boardA.append(chip);
      textNode = null;
    },
    error(message) {
      boardA.append(el('p', 'board-error', message));
    },
  };
}

function replay(record) {
  const r = renderer(record);
  for (const part of record.parts) part.text !== undefined ? r.text(part.text) : r.citation(part.citation);
  if (record.error) r.error(record.error);
  setStatus(record.error ? 'SIGNAL LOST' : 'REPLAY', record.error ? 'error' : '');
}

function addHistory(record) {
  const index = saved.push(record) - 1;
  createPlane(world, index, record.question, () => { replay(saved[index]); go('answer'); });
  const b = el('button', 'menu-item', record.question);
  b.type = 'button';
  b.addEventListener('click', () => { $('history-menu').open = false; replay(saved[index]); go('answer'); });
  $('history-list').querySelector('.menu-empty')?.remove();
  $('history-list').prepend(b);
}

// ---------- asking ----------
async function ask(question) {
  if (busy) return;
  busy = true;
  $('ask-btn').disabled = true;
  const record = { question, parts: [], error: null };
  const r = renderer(record);
  setStatus('SEARCHING THE CITY…', 'search');
  tower.setSearching(true);
  drone.scan(true);
  towers.forEach(t => t.pulse());
  go('answer');

  let searching = true;
  const stopSearching = () => {
    if (!searching) return;
    searching = false;
    tower.setSearching(false);
    drone.scan(false);
    setStatus('ON AIR', 'live');
  };
  try {
    for await (const event of api.chat(question, history.slice(-MAX_TURNS))) {
      if (event.type === 'text') {
        stopSearching();
        r.text(event.text);
        const last = record.parts.at(-1);
        if (last?.text !== undefined) last.text += event.text; else record.parts.push({ text: event.text });
      } else if (event.type === 'citation') {
        r.citation(event.citation);
        record.parts.push({ citation: event.citation });
        towers.get(event.citation.document_id)?.pulse();
      } else if (event.type === 'error') {
        record.error = event.message;
      }
    }
  } catch (error) {
    record.error = record.parts.length ? 'The connection was lost. The text above is what arrived.' : error.message;
  }
  stopSearching();
  if (record.error) {
    r.error(record.error);
    setStatus('SIGNAL LOST', 'error');
    $('board').classList.remove('glitch');
    void $('board').offsetWidth;
    $('board').classList.add('glitch');
  } else {
    setStatus('BROADCAST COMPLETE', 'done');
  }
  const reply = record.parts.filter(p => p.text !== undefined).map(p => p.text).join('');
  if (reply) {
    history.push({ role: 'user', content: question }, { role: 'assistant', content: reply });
    addHistory(record);
  }
  busy = false;
  $('ask-btn').disabled = false;
}

$('terminal').addEventListener('submit', event => {
  event.preventDefault();
  const question = $('question').value.trim();
  if (!question) return;
  $('question').value = '';
  ask(question);
});
$('question').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $('terminal').requestSubmit();
  }
});

// ---------- menu and keyboard ----------
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.go === 'dock') { go('dock'); $('file').click(); } else go(b.dataset.go);
}));
document.querySelectorAll('details.menu').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.menu').forEach(o => { if (o !== d) o.open = false; });
}));

addEventListener('keydown', event => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  if (event.key === 'Escape') {
    document.querySelectorAll('details.menu[open]').forEach(d => { d.open = false; });
    if (typing) event.target.blur();
    go('overview');
    return;
  }
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  const map = { 1: 'overview', 2: 'dock', 3: 'ask', '/': 'ask', 4: 'answer' };
  if (map[event.key]) {
    event.preventDefault();
    go(map[event.key]);
  }
});

// ---------- boot: the camera swoops in while the city builds itself ----------
world.camera.position.set(70, 60, 85);
go('overview');
(async () => {
  try {
    const docs = await api.listDocuments();
    docs.sort((a, b) => a.id - b.id);
    docs.forEach((doc, i) => {
      const slot = takeSlot();
      if (!slot) return;
      const t = addTower(doc, slot, false);
      t.group.scale.y = .01;
      setTimeout(() => t.build(), reduceMotion ? 0 : 500 + i * 140);
    });
  } catch (error) {
    toast(`Couldn't load your documents: ${error.message}`, 'error');
  }
  refreshDocs();
  $('boot').classList.add('done');
  setTimeout(() => $('boot').remove(), 800);
})();
