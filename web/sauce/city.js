// The city is one road with three stops, left to right: the Upload depot (yellow),
// the Ask tower (pink), then Answer Avenue (cyan), where every question builds a new building.
// Documents become buildings in the library district behind the depot.
import {
  THREE, CSS2DObject, CSS3DObject, RoundedBoxGeometry, NEON, toon, glow, outlined, reduceMotion,
} from './world.js';

export const ROAD_Z = 6;
export const DEPOT = new THREE.Vector3(-9.5, 0, 1);
const TERMINAL = new THREE.Vector3(0, 2.3, 2.7);
const ANSWER_X0 = 10.5, ANSWER_STEP = 9, ANSWER_Z = -.5, WINDOW_Y = 4.6;
const PANEL_SCALE = .01;
export const COLORS = { upload: NEON.yellow, ask: NEON.pink, answer: NEON.cyan };

const boxGeo = new RoundedBoxGeometry(1, 1, 1, 3, .1);
const bandGeo = new THREE.BoxGeometry(1.04, .05, 1.04);
const PALETTE = [0x6d4aff, 0x00b8e6, 0xff3ea5, 0x8f6bff, 0x2fd3a5, 0xff8a3d];
const TRIMS = [NEON.cyan, NEON.pink, NEON.yellow, NEON.lime];

// ---------- small animation helpers ----------
const elastic = t => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * Math.PI) / 3) + 1);
const bounce = t => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375;
  return n * (t -= 2.625 / d) * t + .984375;
};
const smooth = t => t * t * (3 - 2 * t);
function animate(world, duration, step) {
  if (reduceMotion) { step(1); return Promise.resolve(); }
  return new Promise(resolve => {
    let t = 0;
    const off = world.onTick(dt => {
      t = Math.min(1, t + dt / duration);
      step(t);
      if (t === 1) { off(); resolve(); }
    });
  });
}
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function disposeTree(object) {
  object.traverse(o => {
    if (o.geometry && o.geometry !== boxGeo && o.geometry !== bandGeo) o.geometry.dispose();
    if (o.element) o.element.remove();
  });
  object.removeFromParent();
}
function stepLabel(number, text, color) {
  const node = el('div', 'step-label');
  node.style.setProperty('--c', `#${color.toString(16).padStart(6, '0')}`);
  node.append(el('span', 'step-num', String(number)), el('span', '', text));
  return node;
}

// ---------- library district: where document buildings rise ----------
const librarySlots = [];
for (let row = 0; row < 6; row++) for (let col = 0; col < 9; col++) {
  librarySlots.push(new THREE.Vector3(-5 - col * 3, 0, -6 - row * 3.4));
}
librarySlots.sort((a, b) => a.distanceTo(DEPOT) - b.distanceTo(DEPOT));
export const LIBRARY_SIZE = librarySlots.length;
const used = new Set();
export function takeSlot() {
  const i = librarySlots.findIndex((_, k) => !used.has(k));
  if (i < 0) return null;
  used.add(i);
  return { index: i, position: librarySlots[i] };
}
export function freeSlot(index) { used.delete(index); }
export function towerHeight(pages) { return Math.min(11, 2.6 + Math.sqrt(Math.max(1, pages)) * .7); }

// ---------- background: a few dim, far buildings so the stops stay the focus ----------
export function buildScenery(world) {
  const count = matchMedia('(pointer: coarse)').matches ? 22 : 44;
  for (let i = 0; i < count; i++) {
    const x = -60 + Math.random() * 150;
    const z = -34 - Math.random() * 30;
    const h = 3 + Math.random() * 12;
    const b = outlined(boxGeo, toon(Math.random() < .5 ? 0x231650 : 0x2a1a5e), 1.03);
    b.scale.set(2 + Math.random() * 2.5, h, 2 + Math.random() * 2.5);
    b.position.set(x, h / 2, z);
    world.scene.add(b);
  }
}

