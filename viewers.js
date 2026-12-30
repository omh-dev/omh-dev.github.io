// The two viewers further down: pixel animals and textured props.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getJSON, getTexture, propGeometry, setFace, Turntable, voxelGeometry } from './lib.js';

const $ = (s) => document.querySelector(s);

// Marks one button of a group as chosen and reports its value.
export function choices(root, onPick) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    for (const o of root.querySelectorAll('button[data-v]')) o.setAttribute('aria-pressed', String(o === b));
    onPick(b.dataset.v, b);
  });
}

export async function animals(root, data) {
  const stage = new Turntable(root.querySelector('canvas'), { yaw: 0.55, pitch: 0.16, distance: 5.2 });
  stage.scene.add(new THREE.HemisphereLight('#ffffff', '#c9bfd6', 2.2));
  const sun = new THREE.DirectionalLight('#fff3df', 1.7);
  sun.position.set(-3, 5, 5);
  stage.scene.add(sun);
  const mat = new THREE.MeshLambertMaterial({ flatShading: true });
  const wire = new THREE.MeshBasicMaterial({ color: '#2a1712', wireframe: true, transparent: true, opacity: 0.75 });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), [mat]);
  const lines = new THREE.Mesh(mesh.geometry, [wire]);
  lines.visible = false;
  stage.pivot.add(mesh, lines);
  const coats = {}, state = { animal: 'vaca', face: 'contento' };
  const tri = root.querySelector('[data-tri]');

  const model = () => {
    mesh.geometry.dispose();
    const g = voxelGeometry(data[state.animal], state.face);
    const c = g.boundingBox.getCenter(new THREE.Vector3()), s = 1.08 / g.boundingSphere.radius;
    mesh.geometry = lines.geometry = g;
    for (const m of [mesh, lines]) { m.scale.setScalar(s); m.position.copy(c).multiplyScalar(-s); }
    tri.textContent = data[state.animal].tri.toLocaleString('en-US');
  };
  const coat = async (n) => {
    state.coat = n;
    coats[n] ??= getTexture(`g/granja_${n}.png`, { pixel: true });
    const t = await coats[n];
    if (state.coat !== n) return;
    mat.map = t;
    mat.needsUpdate = true;
  };
  model();
  await coat('normal');
  choices(root.querySelector('[data-pick=animal]'), (v) => { state.animal = v; model(); });
  choices(root.querySelector('[data-pick=coat]'), coat);
  choices(root.querySelector('[data-pick=face]'), (v) => { state.face = v; setFace(mesh.geometry, v); });
  const mesher = root.querySelector('[data-wire]');
  mesher.addEventListener('click', () => {
    lines.visible = !lines.visible;
    mesher.setAttribute('aria-pressed', String(lines.visible));
  });
  root.classList.add('ready');
}

export async function props(root) {
  const stage = new Turntable(root.querySelector('canvas'), { yaw: 0.45, pitch: 0.14, distance: 4.3 });
  const { renderer, scene } = stage;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.1;
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.75;
  for (const [c, i, ...p] of [['#fff0db', 2.6, -3, 4, 4], ['#cfe2ff', 1.3, 4, 1, -3]]) {
    const l = new THREE.DirectionalLight(c, i);
    l.position.set(...p);
    scene.add(l);
  }
  const mesh = new THREE.Mesh();
  // Mesh view: lines over a solid copy, so the far side stays hidden.
  const lines = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: '#3a2015', wireframe: true, transparent: true, opacity: 0.7 }));
  lines.visible = false;
  stage.pivot.add(mesh, lines);
  const cache = {}, state = { name: 'farol', look: 'finished' };
  const wait = root.querySelector('[data-wait]');

  const load = (n, glows) => (cache[n] ??= (async () => {
    const [d, color, normal, orm, emis] = await Promise.all([
      getJSON(`p/${n}.json`), getTexture(`p/${n}_color.webp`), getTexture(`p/${n}_normal.webp`, { color: false }),
      getTexture(`p/${n}_orm.webp`, { color: false }), glows ? getTexture(`p/${n}_emis.webp`) : null,
    ]);
    // The files use the glTF convention: texture rows start at the top.
    for (const t of [color, normal, orm, emis]) if (t) { t.flipY = false; t.needsUpdate = true; }
    const finished = new THREE.MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
    if (emis) { finished.emissiveMap = emis; finished.emissive.set('#fff'); }
    return {
      geometry: propGeometry(d), tri: d.tri,
      looks: {
        finished,
        clay: new THREE.MeshStandardMaterial({ color: '#d9c7ae', roughness: 0.85 }),
        wire: new THREE.MeshStandardMaterial({ color: '#f3e3c6', roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
        color: new THREE.MeshBasicMaterial({ map: color, toneMapped: false }),
        normal: new THREE.MeshBasicMaterial({ map: normal, toneMapped: false }),
      },
    };
  })());

  const show = async (b) => {
    const { v: n, glow, studio, text } = b.dataset;
    state.name = n;
    wait.hidden = false;
    try {
      const m = await load(n, glow === '1');
      if (state.name !== n) return;
      mesh.geometry = lines.geometry = m.geometry;
      mesh.material = m.looks[state.look];
      $('#prop-name').textContent = b.querySelector('b').textContent;
      $('#prop-text').textContent = text;
      $('#prop-tri').textContent = m.tri.toLocaleString('en-US');
      $('#prop-studio').textContent = studio;
      wait.hidden = true;
    } catch (e) {
      delete cache[n];
      wait.textContent = 'This model did not load. Try it again.';
      console.error(e);
    }
  };
  choices(root.querySelector('[data-pick=prop]'), (v, b) => show(b));
  choices(root.querySelector('[data-pick=look]'), async (v) => {
    state.look = v;
    lines.visible = v === 'wire';
    mesh.material = (await load(state.name)).looks[v];
  });
  await show(root.querySelector('[data-pick=prop] [aria-pressed=true]'));
  root.classList.add('ready');
}
