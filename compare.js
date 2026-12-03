/* Tabs + before/after fuel map comparison.
   Images are positioned at their native pixel scale against a 5888 x 4416 reference frame,
   anchored top-left, so maps of slightly different sizes (e.g. the 2022 target) stay aligned.
   Drop real files into images/ and they replace the placeholders; no code change needed. */
import { FUEL } from './fuel.js';

const $ = id => document.getElementById(id);
const REF_W = 5888, REF_H = 4416;
const IMAGES = [
  { label: '2022 target data', src: 'images/2022_target_data.png' },
  { label: '2022 prediction',  src: 'images/2022_prediction.png' },
  { label: '2023 prediction',  src: 'images/2023_prediction.png' },
  { label: '2024 prediction',  src: 'images/2024_prediction.png' },
  { label: '2025 prediction',  src: 'images/2025_prediction.png' },
].map(m => ({ ...m, src: new URL(m.src, import.meta.url).href }));

/* ---------- tabs ---------- */
const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
function selectTab(name, save = true) {
  tabs.forEach(t => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('[data-panel]').forEach(el => { el.hidden = el.dataset.panel !== name; });
  if (save) {                                   // keep ?tab= in the URL so a reload restores the tab
    const url = new URL(location.href);
    if (name === 'embed') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', name);
    }
    history.replaceState(history.state, '', url);
  }
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t.dataset.tab));
  t.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    next.focus(); selectTab(next.dataset.tab);
  });
});

const initialTab = new URLSearchParams(location.search).get('tab');
if (tabs.some(t => t.dataset.tab === initialTab)) selectTab(initialTab, false);

/* ---------- comparison viewer ---------- */
const frame = $('cmp-frame'), grip = $('cmp-grip');
const sides = {
  l: { sel: $('cmp-left'),  img: $('cmp-img-l'), tag: $('cmp-tag-l') },
  r: { sel: $('cmp-right'), img: $('cmp-img-r'), tag: $('cmp-tag-r') },
};

function placeholder(label, i) {
  const h = i * 70 + 30;
  return 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${REF_W}" height="${REF_H}" viewBox="0 0 ${REF_W} ${REF_H}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},65%,80%)"/>` +
    `<stop offset="1" stop-color="hsl(${h + 70},60%,52%)"/></linearGradient>` +
    `<pattern id="p" width="368" height="368" patternUnits="userSpaceOnUse"><path d="M368 0H0V368" fill="none" stroke="#0003" stroke-width="8"/></pattern></defs>` +
    `<rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#p)"/>` +
    `<text x="50%" y="46%" text-anchor="middle" font-family="sans-serif" font-size="340" font-weight="700" fill="#000a">${label}</text>` +
    `<text x="50%" y="56%" text-anchor="middle" font-family="sans-serif" font-size="200" fill="#0008">placeholder</text></svg>`);
}

function setImage(side, idx) {
  const { img, tag } = sides[side], m = IMAGES[idx];
  delete img.dataset.ph;
  tag.textContent = m.label;
  img.alt = m.label + ' surface fuel map';
  img.onload = () => {
    img.style.width = img.naturalWidth / REF_W * 100 + '%';
    img.style.height = img.naturalHeight / REF_H * 100 + '%';
  };
  img.onerror = () => {                        // file missing: fall back to a placeholder
    img.onerror = null;
    img.dataset.ph = '1';
    tag.textContent = m.label + ' (placeholder)';
    img.src = placeholder(m.label, idx);
  };
  img.src = m.src;
}

let pos = 50;
function setPos(p) {
  pos = Math.min(100, Math.max(0, p));
  frame.style.setProperty('--pos', pos + '%');
  grip.setAttribute('aria-valuenow', Math.round(pos));
}

let dragging = false;
const fromEvent = e => { const r = frame.getBoundingClientRect(); setPos((e.clientX - r.left) / r.width * 100); };
frame.addEventListener('pointerdown', e => { dragging = true; frame.setPointerCapture(e.pointerId); fromEvent(e); queueInspect(e); });
frame.addEventListener('pointermove', e => { if (dragging) fromEvent(e); queueInspect(e); });
frame.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') showPixel(null); });
['pointerup', 'pointercancel'].forEach(t => frame.addEventListener(t, () => { dragging = false; }));
grip.addEventListener('keydown', e => {
  const step = e.shiftKey ? 10 : 2;
  const next = { ArrowLeft: pos - step, ArrowRight: pos + step, Home: 0, End: 100 }[e.key];
  if (next !== undefined) { e.preventDefault(); setPos(next); }
});