// ---------- the road, with dashes flowing Upload → Ask → Answers ----------
export function buildRoad(world) {
  const start = -45, length = 520;
  const road = new THREE.Mesh(new THREE.PlaneGeometry(length, 3.6), toon(0x140a30));
  road.rotation.x = -Math.PI / 2;
  road.position.set(start + length / 2, .05, ROAD_Z);
  world.scene.add(road);
  [-1.8, 1.8].forEach(dz => {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(length, .06, .12), glow(0x7b3ff2));
    edge.position.set(start + length / 2, .08, ROAD_Z + dz);
    world.scene.add(edge);
  });

  const count = 220, spacing = 2.4, span = count * spacing;
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .05, .2), new THREE.MeshBasicMaterial(), count);
  const m = new THREE.Matrix4(), color = new THREE.Color();
  world.scene.add(dashes);
  world.onTick((dt, t) => {
    const offset = reduceMotion ? 0 : (t * 3) % spacing;
    for (let i = 0; i < count; i++) {
      const x = start + ((i * spacing + offset) % span);
      m.makeTranslation(x, .09, ROAD_Z);
      dashes.setMatrixAt(i, m);
      dashes.setColorAt(i, color.setHex(x < -4 ? COLORS.upload : x < 6 ? COLORS.ask : COLORS.answer));
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.instanceColor.needsUpdate = true;
  });
}

// ---------- "you are here": a ring on the ground under the current stop ----------
export function createFocusRing(world) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(3, 3.5, 64),
    glow(0xffffff, { transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, .1, ROAD_Z);
  world.scene.add(ring);
  const target = new THREE.Vector3(0, .1, ROAD_Z), color = new THREE.Color(COLORS.ask);
  world.onTick((dt, t) => {
    ring.position.lerp(target, Math.min(1, dt * 4));
    ring.material.color.lerp(color, Math.min(1, dt * 4));
    ring.scale.setScalar(1 + Math.sin(t * 3) * .05);
  });
  return { moveTo(x, hex) { target.set(x, .1, ROAD_Z); color.setHex(hex); } };
}

// ---------- stop 1: the Ask tower and its terminal ----------
export function createAskTower(world, { onClick }) {
  const group = new THREE.Group();
  world.scene.add(group);
  const plaza = outlined(new THREE.CylinderGeometry(3.2, 3.4, .3, 48), toon(0x1e1450), 1.02);
  plaza.position.y = .15;
  group.add(plaza);

  const body = outlined(new RoundedBoxGeometry(2, 10, 2, 4, .25), toon(0x241a5c), 1.04);
  body.position.y = 5;
  group.add(body);
  [.25, .45, .65, .85].forEach(k => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.06, .08, 2.06), glow(COLORS.ask));
    band.position.y = 10 * k - 5;
    body.add(band);
  });
  const dish = outlined(new THREE.SphereGeometry(1.3, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(COLORS.ask, { side: THREE.DoubleSide }), 1.05);
  dish.rotation.x = Math.PI;
  dish.position.y = 10.9;
  group.add(dish);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 12), glow(0xffffff));
  tip.position.y = 11.7;
  group.add(tip);
  const rings = [0, 1].map(i => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * .55, .07, 8, 56), glow(COLORS.ask));
    m.rotation.x = Math.PI / 2;
    group.add(m);
    return m;
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.35, 1.4, 40, 24, 1, true),
    glow(COLORS.ask, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 31;
  group.add(beam);
  const kiosk = outlined(new RoundedBoxGeometry(2.4, .9, .9, 3, .15), toon(0x15072f), 1.05);
  kiosk.position.set(0, .75, 2.3);
  group.add(kiosk);

  const label = new CSS2DObject(stepLabel(1, 'ASK', COLORS.ask));
  label.position.set(0, 12.6, 0);
  group.add(label);

  world.pickable(body, { click: onClick });
  world.pickable(kiosk, { click: onClick });

  let searching = false, energy = 0, burst = 0;
  world.onTick((dt, t) => {
    energy += ((searching ? 1 : 0) - energy) * Math.min(1, dt * 4);
    burst = Math.max(0, burst - dt * 2);
    rings.forEach((m, i) => {
      m.rotation.z += dt * (i ? -1 : 1) * (.6 + energy * 4);
      m.position.y = 6.5 + i * 1.3 + Math.sin(t * 2 + i) * .15;
    });
    dish.rotation.y += dt * (.3 + energy * 6);
    tip.scale.setScalar(1 + Math.sin(t * 5) * .25 + energy * .8 + burst * 2);
    beam.material.opacity = Math.max(energy * (.3 + Math.sin(t * 18) * .1), burst * .6);
  });

  return {
    setSearching(on) { searching = on; },
    fire() { burst = 1; },
    origin: new THREE.Vector3(0, 1, ROAD_Z),
    // Wide enough to show the depot on the left and Answer Avenue on the right, so the road reads as one story.
    view() {
      const d = Math.max(24, world.frameDistance(28, 15, 1));
      return { pos: new THREE.Vector3(1, 8.5, TERMINAL.z + d), look: new THREE.Vector3(1, 5.4, TERMINAL.z - 1) };
    },
    attachTerminal(element) {
      const panel = new CSS3DObject(element);
      panel.position.copy(TERMINAL);
      panel.scale.setScalar(PANEL_SCALE * 1.6);
      group.add(panel);
    },
  };
}

