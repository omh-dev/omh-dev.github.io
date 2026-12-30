// Shared 3D helpers: compact mesh loading, pixel textures and a small drag-to-turn viewer.
import * as THREE from 'three';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

export async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

const loader = new THREE.TextureLoader();
export async function getTexture(url, { pixel = false, color = true } = {}) {
  const t = await loader.loadAsync(url);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (pixel) {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestMipmapLinearFilter;
  } else {
    t.anisotropy = 4;
  }
  return t;
}

// Voxel meshes from the game: positions in hundredths of a stud, one index range per face expression.
export function voxelGeometry(d, face) {
  const g = new THREE.BufferGeometry();
  const p = Float32Array.from(new Int16Array(bytes(d.p)), (v) => v / 100);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.u)), 2, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(d.i)), 1));
  g.userData.ranges = d.r;
  setFace(g, face);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function setFace(g, face) {
  const r = g.userData.ranges;
  g.clearGroups();
  g.addGroup(r.base[0], r.base[1], 0);
  if (face && r[face]) g.addGroup(r[face][0], r[face][1], 0);
}

export function propGeometry(d) {
  const g = new THREE.BufferGeometry();
  const ix = bytes(d.i);
  g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(bytes(d.p)), 3, true));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(d.n)), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(d.u)), 2, true));
  g.setIndex(new THREE.BufferAttribute(d.w === 16 ? new Uint16Array(ix) : new Uint32Array(ix), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// Runs `frame(dt, time)` only while the element is on screen and the tab is visible.
export function loop(el, frame) {
  let seen = false, id = 0, last = 0;
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frame(dt, now / 1000);
    id = requestAnimationFrame(tick);
  };
  const update = () => {
    const on = seen && !document.hidden;
    if (on && !id) { last = performance.now(); id = requestAnimationFrame(tick); }
    if (!on && id) { cancelAnimationFrame(id); id = 0; }
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; update(); }, { rootMargin: '80px' }).observe(el);
  document.addEventListener('visibilitychange', update);
}

export function makeRenderer(canvas, opts = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, ...opts });
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  return r;
}

export function fit(renderer, camera, canvas, onSize) {
  const run = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    onSize?.(w, h);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(run).observe(canvas);
  run();
}

// One object on a turntable. Drag sideways or use the arrow keys.
export class Turntable {
  constructor(canvas, { yaw = 0.5, pitch = 0.12, distance = 4.4, y = 0 } = {}) {
    this.canvas = canvas;
    this.renderer = makeRenderer(canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
    this.yaw = this.toYaw = yaw;
    this.pitch = this.toPitch = pitch;
    this.touched = false;
    fit(this.renderer, this.camera, canvas, (w, h) => {
      this.camera.position.set(0, y, distance * Math.max(1, (h / w) * 1.05));
      this.camera.lookAt(0, y, 0);
    });
    this.#listen();
    loop(canvas, (dt) => {
      if (!this.touched && !calm) this.toYaw += dt * 0.35;
      const k = 1 - Math.exp(-dt * 12);
      this.yaw += (this.toYaw - this.yaw) * k;
      this.pitch += (this.toPitch - this.pitch) * k;
      this.pivot.rotation.set(this.pitch, this.yaw, 0);
      this.renderer.render(this.scene, this.camera);
    });
  }

  turn(dx, dy) {
    this.touched = true;
    this.toYaw += dx;
    this.toPitch = THREE.MathUtils.clamp(this.toPitch + dy, -0.5, 1);
  }

  #listen() {
    const c = this.canvas;
    let at = null;
    c.addEventListener('pointerdown', (e) => { at = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!at) return;
      this.turn((e.clientX - at[0]) * 0.01, (e.clientY - at[1]) * 0.006);
      at = [e.clientX, e.clientY];
    });
    for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { at = null; });
    c.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-0.3, 0], ArrowRight: [0.3, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
      if (!d) return;
      e.preventDefault();
      this.turn(...d);
    });
  }
}
