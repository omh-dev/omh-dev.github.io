import { getJSON } from './lib.js';

const $ = (s, r = document) => r.querySelector(s);

/* before / after slider: drag anywhere on the picture, or use the arrow keys */
const range = $('#cmp-range'), cmp = $('#cmp');
const show = () => cmp.style.setProperty('--x', `${range.value}%`);
const slide = (e) => {
  const b = cmp.getBoundingClientRect();
  range.value = ((e.clientX - b.left) / b.width) * 100;
  show();
};
range.addEventListener('input', show);
cmp.addEventListener('pointerdown', (e) => { cmp.setPointerCapture(e.pointerId); slide(e); });
cmp.addEventListener('pointermove', (e) => { if (cmp.hasPointerCapture(e.pointerId)) slide(e); });

/* window gallery */
const big = $('#win-img'), title = $('#win-name'), text = $('#win-text');
$('#win-list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const o of $('#win-list').querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
  big.src = `win/${b.dataset.v}.webp`;
  big.alt = `${b.textContent.trim()} window in Don't Drop the Cow!`;
  title.textContent = b.textContent.trim();
  text.textContent = b.dataset.text;
});

/* copy buttons */
for (const b of document.querySelectorAll('[data-copy]')) {
  const label = b.textContent;
  b.addEventListener('click', async () => {
    let ok = true;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
    } catch {
      const r = document.createRange();
      r.selectNodeContents($(b.dataset.from));
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      ok = document.execCommand('copy');
    }
    b.textContent = ok ? 'Copied!' : 'Press Ctrl+C';
    setTimeout(() => { b.textContent = label; }, 2000);
  });
}

/* 3D: each part loads by itself, and its picture stays in place if something fails */
const safely = (name, run) => run().catch((e) => console.error(`${name} did not start`, e));
let farmData;
const meshes = () => (farmData ??= getJSON('g/granja.json'));

safely('farm', async () => {
  const [{ startFarm }, data] = await Promise.all([import('./farm.js'), meshes()]);
  window.farm = await startFarm({
    canvas: $('#farm'), button: $('#drop'), count: $('#count'), best: $('#best'), status: $('#status'), data,
  });
});

const near = (el, run) => {
  const o = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    run();
  }, { rootMargin: '700px' });
  o.observe(el);
};
near($('#animals'), () => safely('animals', async () => (await import('./viewers.js')).animals($('#animals'), await meshes())));
near($('#props'), () => safely('props', async () => (await import('./viewers.js')).props($('#props'))));