// ---------- stop 2: the Upload depot ----------
export function createDepot(world, { onClick }) {
  const group = new THREE.Group();
  group.position.copy(DEPOT);
  world.scene.add(group);
  const body = outlined(new RoundedBoxGeometry(6.5, 4.6, 4, 4, .2), toon(0x33206e), 1.03);
  body.position.y = 2.3;
  group.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.7, .25, 4.2), glow(COLORS.upload));
  roof.position.y = 4.7;
  group.add(roof);
  const door = outlined(new RoundedBoxGeometry(3, 3, .3, 3, .1), toon(0x120826), 1.04);
  door.position.set(0, 1.6, 2.05);
  group.add(door);
  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), glow(COLORS.upload, { transparent: true, opacity: .25 }));
  doorGlow.position.set(0, 1.6, 2.22);
  group.add(doorGlow);
  const pad = new THREE.Mesh(new THREE.TorusGeometry(1.3, .1, 10, 48), glow(COLORS.upload));
  pad.rotation.x = Math.PI / 2;
  pad.position.set(0, .15, ROAD_Z - DEPOT.z);
  group.add(pad);

  const label = new CSS2DObject(stepLabel(2, 'UPLOAD', COLORS.upload));
  label.position.set(0, 6.4, 0);
  group.add(label);
  const sign = el('button', 'depot-sign', 'Drop a document here');
  sign.type = 'button';
  sign.addEventListener('click', onClick);
  const signObj = new CSS2DObject(sign);
  signObj.position.set(0, 3.6, 2.4);
  group.add(signObj);
  const note = el('div', 'depot-note');
  note.setAttribute('role', 'status');
  const noteObj = new CSS2DObject(note);
  noteObj.position.set(0, .4, ROAD_Z - DEPOT.z + 1.6);
  group.add(noteObj);

  world.pickable(body, { click: onClick, hover: on => sign.classList.toggle('lit', on) });

  let hot = 0, hotTarget = 0;
  world.onTick((dt, t) => {
    hot += (hotTarget - hot) * Math.min(1, dt * 6);
    pad.scale.setScalar(1 + Math.sin(t * 3) * .05 + hot * .3);
    doorGlow.material.opacity = .2 + hot * .55 + Math.sin(t * 2) * .05;
  });

  const say = (text, tone = '') => { note.textContent = text; note.className = `depot-note ${tone}`; };

  return {
    sign, say,
    highlight(on) { hotTarget = on ? 1 : 0; sign.classList.toggle('lit', on); },
    setFocus(on) { sign.classList.toggle('dim', !on); },
    view() {
      return { pos: new THREE.Vector3(DEPOT.x + 3, 9, ROAD_Z + 13), look: new THREE.Vector3(DEPOT.x - 3, 2.4, DEPOT.z - 5) };
    },
    // A crate lands on the pad while a file is indexed, then flies to its library slot.
    startCrate(name) {
      const crate = outlined(new RoundedBoxGeometry(1, 1, 1, 3, .12), toon(COLORS.upload), 1.07);
      crate.add(new THREE.Mesh(new THREE.BoxGeometry(1.03, .18, 1.03), glow(0x0b0614)));
      crate.position.set(0, 7, ROAD_Z - DEPOT.z);
      group.add(crate);
      say(`Indexing ${name}…`);
      let spinning = true;
      const off = world.onTick(dt => { if (spinning) crate.rotation.y += dt * 1.8; });
      animate(world, .9, t => { crate.position.y = 7 - 6.2 * bounce(t); });
      return {
        async deliver(target, height) {
          spinning = false;
          say('');
          const from = crate.getWorldPosition(new THREE.Vector3());
          const to = target.clone().setY(height + .6);
          world.scene.attach(crate);
          await animate(world, 1.1, t => {
            crate.position.lerpVectors(from, to, t);
            crate.position.y += Math.sin(t * Math.PI) * 7;
            crate.rotation.x = t * Math.PI * 2;
            crate.scale.setScalar(1 - t * .7);
          });
          off();
          disposeTree(crate);
        },
        async reject(message) {
          spinning = false;
          crate.material = toon(0xff3355);
          say(message, 'error');
          await animate(world, .5, t => { crate.position.x = Math.sin(t * 40) * .15 * (1 - t); });
          await animate(world, .8, t => {
            crate.position.set(t * 5, .8 + Math.sin(t * Math.PI) * 3, ROAD_Z - DEPOT.z + t * 4);
            crate.rotation.z = -t * 4;
            crate.scale.setScalar(Math.max(.01, 1 - t));
          });
          off();
          disposeTree(crate);
        },
      };
    },
  };
}

