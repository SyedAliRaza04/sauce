// The 3D stage: renderer, sky, ground, camera flights and click picking.
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CSS3DRenderer, CSS3DObject } from 'three/addons/renderers/CSS3DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export { THREE, CSS2DObject, CSS3DObject, RoundedBoxGeometry };

export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const INK = 0x0b0614;
export const NEON = { cyan: 0x00e5ff, pink: 0xff3ea5, yellow: 0xffd400, lime: 0x7cff6b, violet: 0x8f6bff };

// Three flat bands of light: the classic cel-shaded cartoon look.
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 170, 170, 170, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

export const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
export const glow = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra });

// Cartoon ink outline: a slightly larger copy that only draws its back faces.
const inkMaterial = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
export function outlined(geometry, material, scale = 1.05) {
  const mesh = new THREE.Mesh(geometry, material);
  const ink = new THREE.Mesh(geometry, inkMaterial);
  ink.scale.setScalar(scale);
  ink.userData.ink = true;
  mesh.add(ink);
  return mesh;
}

const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createWorld(container) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
  container.append(renderer.domElement);

  const panels = new CSS3DRenderer();
  panels.domElement.className = 'layer';
  const labels = new CSS2DRenderer();
  labels.domElement.className = 'layer';
  container.append(panels.domElement, labels.domElement);
  // Focusing a field inside a panel makes the browser scroll the layer, which shifts every panel off its anchor.
  for (const layer of [panels.domElement, labels.domElement]) {
    layer.addEventListener('scroll', () => { layer.scrollTop = 0; layer.scrollLeft = 0; });
  }

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x3b0f6b, 55, 140);
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 300);

  scene.add(new THREE.AmbientLight(0xffffff, .55));
  const sunLight = new THREE.DirectionalLight(0xffffff, 2.3);
  sunLight.position.set(6, 10, 8);
  scene.add(sunLight);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), toon(0x241052));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new THREE.GridHelper(600, 270, NEON.pink, 0x7b3ff2);
  grid.position.y = .02;
  grid.material.transparent = true;
  grid.material.opacity = .5;
  scene.add(grid);

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    panels.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // Camera rig: smooth flights between viewpoints, plus a little cursor parallax.
  const rig = {
    from: { pos: new THREE.Vector3(), look: new THREE.Vector3() },
    to: { pos: new THREE.Vector3(30, 22, 34), look: new THREE.Vector3() },
    look: new THREE.Vector3(), t: 1, duration: 1.4, done: null,
  };
  camera.position.copy(rig.to.pos);
  const pointer = new THREE.Vector2(), parallax = new THREE.Vector2();

  function flyTo(pos, look, duration = 1.4) {
    rig.from.pos.copy(camera.position);
    rig.from.look.copy(rig.look);
    rig.to.pos.copy(pos);
    rig.to.look.copy(look);
    rig.duration = reduceMotion ? .001 : duration;
    rig.t = 0;
    rig.done?.();
    return new Promise(resolve => { rig.done = resolve; });
  }

  // How far back the camera must sit to show a flat panel of this size.
  function frameDistance(width, height, margin = 1.15) {
    const v = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return Math.max(height / (2 * v), width / (2 * v * camera.aspect)) * margin;
  }

  // Picking: anything registered with pickable() reacts to hover and click.
  const raycaster = new THREE.Raycaster();
  const targets = [];
  let hovered = null;
  function pickable(object, handlers) {
    object.userData.pick = handlers;
    targets.push(object);
  }
  function unpickable(object) {
    const i = targets.indexOf(object);
    if (i >= 0) targets.splice(i, 1);
  }
  function hit(event) {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera({ x: (event.clientX - r.left) / r.width * 2 - 1, y: -((event.clientY - r.top) / r.height * 2 - 1) }, camera);
    for (const h of raycaster.intersectObjects(targets, true)) {
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o) return o;
    }
    return null;
  }
  renderer.domElement.addEventListener('pointermove', e => {
    pointer.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight * 2 - 1));
    const o = hit(e);
    if (o !== hovered) {
      hovered?.userData.pick.hover?.(false);
      hovered = o;
      hovered?.userData.pick.hover?.(true);
      renderer.domElement.style.cursor = o ? 'pointer' : '';
    }
  });
  renderer.domElement.addEventListener('pointerleave', () => {
    pointer.set(0, 0);
    hovered?.userData.pick.hover?.(false);
    hovered = null;
  });
  renderer.domElement.addEventListener('click', e => { hit(e)?.userData.pick.click?.(); });

  const tickers = new Set();
  const clock = new THREE.Clock();
  let time = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .05);
    time += dt;
    for (const f of tickers) f(dt, time);
    if (rig.t < 1) {
      rig.t = Math.min(1, rig.t + dt / rig.duration);
      const k = ease(rig.t);
      camera.position.lerpVectors(rig.from.pos, rig.to.pos, k);
      rig.look.lerpVectors(rig.from.look, rig.to.look, k);
      if (rig.t === 1) { rig.done?.(); rig.done = null; }
    } else {
      camera.position.copy(rig.to.pos);
    }
    if (!reduceMotion) parallax.lerp(pointer, .04);
    camera.position.x += parallax.x * .6;
    camera.position.y += parallax.y * .4;
    camera.lookAt(rig.look);
    renderer.render(scene, camera);
    panels.render(scene, camera);
    labels.render(scene, camera);
  });

  return {
    scene, camera, renderer, flyTo, frameDistance, pickable, unpickable,
    onTick: f => { tickers.add(f); return () => tickers.delete(f); },
  };
}
