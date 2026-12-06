/* Tessera channel viewer.
   Tiles are listed in data/tiles.json. Each tile file is an ES module whose default
   export is a nested array [row][col][channel] of floats (H x W x 128).
   A tile is only fetched when it is selected. */

   const $ = id => document.getElementById(id);
   const cv = $('cv'), ctx = cv.getContext('2d');
   const ov = $('ov'), octx = ov.getContext('2d');
   const slider = $('slider'), picker = $('tile'), statusEl = $('status'), meta = $('meta');
   const vbody = $('vbody'), pxhead = $('pxhead'), pxcolor = $('pxcolor');
   const NAMES = ['Red', 'Green', 'Blue'];
   const COLORS = ['#e5484d', '#30a46c', '#3e63dd'];
   const OV_SCALE = 8;   // overlay canvas resolution relative to the tile grid
   const HINT = 'Hover over the image to inspect a pixel. Click to pin it. Click again or press Escape to release.';

   const cache = new Map();   // tile id -> prepared tile
   let tile = null, token = 0, hover = null, pinned = null;

   function setStatus(msg, isError = false) {
     statusEl.textContent = msg;
     statusEl.classList.toggle('error', isError);
   }

   /* Map a raw value to 0-255 using a channel's range. */
   function toByte(v, l, h) {
     const t = (v - l) / (h - l);
     return Math.round(t <= 0 ? 0 : t >= 1 ? 255 : t * 255);
   }

   function fmt(v) {
     const t = v.toFixed(1);
     return t[0] === '-' ? '−' + t.slice(1) : t;
   }

   /* Validate, flatten, and compute a robust 2nd to 98th percentile range per channel. */
   function prepare(arr) {
     if (!Array.isArray(arr) || !Array.isArray(arr[0]) || !Array.isArray(arr[0][0]) || arr[0][0].length < 3)
       throw new Error('Expected a [row][col][channel] array with at least 3 channels.');
     const H = arr.length, W = arr[0].length, C = arr[0][0].length;
     const flat = new Float32Array(H * W * C);
     for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < C; k++) flat[i++] = arr[y][x][k];
     const lo = new Float32Array(C), hi = new Float32Array(C), n = H * W, buf = new Float32Array(n);
     for (let k = 0; k < C; k++) {
       for (let p = 0; p < n; p++) buf[p] = flat[p * C + k];
       buf.sort();
       lo[k] = buf[Math.floor(n * 0.02)];
       hi[k] = buf[Math.min(n - 1, Math.floor(n * 0.98))];
       if (hi[k] - lo[k] < 1e-9) hi[k] = lo[k] + 1e-9;
     }
     return { H, W, C, flat, lo, hi };
   }

   async function getTile(entry) {
     if (cache.has(entry.id)) return cache.get(entry.id);
     const mod = await import(new URL('data/' + entry.file, import.meta.url).href);
     const t = prepare(mod.default);
     cache.set(entry.id, t);
     return t;
   }

   async function show(entry) {
     const mine = ++token;
     setStatus('Loading ' + entry.label + '…');
     try {
       const t = await getTile(entry);
       if (mine !== token) return;            // a newer selection superseded this one
       tile = t; hover = pinned = null;
       cv.width = t.W; cv.height = t.H;
       ov.width = t.W * OV_SCALE; ov.height = t.H * OV_SCALE;
       cv.style.aspectRatio = ov.style.aspectRatio = t.W + ' / ' + t.H;
       slider.max = Math.max(0, t.C - 3);
       slider.value = Math.min(+slider.value, +slider.max);
       $('maxlabel').textContent = slider.max;
       meta.textContent = entry.label + ': ' + t.W + ' × ' + t.H + ' pixels, ' + t.C +
         ' channels. Three consecutive channels are shown as red, green, and blue.';
       history.replaceState(null, '', '#' + entry.id);
       setStatus('');
       render();
     } catch (err) {
       if (mine === token) setStatus('Could not load ' + entry.file + '. ' + err.message, true);
     }
   }

   function render() {
     if (!tile) return;
     const { W, H, C, flat, lo, hi } = tile, s = +slider.value;
     const img = ctx.createImageData(W, H), d = img.data;
     for (let p = 0; p < W * H; p++) {
       for (let k = 0; k < 3; k++) d[p * 4 + k] = toByte(flat[p * C + s + k], lo[s + k], hi[s + k]);
       d[p * 4 + 3] = 255;
     }
     ctx.putImageData(img, 0, 0);
     updatePanel();
   }

   /* Value table and color swatch for the pinned pixel, else the hovered one. */
   function updatePanel() {
     if (!tile) return;
     const { W, C, flat, lo, hi } = tile, s = +slider.value, pt = pinned || hover, rgb = [];
     vbody.innerHTML = NAMES.map((name, k) => {
       const c = s + k;
       let val = '—', mapped = '—', bar = '';
       if (pt) {
         const v = flat[(pt.y * W + pt.x) * C + c], b = toByte(v, lo[c], hi[c]);
         rgb.push(b); val = fmt(v); mapped = b;
         bar = '<span class="bar-mini"><i style="width:' + (b / 255 * 100) + '%;background:' + COLORS[k] + '"></i></span>';
       }
       return '<tr><td><i class="dot" style="background:' + COLORS[k] + '"></i>' + name + ', channel ' + c + '</td>' +
         '<td class="num">' + val + '</td><td class="num">' + fmt(lo[c]) + ' to ' + fmt(hi[c]) + '</td>' +
         '<td class="num">' + mapped + bar + '</td></tr>';
     }).join('');
     if (pt) {
       const hex = '#' + rgb.map(b => b.toString(16).padStart(2, '0')).join('');
       pxhead.textContent = (pinned ? 'Pinned pixel (' : 'Pixel (') + pt.x + ', ' + pt.y + ')';
       pxcolor.innerHTML = '<span class="sw" style="background:rgb(' + rgb.join(',') + ')"></span>'; // rgb(' + rgb.join(', ') + ') ' + hex;
     } else {
       pxhead.textContent = HINT;
       pxcolor.textContent = '';
     }
     octx.clearRect(0, 0, ov.width, ov.height);
     if (pt) {
       const x = pt.x * OV_SCALE + 1.5, y = pt.y * OV_SCALE + 1.5, w = OV_SCALE - 3;
       octx.lineWidth = 3; octx.strokeStyle = '#000'; octx.strokeRect(x, y, w, w);
       octx.lineWidth = 1.5; octx.strokeStyle = '#fff'; octx.strokeRect(x, y, w, w);
     }
   }

   function pixelAt(e) {
     if (!tile) return null;
     const { W, H } = tile, b = cv.getBoundingClientRect(), sc = Math.min(b.width / W, b.height / H);
     const x = Math.floor((e.clientX - b.left - (b.width - W * sc) / 2) / sc);
     const y = Math.floor((e.clientY - b.top - (b.height - H * sc) / 2) / sc);
     return x < 0 || y < 0 || x >= W || y >= H ? null : { x, y };
   }
   const same = (a, b) => (!a && !b) || (a && b && a.x === b.x && a.y === b.y);

   cv.addEventListener('pointermove', e => {
     const p = pixelAt(e);
     if (!same(p, hover)) { hover = p; updatePanel(); }
   });
   cv.addEventListener('pointerleave', () => { hover = null; updatePanel(); });
   cv.addEventListener('click', e => {
     const p = pixelAt(e);
     if (!p) return;
     pinned = same(p, pinned) ? null : p;
     updatePanel();
   });
   document.addEventListener('keydown', e => {
     if (e.key === 'Escape' && pinned) { pinned = null; updatePanel(); }
   });

   slider.addEventListener('input', render);
  //  cv.addEventListener('wheel', e => {   // only while the pointer is over the image
  //    e.preventDefault();
  //    slider.value = Math.min(+slider.max, Math.max(0, +slider.value + (e.deltaY > 0 ? 1 : -1)));
  //    render();
  //  }, { passive: false });

   (async function init() {
     try {
       const res = await fetch(new URL('data/tiles.json', import.meta.url));
       if (!res.ok) throw new Error('data/tiles.json returned ' + res.status + '.');
       const tiles = (await res.json()).tiles;
       if (!tiles || !tiles.length) throw new Error('data/tiles.json lists no tiles.');
       picker.innerHTML = tiles.map(t => '<option value="' + t.id + '">' + t.label + '</option>').join('');
       picker.disabled = false;
       const start = tiles.find(t => t.id === location.hash.slice(1)) || tiles[0];
       picker.value = start.id;
       picker.addEventListener('change', () => show(tiles.find(t => t.id === picker.value)));
       show(start);
     } catch (err) {
       meta.textContent = '';
       setStatus('Could not load the tile list. ' + err.message +
         ' If you opened index.html directly from disk, serve the folder over http instead.', true);
     }
   })();