// ---------- stop 3: Answer Avenue ----------
export function createAnswerBuilding(world, index, element, { onClick }) {
  const spot = new THREE.Vector3(ANSWER_X0 + index * ANSWER_STEP, 0, ANSWER_Z);
  const group = new THREE.Group();
  group.position.copy(spot);
  world.scene.add(group);
  const body = outlined(new RoundedBoxGeometry(7.4, 8.6, 3, 4, .25), toon(0x15072f), 1.02);
  body.position.y = 4.3;
  group.add(body);
  const edge = new THREE.Mesh(new RoundedBoxGeometry(7.8, 9, 2.4, 4, .3), glow(COLORS.answer));
  edge.position.set(0, 4.3, -.4);
  group.add(edge);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(.3, 16, 12), glow(COLORS.answer));
  beacon.position.y = 9.2;
  group.add(beacon);

  const label = new CSS2DObject(stepLabel(3, `ANSWER ${index + 1}`, COLORS.answer));
  label.position.set(0, 10.4, 0);
  group.add(label);

  const panel = new CSS3DObject(element);
  panel.position.set(0, WINDOW_Y, 1.6);
  panel.scale.setScalar(PANEL_SCALE);
  group.add(panel);

  world.pickable(body, { click: onClick });
  world.onTick((dt, t) => { beacon.scale.setScalar(1 + Math.sin(t * 4 + index) * .25); });

  return {
    group,
    windowPoint: new THREE.Vector3(spot.x, WINDOW_Y, spot.z + 1.6),
    roadPoint: new THREE.Vector3(spot.x, 1, ROAD_Z),
    build() {
      group.scale.y = .01;
      return animate(world, 1.6, t => { group.scale.y = Math.max(.01, elastic(t)); });
    },
    setFocus(on) { element.classList.toggle('dim', !on); },
    view() {
      const d = world.frameDistance(9, 9.5, 1.15);
      return { pos: new THREE.Vector3(spot.x, WINDOW_Y + .6, spot.z + 1.6 + d), look: new THREE.Vector3(spot.x, WINDOW_Y + .4, spot.z) };
    },
  };
}

