// The playable farm at the top of the page. Every mesh and texture comes from Don't Drop the Cow!
import * as THREE from 'three';
import { calm, fit, getTexture, loop, makeRenderer, setFace, voxelGeometry } from './lib.js';

const SPECIES = ['vaca', 'cerdo', 'oveja', 'cabra', 'gallina', 'pato', 'conejo'];
const COATS = ['normal', 'normal', 'normal', 'manchas', 'dorado', 'rayas', 'helado', 'arcoiris', 'galaxia'];
const START = [['vaca', 'normal'], ['cerdo', 'normal'], ['oveja', 'normal'], ['pato', 'dorado']];
const SIZE = { vaca: 1.5, cerdo: 1.6, oveja: 1.5, cabra: 1.6, gallina: 1.7, pato: 1.7, conejo: 1.6 };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export async function startFarm({ canvas, button, count, best, status, data }) {
  const renderer = makeRenderer(canvas);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#bfe3f7', 70, 190);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);

  const pixel = { pixel: true };
  const [mapNames, coatNames] = [['granja', 'campo', 'base', 'prado', 'tienda'], [...new Set(COATS)]];
  const maps = Object.fromEntries(await Promise.all(mapNames.map(async (n) => [`mapa_${n}`, await getTexture(`g/mapa_${n}.png`, pixel)])));
  const coats = Object.fromEntries(await Promise.all(coatNames.map(async (n) => [n, await getTexture(`g/granja_${n}.png`, pixel)])));
  const flat = (map) => new THREE.MeshLambertMaterial({ map, flatShading: true });
  const pieceMat = Object.fromEntries(Object.entries(maps).map(([k, t]) => [k, flat(t)]));
  const coatMat = Object.fromEntries(Object.entries(coats).map(([k, t]) => [k, [flat(t)]]));

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight('#f6fbff', '#b9bf9a', 2));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.3);
  sun.position.set(-26, 44, 34);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -30, near: 1, far: 150 });
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);

  /* ---------- scenery ---------- */
  scene.add(ground());
  const place = (name, x, z, { s = 1, ry = 0, y = 0 } = {}) => {
    const d = data[name];
    const g = (place.cache[name] ??= voxelGeometry(d));
    const m = new THREE.Mesh(g, pieceMat[d.atlas]);
    m.position.set(x, y - g.boundingBox.min.y * s, z);
    m.scale.setScalar(s);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  place.cache = {};
  const world = buildWorld(place, data);
  const clouds = makeClouds(scene);
  makeHedge(scene);

  /* ---------- animals ---------- */
  const geo = {};
  const animal = (name, coat, face = 'tranquilo') => {
    const key = `${name}-${face}`;
    const make = (f) => (geo[`${name}-${f}`] ??= voxelGeometry(data[name], f));
    const g = make(face), s = SIZE[name] ?? 1, b = g.boundingBox;
    const m = new THREE.Mesh(g, coatMat[coat]);
    m.scale.setScalar(s);
    m.castShadow = m.receiveShadow = true;
    const o = new THREE.Group();
    m.position.set(-((b.min.x + b.max.x) / 2) * s, -b.min.y * s, -((b.min.z + b.max.z) / 2) * s);
    o.add(m);
    const box = data[name].tope ?? (b.max.y - b.min.y);
    return Object.assign(o, {
      name: key, w: (b.max.x - b.min.x) * s, h: box * s * 0.93, squash: 0,
      face(f) { m.geometry = make(f); },
    });
  };
  // Heads and ears stick up, so stack on the back instead of the bounding box.
  for (const n of SPECIES) data[n].tope = backHeight(data[n]);

  const tower = new THREE.Group();
  scene.add(tower);
  let stack = [], hanging = null, falling = null, loose = [], over = 0, sway = 0, view = 0;
  let record = 0;
  try { record = Number(localStorage.getItem('cow-best')) || 0; } catch { /* storage can be blocked */ }

  const balloon = makeBalloon();
  scene.add(balloon);

  const topY = () => stack.reduce((y, a) => y + a.h, 0);
  const topX = () => (stack.length ? stack[stack.length - 1].x : 0);

  const hud = () => {
    count.textContent = stack.length;
    best.textContent = record;
  };
  const hang = () => {
    const n = stack.length;
    hanging = animal(pick(SPECIES), n > 4 ? pick(COATS) : pick(COATS.slice(0, 5)));
    hanging.rotation.y = rand(-0.5, 0.5);
    hanging.t = rand(0, 6);
    scene.add(hanging);
  };
  const put = (a, x) => {
    a.x = x;
    a.y = topY();
    stack.push(a);
    tower.add(a);
    a.position.set(x, a.y, 0);
  };
  const reset = (first) => {
    for (const a of [...stack, ...loose]) a.removeFromParent();
    stack = []; loose = []; over = 0;
    (first ? START : START.slice(0, 1)).forEach(([n, c], i) => {
      const a = animal(n, c, first && i === 3 ? 'contento' : 'tranquilo');
      a.rotation.y = [0.42, -0.35, 0.3, -0.5][i];
      put(a, [0, 0.25, -0.15, 0.2][i]);
    });
    if (!hanging) hang();
    hud();
  };

  const drop = () => {
    if (!hanging || falling || over) return;
    falling = hanging;
    hanging = null;
    falling.v = 0;
    falling.face('asustado');
  };
  const land = () => {
    const a = falling, prev = stack[stack.length - 1];
    const dx = a.position.x - prev.x, room = (a.w + prev.w) * 0.3;
    if (Math.abs(dx) > room) return miss(a, Math.sign(dx));
    falling = null;
    const perfect = Math.abs(dx) < 0.42;
    a.removeFromParent();
    put(a, perfect ? prev.x : a.position.x);
    a.squash = 1;
    a.face('contento');
    setTimeout(() => { if (!over) a.face('tranquilo'); }, 900);
    if (stack.length > record) {
      record = stack.length;
      try { localStorage.setItem('cow-best', record); } catch { /* storage can be blocked */ }
    }
    status.textContent = perfect ? `Perfect! ${stack.length} high.` : `${stack.length} high.`;
    hud();
    hang();
  };
  const miss = (a, side) => {
    status.textContent = `Dropped it at ${stack.length} high. New tower!`;
    falling = null;
    over = 2.2;
    a.vel = new THREE.Vector3(side * 5, -4, 3);
    a.spin = side * -5;
    loose.push(a);
    for (const b of stack) {
      const p = b.getWorldPosition(new THREE.Vector3());
      b.removeFromParent();
      scene.add(b);
      b.position.copy(p);
      b.vel = new THREE.Vector3(side * rand(1, 4) + rand(-2, 2), rand(3, 8), rand(1, 6));
      b.spin = rand(-4, 4);
      b.face('mareado');
      loose.push(b);
    }
    stack = [];
  };

  button.addEventListener('click', drop);
  canvas.addEventListener('click', drop);

  /* ---------- camera: tower on the right on wide screens ---------- */
  // On phones the text fills the top 410 px, so the camera keeps the hanging animal just below it.
  let dist = 43, swing = 6.5, follow = 9.5;
  fit(renderer, camera, canvas, (w, h) => {
    const wide = w > 860;
    dist = wide ? 43 : 62;
    swing = wide ? 6.5 : 5;
    follow = wide ? 9.5 : 3.9;
    camera.setViewOffset(w, h, wide ? -w * 0.13 : 0, wide ? h * 0.02 : h / 2 - 499, w, h);
  });

  reset(true);

  let started = !calm;
  button.addEventListener('click', () => { started = true; }, { once: true });
  loop(canvas, (dt, t) => {
    const top = topY();
    if (hanging) {
      if (started) hanging.t += dt * (1.35 + Math.min(1.1, stack.length * 0.05));
      const s = Math.sin(hanging.t);
      hanging.position.set(topX() + s * swing, top + 2.8 + Math.cos(hanging.t * 2) * 0.35, 0);
      hanging.rotation.z = -Math.cos(hanging.t) * 0.12;
      balloon.position.set(hanging.position.x, hanging.position.y + hanging.h, 0);
    } else {
      balloon.position.y += dt * 9;
    }
    if (falling) {
      falling.v += 46 * dt;
      falling.position.y -= falling.v * dt;
      falling.rotation.z *= 0.9;
      if (falling.position.y <= top) land();
    }
    for (const a of loose) {
      a.vel.y -= 32 * dt;
      a.position.addScaledVector(a.vel, dt);
      a.rotation.z += a.spin * dt;
      if (a.position.y < 0.2) {
        a.position.y = 0.2;
        a.vel.set(a.vel.x * 0.5, Math.abs(a.vel.y) * 0.35, a.vel.z * 0.5);
        a.spin *= 0.4;
      }
    }
    if (over) {
      over -= dt;
      if (over <= 0) reset(false);
    }
    // The higher the tower, the more it sways.
    if (!calm) sway = Math.sin(t * 1.5) * Math.min(0.05, 0.004 * stack.length);
    stack.forEach((a, i) => {
      const lean = sway * a.y;
      a.position.x = a.x + lean * (0.3 + i * 0.07);
      a.rotation.z = -sway * (1 + i * 0.12);
      a.squash = Math.max(0, a.squash - dt * 3.2);
      const q = Math.sin(a.squash * Math.PI) * 0.22;
      a.scale.set(1 + q * 0.6, 1 - q, 1 + q * 0.6);
    });
    view += (Math.max(0, top - follow) - view) * (1 - Math.exp(-dt * 3));
    camera.position.set(-4, 10.6 + view, dist + view * 0.15);
    camera.lookAt(0, 7.6 + view, 0);
    if (!calm) {
      world.blades.rotation.z += dt * 0.5;
      for (const c of clouds) { c.position.x += dt * c.userData.v; if (c.position.x > 110) c.position.x = -110; }
    }
    renderer.render(scene, camera);
  });
  canvas.closest('.hero').classList.add('ready');
  return { drop, shot: () => { renderer.render(scene, camera); return canvas.toDataURL('image/png'); } };
}

