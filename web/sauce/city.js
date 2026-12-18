// Everything that lives in the city: landmarks, document towers, the drone and the paper planes.
import {
  THREE, CSS2DObject, CSS3DObject, RoundedBoxGeometry, NEON, toon, glow, outlined, reduceMotion,
} from './world.js';

export const DOCK = new THREE.Vector3(11, 0, 6);
export const BOARD = new THREE.Vector3(-10, 5.6, -3);
const TERMINAL = new THREE.Vector3(0, 2.3, 2.7);
const PANEL_SCALE = .01;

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

// ---------- the city layout ----------
// Grid cells sorted by distance from the plaza. Cells in front of the dock, the
// billboard and the terminal stay empty so towers never block those views.
function inFront(x, z, center, halfWidth, depth) {
  return Math.abs(x - center.x) < halfWidth && z > center.z - 2 && z < center.z + depth;
}
const STEP = 2.4;
const cells = [];
for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
  const x = i * STEP, z = j * STEP;
  if (Math.hypot(x, z) < 3.8) continue;
  if (Math.hypot(x - DOCK.x, z - DOCK.z) < 4.2 || inFront(x, z, DOCK, 4, 13)) continue;
  if (inFront(x, z, BOARD, 6.5, 17)) continue;
  if (inFront(x, z, TERMINAL, 3.2, 10)) continue;
  cells.push(new THREE.Vector3(x, 0, z));
}
// Fill the side that faces the main camera first, so documents form the visible skyline.
const FRONT = new THREE.Vector3(4, 0, 5);
cells.sort((a, b) => a.distanceTo(FRONT) - b.distanceTo(FRONT));
const docSlots = cells.slice(0, 60);
const used = new Set();
export function takeSlot() {
  const i = docSlots.findIndex((_, k) => !used.has(k));
  if (i < 0) return null;
  used.add(i);
  return { index: i, position: docSlots[i] };
}
export function freeSlot(index) { used.delete(index); }

export function towerHeight(pages) { return Math.min(11, 2.6 + Math.sqrt(Math.max(1, pages)) * .7); }

// ---------- scenery ----------
export function buildScenery(world) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  for (const cell of cells.slice(60)) {
    if (Math.random() < (coarse ? .6 : .35)) continue;
    const h = .6 + Math.random() * 2.2;
    const b = outlined(boxGeo, toon(Math.random() < .5 ? 0x2c1a66 : 0x3a2380), 1.05);
    b.scale.set(1.5, h, 1.5);
    b.position.set(cell.x, h / 2, cell.z);
    world.scene.add(b);
    if (Math.random() < .4) {
      const band = new THREE.Mesh(bandGeo, glow(TRIMS[Math.random() * TRIMS.length | 0], { transparent: true, opacity: .55 }));
      band.position.y = .35;
      b.add(band);
    }
  }
}