// Before the first question, an outlined lot shows where answers will appear.
export function createAnswerLot(world) {
  const group = new THREE.Group();
  group.position.set(ANSWER_X0, 0, ANSWER_Z);
  world.scene.add(group);
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(7.4, 8.6, 3)),
    new THREE.LineBasicMaterial({ color: COLORS.answer, transparent: true, opacity: .55 }));
  frame.position.y = 4.3;
  group.add(frame);
  const label = new CSS2DObject(stepLabel(3, 'ANSWERS', COLORS.answer));
  label.position.set(0, 9.6, 0);
  group.add(label);
  world.onTick((dt, t) => { frame.material.opacity = .35 + Math.sin(t * 2) * .2; });
  return { remove() { disposeTree(group); } };
}

// A glowing light runs from the Ask tower along the road to the new answer building's window.
export function sendLight(world, from, building, duration) {
  const head = new THREE.Mesh(new THREE.SphereGeometry(.45, 20, 14), glow(COLORS.ask));
  const trail = Array.from({ length: 8 }, (_, i) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(.38 - i * .04, 12, 8),
      glow(COLORS.ask, { transparent: true, opacity: .55 - i * .06, depthWrite: false }));
    world.scene.add(s);
    return s;
  });
  world.scene.add(head);
  const path = [], start = from.clone(), road = building.roadPoint, end = building.windowPoint;
  const ask = new THREE.Color(COLORS.ask), answer = new THREE.Color(COLORS.answer);
  return animate(world, duration, t => {
    const k = smooth(t);
    if (k < .8) {
      head.position.lerpVectors(start, road, k / .8);
      head.position.y += Math.sin(k / .8 * Math.PI) * 1.2;
    } else {
      head.position.lerpVectors(road, end, (k - .8) / .2);
    }
    head.material.color.lerpColors(ask, answer, k);
    path.unshift(head.position.clone());
    path.length = Math.min(path.length, trail.length * 3);
    trail.forEach((s, i) => {
      s.position.copy(path[Math.min(path.length - 1, i * 3)]);
      s.material.color.copy(head.material.color);
    });
  }).then(() => { disposeTree(head); trail.forEach(disposeTree); });
}