// Highest flat area of the body, ignoring thin parts such as ears and horns.
function backHeight(d) {
  const g = voxelGeometry(d, 'tranquilo'), p = g.attributes.position, b = g.boundingBox;
  const bins = new Map();
  const ix = g.index.array;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (const gr of g.groups) {
    for (let i = gr.start; i < gr.start + gr.count; i += 3) {
      A.fromBufferAttribute(p, ix[i]); B.fromBufferAttribute(p, ix[i + 1]); C.fromBufferAttribute(p, ix[i + 2]);
      if (Math.abs(A.y - B.y) > 0.01 || Math.abs(A.y - C.y) > 0.01) continue;
      const area = Math.abs((B.x - A.x) * (C.z - A.z) - (B.z - A.z) * (C.x - A.x)) / 2;
      const y = Math.round(A.y * 10) / 10;
      bins.set(y, (bins.get(y) ?? 0) + area);
    }
  }
  const foot = (b.max.x - b.min.x) * (b.max.z - b.min.z);
  const mid = (b.max.y + b.min.y) / 2;
  let best = b.max.y;
  for (const [y, a] of bins) if (y > mid && a > foot * 0.16) best = Math.max(best === b.max.y ? 0 : best, y);
  return best - b.min.y;
}

function ground() {
  const n = 256, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  const greens = ['#79c24b', '#82cb52', '#74bb47', '#8bd45a'], sand = ['#e2c48a', '#d9b97d', '#eacf98'];
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let j = 0; j < n; j += 2) {
    for (let i = 0; i < n; i += 2) {
      const mid = n / 2 + 26 + Math.sin(j * 0.045) * 14;
      const path = j > n / 2 - 52 && Math.abs(i - mid) < 5 + r() * 3;
      x.fillStyle = path ? sand[Math.floor(r() * 3)] : greens[Math.floor(r() * r() * 4)];
      x.fillRect(i, j, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshLambertMaterial({ map: t }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function buildWorld(place, data) {
  place('granero', -9, -34, { ry: 0.35 });
  place('molino', 31, -62, { ry: -0.45 });
  const blades = place('molino_aspas', 31, -62, { ry: -0.45 });
  // Same offset as in the game: 20.2 studs up and 5.6 in front of the tower.
  blades.position.set(31 - Math.sin(0.45) * 5.6, 20.2, -62 + Math.cos(0.45) * 5.6);
  place('carro', -9, -11, { ry: 0.6 });
  place('pacas', 12, -10, { ry: -0.4 });
  place('calabazas', 9, -3, { ry: 0.3 });
  for (const [x, z, s] of [[-40, -30, 1.1], [-34, -44, 1.3], [7, -50, 1.2], [38, -40, 1.2], [33, -22, 1], [-22, -46, 1.1], [17, -24, 0.8], [-46, -14, 1]]) place('arbol', x, z, { s, ry: x });
  for (const [x, z] of [[-18, -14], [22, -16], [34, -14], [-30, -8], [6, -24]]) place('arbusto', x, z, { ry: x });
  for (const [n, x, z] of [['margaritas', -7, 3], ['amapolas', 6, 6], ['flores', -10, 1], ['margaritas', 15, 2], ['hierba_alta', 11, 7], ['amapolas', -15, -3], ['flores', 20, -6], ['hierba_alta', -5, 8], ['margaritas', 24, 1], ['flores', 4, -13]]) place(n, x, z, { ry: x * 2 });
  const b = data.valla, g = place('valla', -8, -17);
  const w = (g.geometry.boundingBox.max.x - g.geometry.boundingBox.min.x) || 4;
  g.removeFromParent();
  if (b) for (let i = -4; i <= 6; i++) if (i !== 1) place('valla', i * w * 1.0, -18);
  return { blades };
}

function makeClouds(scene) {
  const m = new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false });
  const g = new THREE.BoxGeometry(1, 1, 1);
  return [[-60, 38, -110, 1.3], [-14, 46, -120, 0.9], [30, 34, -115, 1.2], [70, 44, -110, 1], [-95, 30, -120, 1.1]].map(([x, y, z, s], k) => {
    const c = new THREE.Group();
    for (const [bx, by, w, h] of [[0, 0, 18, 3], [-2, 2.5, 11, 3], [3, 4.5, 6, 2.5], [10, -0.5, 7, 2]]) {
      const b = new THREE.Mesh(g, m);
      b.position.set(bx * s, by * s, 0);
      b.scale.set(w * s, h * s, 4);
      c.add(b);
    }
    c.position.set(x, y, z);
    c.userData.v = 0.5 + k * 0.12;
    scene.add(c);
    return c;
  });
}

function makeHedge(scene) {
  const colors = ['#4f9a3d', '#5bab45', '#67b84d', '#458b38'];
  const list = [];
  for (let i = 0; i < 90; i++) list.push([-130 + i * 3 + ((i * 37) % 5), 5 + ((i * 53) % 9), -72 - ((i * 29) % 26), 5 + ((i * 17) % 6)]);
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), list.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach(([x, h, z, w], i) => {
    m.makeScale(w, h, 8).setPosition(x, h / 2, z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(colors[i % 4]));
  });
  scene.add(mesh);
}

function makeBalloon() {
  const o = new THREE.Group();
  const red = new THREE.MeshLambertMaterial({ color: '#df4a3c', flatShading: true });
  const cream = new THREE.MeshLambertMaterial({ color: '#fff0cf', flatShading: true });
  const dark = new THREE.MeshLambertMaterial({ color: '#4a2a1e' });
  const box = (w, h, d, y, m) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.y = y;
    b.castShadow = true;
    o.add(b);
  };
  box(0.14, 2, 0.14, 1, dark);
  box(0.6, 0.4, 0.6, 2, red);
  for (const [y, w] of [[2.4, 1.2], [2.8, 2], [3.4, 2.6], [4.2, 2.8], [5, 2.4], [5.5, 1.5]]) {
    box(w, 0.82, w, y, red);
    box(w * 0.36, 0.83, w + 0.04, y, cream);
    box(w + 0.04, 0.83, w * 0.36, y, cream);
  }
  return o;
}