// ---------- the Sauce Tower and its terminal ----------
export function createSauceTower(world, { onClick }) {
  const group = new THREE.Group();
  world.scene.add(group);
  const plaza = outlined(new THREE.CylinderGeometry(3.2, 3.4, .3, 48), toon(0x1e1450), 1.02);
  plaza.position.y = .15;
  group.add(plaza);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, .06, 8, 80), glow(NEON.cyan));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = .32;
  group.add(ring);

  const body = outlined(new RoundedBoxGeometry(2, 10, 2, 4, .25), toon(0x241a5c), 1.04);
  body.position.y = 5;
  group.add(body);
  [.25, .45, .65, .85].forEach((k, i) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.06, .08, 2.06), glow(i % 2 ? NEON.pink : NEON.cyan));
    band.position.y = 10 * k - 5;
    body.add(band);
  });
  const sign = el('div', 'tower-sign', 'SAUCE');
  const signObj = new CSS2DObject(sign);
  signObj.position.set(0, 7.2, 1.1);
  group.add(signObj);

  const dish = outlined(new THREE.SphereGeometry(1.3, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(NEON.yellow, { side: THREE.DoubleSide }), 1.05);
  dish.rotation.x = Math.PI;
  dish.position.y = 10.9;
  group.add(dish);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(.22, 16, 12), glow(NEON.pink));
  tip.position.y = 11.7;
  group.add(tip);

  const rings = [0, 1, 2].map(i => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1.9 + i * .55, .07, 8, 56), glow([NEON.cyan, NEON.pink, NEON.yellow][i]));
    m.rotation.x = Math.PI / 2;
    group.add(m);
    return m;
  });

  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.35, 1.4, 40, 24, 1, true),
    glow(NEON.cyan, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 31;
  group.add(beam);

  const kiosk = outlined(new RoundedBoxGeometry(2.2, .9, .9, 3, .15), toon(0x15072f), 1.05);
  kiosk.position.set(0, .75, 2.3);
  group.add(kiosk);

  world.pickable(body, { click: onClick, hover: on => sign.classList.toggle('lit', on) });
  world.pickable(kiosk, { click: onClick });

  let searching = false, energy = 0;
  world.onTick((dt, t) => {
    energy += ((searching ? 1 : 0) - energy) * Math.min(1, dt * 4);
    rings.forEach((m, i) => {
      m.rotation.z += dt * (i % 2 ? -1 : 1) * (.6 + energy * 4);
      m.position.y = 6.2 + i * 1.2 + Math.sin(t * 2 + i) * .15;
    });
    dish.rotation.y += dt * (.3 + energy * 6);
    tip.scale.setScalar(1 + Math.sin(t * 5) * .25 + energy * .8);
    beam.material.opacity = energy * (.35 + Math.sin(t * 18) * .1);
    beam.scale.x = beam.scale.z = 1 + energy * Math.sin(t * 9) * .15;
  });

  return {
    setSearching(on) { searching = on; },
    view() {
      const d = world.frameDistance(4.6, 2.6, 1.9);
      return { pos: new THREE.Vector3(0, TERMINAL.y + .4, TERMINAL.z + d), look: TERMINAL.clone() };
    },
    attachTerminal(element) {
      const panel = new CSS3DObject(element);
      panel.position.copy(TERMINAL);
      panel.scale.setScalar(PANEL_SCALE);
      group.add(panel);
    },
  };
}