// ---------- document buildings ----------
export function createTower(world, doc, slot, handlers) {
  const h = towerHeight(doc.page_count);
  const group = new THREE.Group();
  group.position.copy(slot);
  world.scene.add(group);

  const body = outlined(boxGeo, toon(PALETTE[doc.id % PALETTE.length]), 1.05);
  body.scale.set(1.8, h, 1.8);
  body.position.y = h / 2;
  group.add(body);
  const trimColor = TRIMS[doc.id % TRIMS.length];
  const bands = [.9, .62, .34].filter((_, i) => i === 0 || h > 3 + i * 1.5).map(k => {
    const band = new THREE.Mesh(bandGeo, glow(trimColor, { transparent: true, opacity: .95 }));
    band.position.y = k - .5;
    body.add(band);
    return band;
  });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(.6, .35, .6), glow(trimColor));
  roof.position.y = h + .2;
  group.add(roof);
  const spot = new THREE.Mesh(new THREE.ConeGeometry(1.6, 12, 24, 1, true),
    glow(trimColor, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  spot.position.y = h + 6;
  group.add(spot);

  const tag = el('div', 'tower-tag');
  tag.append(el('strong', '', doc.filename), el('span', '', `${doc.page_count} ${doc.page_count === 1 ? 'page' : 'pages'}`));
  const tagObj = new CSS2DObject(tag);
  tagObj.position.y = h + 1;
  group.add(tagObj);
  const card = el('div', 'tower-card');
  card.hidden = true;
  const cardObj = new CSS2DObject(card);
  cardObj.position.y = h + 1.3;
  group.add(cardObj);

  let pulse = 0, spotTarget = 0, hover = false, selected = false;
  const setTag = () => tag.classList.toggle('on', hover || selected);
  world.pickable(group, {
    hover: on => { hover = on; setTag(); spotTarget = on ? .5 : 0; },
    click: () => handlers.onSelect(doc.id),
  });
  const off = world.onTick((dt, t) => {
    pulse = Math.max(0, pulse - dt * 1.6);
    const flash = pulse > 0 ? .55 + .45 * Math.sin(t * 30) : 1;
    bands.forEach(b => { b.material.opacity = .95 * flash; });
    body.position.y = h / 2 + Math.sin(pulse * Math.PI) * .35;
    spot.material.opacity += (spotTarget * (.22 + Math.sin(t * 6) * .04) - spot.material.opacity) * Math.min(1, dt * 8);
    roof.rotation.y += dt * (1 + pulse * 8);
  });
  const showCard = nodes => { card.replaceChildren(...nodes); card.hidden = false; };

  return {
    doc, group, height: h,
    build() {
      group.scale.y = .01;
      return animate(world, 1.4, t => { group.scale.y = Math.max(.01, elastic(t)); });
    },
    pulse() { pulse = 1; },
    spotlight(on) { spotTarget = on ? 1 : 0; },
    select(on) {
      selected = on;
      setTag();
      if (!on) { card.hidden = true; return; }
      const meta = `${doc.page_count} ${doc.page_count === 1 ? 'page' : 'pages'} · ${doc.chunk_count} passages`;
      const demolish = el('button', 'btn danger', 'Demolish');
      demolish.type = 'button';
      demolish.addEventListener('click', () => {
        if (demolish.dataset.armed) { handlers.onDemolish(doc.id); return; }
        demolish.dataset.armed = '1';
        demolish.textContent = 'Confirm demolish';
      });
      const close = el('button', 'btn', 'Close');
      close.type = 'button';
      close.addEventListener('click', () => handlers.onClose());
      const actions = el('div', 'card-actions');
      actions.append(demolish, close);
      showCard([el('strong', 'card-title', doc.filename), el('div', 'card-meta', meta), actions]);
    },
    showQuote(citation, onBack) {
      selected = true;
      setTag();
      const back = el('button', 'btn', 'Back to answer');
      back.type = 'button';
      back.addEventListener('click', onBack);
      showCard([el('strong', 'card-title', `${citation.filename} · page ${citation.page}`), el('blockquote', 'card-quote', citation.quote), back]);
      back.focus({ preventScroll: true });
    },
    view() {
      return { pos: new THREE.Vector3(slot.x + 3, h * .6 + 5, slot.z + 12), look: new THREE.Vector3(slot.x, h * .7, slot.z) };
    },
    async demolish() {
      off();
      world.unpickable(group);
      card.hidden = true;
      const colors = [body.material.color.getHex(), trimColor, 0x2c1a66];
      const debris = Array.from({ length: reduceMotion ? 0 : 16 }, (_, i) => {
        const d = outlined(boxGeo, toon(colors[i % 3]), 1.08);
        d.scale.setScalar(.35 + Math.random() * .35);
        d.position.set(slot.x + (Math.random() - .5) * 1.4, Math.random() * h, slot.z + (Math.random() - .5) * 1.4);
        d.userData.v = new THREE.Vector3((Math.random() - .5) * 8, 3 + Math.random() * 6, (Math.random() - .5) * 8);
        d.userData.spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0);
        world.scene.add(d);
        return d;
      });
      disposeTree(group);
      await animate(world, 1.8, t => {
        for (const d of debris) {
          const v = d.userData.v;
          v.y -= 20 / 60;
          d.position.addScaledVector(v, 1 / 60);
          if (d.position.y < .2) { d.position.y = .2; v.y *= -.35; v.x *= .7; v.z *= .7; }
          d.rotation.x += d.userData.spin.x / 60;
          d.rotation.y += d.userData.spin.y / 60;
          if (t > .7) d.scale.multiplyScalar(.9);
        }
      });
      debris.forEach(disposeTree);
    },
  };
}