const options = IMAGES.map((m, i) => `<option value="${i}">${m.label}</option>`).join('');
for (const side of ['l', 'r']) {
  sides[side].sel.innerHTML = options;
  sides[side].sel.addEventListener('change', () => setImage(side, +sides[side].sel.value));
}
$('cmp-swap').addEventListener('click', () => {
  const a = sides.l.sel.value, b = sides.r.sel.value;
  sides.l.sel.value = b; sides.r.sel.value = a;
  setImage('l', +b); setImage('r', +a);
});

$('cmp-legend').innerHTML = FUEL.map(([code, color, label]) =>
  `<li><i class="sw" style="background:${color}"></i><span><b>${code}</b> ${label}</span></li>`).join('');

/* ---------- pixel inspector: read the color under the cursor, highlight its legend entry ---------- */
const readout = $('cmp-readout');
const HINT = 'Hover over (or drag across) the map to identify the fuel class under the cursor.';
const byColor = new Map();                    // 0xRRGGBB -> legend entries sharing that color
for (const f of FUEL) {
  const k = parseInt(f[1].slice(1), 16);
  if (!byColor.has(k)) byColor.set(k, []);
  byColor.get(k).push(f);
}
const probe = document.createElement('canvas');
probe.width = probe.height = 1;
const pctx = probe.getContext('2d', { willReadFrequently: true });
pctx.imageSmoothingEnabled = false;
let canRead = true, queued = false, pending = null;

/* Copy just the one pixel under the cursor into a 1x1 canvas; the full image is never redrawn. */
function samplePixel(e) {
  const r = frame.getBoundingClientRect();
  const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
  const side = fx * 100 < pos ? 'l' : 'r', img = sides[side].img;
  if (img.dataset.ph) return { placeholder: true };
  const x = Math.floor(fx * REF_W), y = Math.floor(fy * REF_H);   // native pixel (images are top-left anchored)
  if (!img.naturalWidth || x < 0 || y < 0 || x >= img.naturalWidth || y >= img.naturalHeight) return null;
  pctx.clearRect(0, 0, 1, 1);
  pctx.drawImage(img, x, y, 1, 1, 0, 0, 1, 1);
  const [R, G, B, A] = pctx.getImageData(0, 0, 1, 1).data;
  return { x, y, R, G, B, A, label: IMAGES[+sides[side].sel.value].label };
}

function showPixel(p) {
  const card = (swatch, main, meta) => {
    readout.innerHTML = `<i class="sw${swatch ? '' : ' empty'}"${swatch ? ` style="background:${swatch}"` : ''}></i>` +
      `<div><div class="px-main">${main}</div><div class="px-meta">${meta}</div></div>`;
  };
  if (!p) return card('', HINT, '');
  if (p.placeholder) return card('', 'Placeholder image', 'No pixel data to read.');
  const where = `Pixel (${p.x}, ${p.y}) in ${p.label} · rgb(${p.R}, ${p.G}, ${p.B})`;
  if (!p.A) return card('', 'No data (transparent)', where);
  const hits = byColor.get((p.R << 16) | (p.G << 8) | p.B);
  if (!hits) return card(`rgb(${p.R},${p.G},${p.B})`, 'No legend match', where);
  card(hits[0][1], hits.map(h => `<div><b>${h[0]}</b> ${h[2]}</div>`).join(''),
    where + (hits.length > 1 ? ' · these classes share a color, so the pixel cannot tell them apart' : ''));
}

function queueInspect(e) {
  if (!canRead) return;
  pending = e;
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    try { showPixel(samplePixel(pending)); }
    catch (err) {                                // tainted canvas, e.g. page opened from disk
      canRead = false;
      readout.textContent = 'Pixel inspection is unavailable because the browser blocked reading image pixels. Serve the folder over http instead of opening it from disk.';
    }
  });
}
showPixel(null);

sides.l.sel.value = 0; sides.r.sel.value = 1;   // 2022 target vs 2022 prediction
setImage('l', 0); setImage('r', 1);
setPos(50);