// ---------- the loading dock ----------
export function createDock(world, { onClick }) {
  const group = new THREE.Group();
  group.position.copy(DOCK);
  world.scene.add(group);
  const deck = outlined(new RoundedBoxGeometry(4.4, .4, 4.4, 3, .1), toon(0x1e1450), 1.03);
  deck.position.y = .2;
  group.add(deck);
  const pad = new THREE.Mesh(new THREE.TorusGeometry(1.3, .1, 10, 48), glow(NEON.cyan));
  pad.rotation.x = Math.PI / 2;
  pad.position.y = .45;
  group.add(pad);
  const stripes = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.9, 48), glow(NEON.yellow, { side: THREE.DoubleSide, transparent: true, opacity: .6 }));
  stripes.rotation.x = -Math.PI / 2;
  stripes.position.y = .42;
  group.add(stripes);

  const crane = new THREE.Group();
  crane.position.set(-1.8, 0, -1.8);
  group.add(crane);
  const mast = outlined(new THREE.BoxGeometry(.35, 6, .35), toon(NEON.yellow), 1.08);
  mast.position.y = 3.3;
  crane.add(mast);
  const boom = outlined(new THREE.BoxGeometry(4.2, .3, .3), toon(NEON.yellow), 1.08);
  boom.position.set(1.6, 6.1, 0);
  crane.add(boom);
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 2.4), glow(0x0b0614));
  cable.position.set(1.8, 4.9, 1.8);
  crane.add(cable);
  const hook = outlined(new THREE.TorusGeometry(.18, .06, 8, 16, Math.PI * 1.4), toon(0xdddddd), 1.15);
  hook.position.set(1.8, 3.6, 1.8);
  crane.add(hook);

  const sign = el('button', 'dock-sign', 'Drop a document');
  sign.type = 'button';
  sign.addEventListener('click', onClick);
  const signObj = new CSS2DObject(sign);
  signObj.position.set(0, 3.1, 0);
  group.add(signObj);
  const note = el('div', 'dock-note');
  note.setAttribute('role', 'status');
  const noteObj = new CSS2DObject(note);
  noteObj.position.set(0, 1.9, 0);
  group.add(noteObj);

  world.pickable(deck, { click: onClick, hover: on => sign.classList.toggle('lit', on) });

  let hot = 0, hotTarget = 0;
  world.onTick((dt, t) => {
    hot += (hotTarget - hot) * Math.min(1, dt * 6);
    pad.scale.setScalar(1 + Math.sin(t * 3) * .05 + hot * .25);
    stripes.rotation.z += dt * (.2 + hot * 2);
    stripes.material.opacity = .45 + hot * .5;
    crane.rotation.y = Math.sin(t * .4) * .25;
  });

  function say(text, tone = '') {
    note.textContent = text;
    note.className = `dock-note ${tone}`;
  }

  return {
    sign,
    say,
    highlight(on) { hotTarget = on ? 1 : 0; sign.classList.toggle('lit', on); },
    view() { return { pos: new THREE.Vector3(DOCK.x + 6, 6.5, DOCK.z + 9), look: new THREE.Vector3(DOCK.x, 1.4, DOCK.z) }; },

    // A crate drops onto the pad while a file is indexed.
    startCrate(name) {
      const crate = outlined(new RoundedBoxGeometry(1, 1, 1, 3, .12), toon(NEON.yellow), 1.07);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.03, .18, 1.03), glow(0x0b0614));
      crate.add(stripe);
      crate.position.set(0, 7, 0);
      group.add(crate);
      say(`Indexing ${name}…`);
      let spinning = true;
      const off = world.onTick(dt => { if (spinning) crate.rotation.y += dt * 1.8; });
      animate(world, .9, t => { crate.position.y = 7 - (7 - 1) * bounce(t); });
      return {
        async deliver(target, height) {
          spinning = false;
          say('');
          const start = crate.getWorldPosition(new THREE.Vector3());
          const end = target.clone().setY(height + .6);
          world.scene.attach(crate);
          await animate(world, 1, t => {
            crate.position.lerpVectors(start, end, t);
            crate.position.y += Math.sin(t * Math.PI) * 6;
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
            crate.position.set(t * 6, 1 + Math.sin(t * Math.PI) * 3, t * 3);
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

// ---------- the billboard ----------
export function createBillboard(world, element) {
  const group = new THREE.Group();
  group.position.copy(BOARD);
  world.scene.add(group);
  const frame = outlined(new RoundedBoxGeometry(9.2, 5.6, .4, 4, .2), toon(0x15072f), 1.02);
  group.add(frame);
  const edge = new THREE.Mesh(new RoundedBoxGeometry(9.6, 6, .2, 4, .25), glow(NEON.pink));
  edge.position.z = -.15;
  group.add(edge);
  [-3.4, 3.4].forEach(x => {
    const pole = outlined(new THREE.CylinderGeometry(.18, .22, BOARD.y), toon(0x2c1a66), 1.1);
    pole.position.set(x, -BOARD.y / 2, -.3);
    group.add(pole);
  });
  const panel = new CSS3DObject(element);
  panel.position.z = .25;
  panel.scale.setScalar(PANEL_SCALE);
  group.add(panel);
  world.onTick((dt, t) => { edge.material.color.setHSL(.9 + Math.sin(t * .6) * .05, 1, .58); });
  return {
    view() {
      const d = world.frameDistance(8.6, 5.2, 1.4);
      return { pos: new THREE.Vector3(BOARD.x, BOARD.y + .3, BOARD.z + d), look: BOARD.clone() };
    },
  };
}

// ---------- document towers ----------
export function createTower(world, doc, slot, handlers) {
  const h = towerHeight(doc.page_count);
  const group = new THREE.Group();
  group.position.copy(slot);
  world.scene.add(group);

  const body = outlined(boxGeo, toon(PALETTE[doc.id % PALETTE.length]), 1.05);
  body.scale.set(1.5, h, 1.5);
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

  function showCard(nodes) {
    card.replaceChildren(...nodes);
    card.hidden = false;
  }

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
      const top = new THREE.Vector3(slot.x, h * .6, slot.z);
      const dir = new THREE.Vector3(slot.x, 0, slot.z).normalize();
      if (!isFinite(dir.x)) dir.set(0, 0, 1);
      return { pos: top.clone().add(dir.multiplyScalar(9)).add(new THREE.Vector3(2, 4 + h * .3, 2)), look: top.clone().setY(h * .75) };
    },
    async demolish() {
      off();
      world.unpickable(group);
      card.hidden = true;
      const colors = [body.material.color.getHex(), trimColor, 0x2c1a66];
      const debris = Array.from({ length: reduceMotion ? 0 : 16 }, (_, i) => {
        const d = outlined(boxGeo, toon(colors[i % 3]), 1.08);
        d.scale.setScalar(.35 + Math.random() * .35);
        d.position.set(slot.x + (Math.random() - .5) * 1.2, Math.random() * h, slot.z + (Math.random() - .5) * 1.2);
        d.userData.v = new THREE.Vector3((Math.random() - .5) * 8, 3 + Math.random() * 6, (Math.random() - .5) * 8);
        d.userData.spin = new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0);
        world.scene.add(d);
        return d;
      });
      disposeTree(group);
      await animate(world, 1.8, t => {
        for (const d of debris) {
          const v = d.userData.v;
          v.y -= 20 * (1 / 60);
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

// ---------- the scanner drone ----------
export function createDrone(world) {
  const group = new THREE.Group();
  world.scene.add(group);
  const hull = outlined(new THREE.SphereGeometry(.8, 24, 16), toon(0xd9d4ff), 1.08);
  hull.scale.set(1.4, .4, 1.4);
  group.add(hull);
  const dome = outlined(new THREE.SphereGeometry(.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(NEON.cyan), 1.1);
  dome.position.y = .2;
  group.add(dome);
  const lights = Array.from({ length: 6 }, (_, i) => {
    const l = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), glow(i % 2 ? NEON.pink : NEON.yellow));
    const a = i / 6 * Math.PI * 2;
    l.position.set(Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1);
    group.add(l);
    return l;
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 7.5, 24, 1, true),
    glow(NEON.cyan, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  cone.position.y = -3.9;
  group.add(cone);

  let scanning = false, energy = 0;
  world.onTick((dt, t) => {
    energy += ((scanning ? 1 : 0) - energy) * Math.min(1, dt * 3);
    const speed = reduceMotion ? .05 : .25 + energy * .9;
    const a = t * speed;
    const r = 9 + Math.sin(a * 2.3) * (3 + energy * 4);
    group.position.set(Math.cos(a) * r, 8 + Math.sin(t * 2) * .3 - energy * 1.5, Math.sin(a) * r);
    group.rotation.y += dt * (1 + energy * 6);
    group.rotation.z = Math.sin(t * 1.5) * .12;
    cone.material.opacity = energy * (.2 + Math.sin(t * 20) * .06);
    lights.forEach((l, i) => l.scale.setScalar(1 + Math.max(0, Math.sin(t * 8 + i)) * (1 + energy)));
  });
  return { scan(on) { scanning = on; } };
}

// ---------- paper planes for past questions ----------
const planeGeo = new THREE.ConeGeometry(.32, 1, 3);
export function createPlane(world, index, question, onOpen) {
  const plane = outlined(planeGeo, toon(0xffffff), 1.15);
  plane.scale.set(1.1, 1.1, .4);
  world.scene.add(plane);
  const tag = el('div', 'plane-tag', question);
  const tagObj = new CSS2DObject(tag);
  tagObj.position.y = .9;
  plane.add(tagObj);
  const u = { r: 6.5 + (index % 5) * 1.3, h: 9 + (index % 3) * 1.1, s: (.2 + (index % 4) * .05) * (index % 2 ? 1 : -1), p: index * 1.7 };
  const ahead = new THREE.Vector3();
  world.pickable(plane, { hover: on => tag.classList.toggle('on', on), click: onOpen });
  world.onTick((dt, t) => {
    const a = t * u.s + u.p;
    plane.position.set(Math.cos(a) * u.r, u.h + Math.sin(a * 2) * .4, Math.sin(a) * u.r);
    const b = a + .1 * Math.sign(u.s);
    ahead.set(Math.cos(b) * u.r, u.h + Math.sin(b * 2) * .4, Math.sin(b) * u.r);
    plane.lookAt(ahead);
    plane.rotateX(Math.PI / 2);
  });
  return plane;
}
