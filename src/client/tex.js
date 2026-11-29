// Procedural textures (canvas): terrain albedo + normal maps, bark, wood, leaves, fronds, grass blades, dinosaur skins, particles.
(function () {
  'use strict';
  function hash(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  // tileable value noise: lattice period P
  function tn(x, y, P, s) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const w = (i) => ((i % P) + P) % P; const a = hash(w(ix), w(iy), s), b = hash(w(ix + 1), w(iy), s), c = hash(w(ix), w(iy + 1), s), d = hash(w(ix + 1), w(iy + 1), s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
  function tf(u, v, base, oct, s) { let t = 0, a = 1, n = 0, f = base; for (let i = 0; i < oct; i++) { t += a * tn(u * f, v * f, f, s + i * 31); n += a; a *= .5; f *= 2; } return t / n; }
  // cellular (worley) tileable distance, for scales/pebbles
  function cell(u, v, P, s) { const x = u * P, y = v * P, ix = Math.floor(x), iy = Math.floor(y); let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = ix + i, cy = iy + j, wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P; const px = cx + hash(wx, wy, s), py = cy + hash(wx, wy, s + 7), d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    return [d1, d2]; }
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function fill(w, h, fn) { const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = fn(x / w, y / h, x, y), k = (y * w + x) * 4; d[k] = o[0]; d[k + 1] = o[1]; d[k + 2] = o[2]; d[k + 3] = o[3] == null ? 255 : o[3]; }
    g.putImageData(img, 0, 0); return c; }
  function tex(c, o) { o = o || {}; const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; if (o.srgb !== false) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; if (o.rep) t.repeat.set(o.rep[0], o.rep[1]); return t; }
  // height function -> tangent-space normal map
  function normalFrom(w, hfn, str) { const H = new Float32Array(w * w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) H[y * w + x] = hfn(x / w, y / w);
    const at = (x, y) => H[((y + w) % w) * w + ((x + w) % w)];
    return fill(w, w, (u, v, x, y) => { const dx = (at(x + 1, y) - at(x - 1, y)) * str, dy = (at(x, y + 1) - at(x, y - 1)) * str; const l = Math.hypot(dx, dy, 1); return [(-dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255]; }); }
  const cache = {};
  const C = (h) => new THREE.Color(h);
  const mix = (a, b, t) => a + (b - a) * t;
  function rgb(c, k) { return [Math.min(255, c.r * 255 * k), Math.min(255, c.g * 255 * k), Math.min(255, c.b * 255 * k)]; }
  // ---- terrain layers ----
  function terrainSet(pal, frost) {
    const key = 'ter' + pal.grass + pal.rock + pal.sand + (frost ? 1 : 0); if (cache[key]) return cache[key]; const N = 256;
    const g1 = C(pal.grass), g2 = C(pal.grass2), rk = C(pal.rock), sd = C(pal.sand), dirt = C(frost ? 0x8a8a8a : 0x6a5236);
    const grass = fill(N, N, (u, v) => { const n = tf(u, v, 4, 4, 1), b = tn(u * 64, v * 64, 64, 9), c2 = tn(u * 128, v * 128, 128, 4); const t = n * .7 + b * .3; const c = g1.clone().lerp(g2, Math.min(1, Math.max(0, t * 1.4 - .3)));
      if (frost) return rgb(C(0xe8eef4).lerp(C(0xc8d4e0), n), .92 + c2 * .1); return rgb(c, .72 + b * .35 + (c2 > .8 ? .15 : 0)); });
    const dirtC = fill(N, N, (u, v) => { const n = tf(u, v, 6, 4, 2), [d1] = cell(u, v, 24, 5); const peb = d1 < .28 ? .25 : 0; return rgb(dirt.clone().lerp(C(0x9a8060), n * .5 + peb), .75 + n * .4 + peb); });
    const rock = fill(N, N, (u, v) => { const n = tf(u, v, 4, 5, 3), str = Math.sin((v * 8 + n * 3) * Math.PI * 2) * .5 + .5, [d1, d2] = cell(u, v, 8, 11); const crack = d2 - d1 < .05 ? .6 : 1;
      return rgb(rk.clone().lerp(C(0xb8b0a0), n * .35 + str * .12), (.62 + n * .55) * crack); });
    const sand = fill(N, N, (u, v) => { const n = tf(u, v, 8, 3, 4), r = tn(u * 160, v * 160, 160, 3), rip = Math.sin((u * 14 + n * 2) * Math.PI * 2) * .5 + .5; return rgb(sd, .82 + r * .18 + rip * .06); });
    const nrm = normalFrom(N, (u, v) => { const [d1] = cell(u, v, 16, 21); return tf(u, v, 8, 4, 17) * .7 + d1 * .5; }, 3.2);
    const out = { grass: tex(grass), dirt: tex(dirtC), rock: tex(rock), sand: tex(sand), normal: tex(nrm, { srgb: false }) };
    out.normal.encoding = THREE.LinearEncoding; return cache[key] = out; }
  // ---- bark, wood, leaves ----
  function bark(col) { const key = 'bark' + col; if (cache[key]) return cache[key]; const c = C(col);
    const t = tex(fill(128, 256, (u, v) => { const n = tf(u, v * .25, 8, 4, 5), s = Math.abs(Math.sin((u * 10 + tn(u * 8, v * 2, 8, 2) * 1.5) * Math.PI)); return rgb(c, .55 + n * .5 + s * .2); }));
    return cache[key] = t; }
  function barkNormal() { if (cache.barkN) return cache.barkN; const t = tex(normalFrom(128, (u, v) => Math.abs(Math.sin((u * 10 + tn(u * 8, v * 2, 8, 2) * 1.5) * Math.PI)) * .8 + tf(u, v, 8, 3, 9) * .4, 2.5), { srgb: false }); t.encoding = THREE.LinearEncoding; return cache.barkN = t; }
  function wood() { if (cache.wood) return cache.wood; const t = tex(fill(256, 256, (u, v) => { const n = tf(u, v, 4, 3, 8), g = Math.sin((u * 30 + n * 6) * Math.PI * 2) * .5 + .5, plank = (Math.floor(v * 6) % 2) ? .9 : 1, seam = (v * 6) % 1 < .03 ? .45 : 1; return rgb(C(0x7a5232), (.65 + g * .25 + n * .3) * plank * seam); })); return cache.wood = t; }
  function leaves(col) { const key = 'lv' + col; if (cache[key]) return cache[key]; const c = C(col);
    const t = tex(fill(128, 128, (u, v) => { const [d1, d2] = cell(u, v, 12, 3), n = tf(u, v, 4, 3, 6); const e = Math.min(1, (d2 - d1) * 5); return rgb(c.clone().lerp(C(0xc8e070), (1 - d1) * .25), .5 + e * .55 + n * .25); }));
    return cache[key] = t; }
  // frond (palm / tree fern / cycad leaf) with alpha: central rib + leaflets
  function frond(col) { const key = 'fr' + col; if (cache[key]) return cache[key]; const c = canvas(64, 256), g = c.getContext('2d'), cc = C(col);
    g.clearRect(0, 0, 64, 256); for (let i = 0; i < 46; i++) { const y = 8 + i * 5.3, len = 30 * Math.sin(Math.min(1, (i + 3) / 49) * Math.PI) + 2, k = .75 + (i % 3) * .12;
      g.strokeStyle = `rgb(${cc.r * 255 * k | 0},${cc.g * 255 * k | 0},${cc.b * 255 * k | 0})`; g.lineWidth = 3.2; g.beginPath(); g.moveTo(32, y); g.quadraticCurveTo(32 - len * .6, y + 4, 32 - len, y + 12); g.stroke(); g.beginPath(); g.moveTo(32, y); g.quadraticCurveTo(32 + len * .6, y + 4, 32 + len, y + 12); g.stroke(); }
    g.strokeStyle = '#5a4a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, 256); g.stroke(); const t = tex(c, { clamp: true }); return cache[key] = t; }
  function grassBlades(col, dry) { const key = 'gb' + col + (dry ? 1 : 0); if (cache[key]) return cache[key]; const c = canvas(128, 128), g = c.getContext('2d'), cc = C(col);
    // soft blades: base colour close to the ground (no dark roots), lighter tips, gentle per-blade variation
    for (let i = 0; i < 44; i++) { const x = 6 + Math.random() * 116, h = 46 + Math.random() * 78, bend = (Math.random() - .5) * 34, k = .86 + Math.random() * .26, w = 1.6 + Math.random() * 2.2;
      const top = cc.clone().lerp(C(dry ? 0xf0e0a0 : 0xe4f0a0), .25 + Math.random() * .3), bot = cc.clone().multiplyScalar(.82);
      const gr = g.createLinearGradient(0, 128, 0, 128 - h); gr.addColorStop(0, `rgb(${bot.r * 255 * k | 0},${bot.g * 255 * k | 0},${bot.b * 255 * k | 0})`); gr.addColorStop(1, `rgb(${Math.min(255, top.r * 255 * k) | 0},${Math.min(255, top.g * 255 * k) | 0},${Math.min(255, top.b * 255 * k) | 0})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + bend * .3, 128 - h * .6, x + bend, 128 - h); g.quadraticCurveTo(x + bend * .3 + w * .3, 128 - h * .6, x + w, 128); g.fill(); }
    const t = tex(c, { clamp: true }); return cache[key] = t; }
  // leaf cluster card with alpha: dozens of small overlapping leaves, dense (opaque) in the middle, ragged at the edge
  function leafCluster() { const key = 'lc'; if (cache[key]) return cache[key]; const c = canvas(256, 256), g = c.getContext('2d'); const r = (a) => Math.random() * a;
    g.clearRect(0, 0, 256, 256); g.fillStyle = 'rgb(150,160,140)'; g.beginPath(); g.arc(128, 128, 26, 0, 7); g.fill();
    for (let i = 0; i < 230; i++) { const a = r(6.283), d = Math.pow(Math.random(), .7) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, L = 11 + r(9), W = 4.5 + r(3), ang = a + (Math.random() - .5) * 1.6, k = 150 + r(105) - d * .35;
      g.save(); g.translate(x, y); g.rotate(ang); const gr = g.createLinearGradient(-L, 0, L, 0); gr.addColorStop(0, `rgb(${k * .78 | 0},${k * .86 | 0},${k * .7 | 0})`); gr.addColorStop(1, `rgb(${Math.min(255, k * 1.08) | 0},${Math.min(255, k * 1.12) | 0},${k * .86 | 0})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -W, L, 0); g.quadraticCurveTo(0, W, -L, 0); g.fill(); g.strokeStyle = `rgba(60,70,40,.35)`; g.lineWidth = .8; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
    const t = tex(c, { clamp: true }); return cache[key] = t; }
  // ---- dinosaur skin: u along the body (tail->snout), v around (0 = back, .5 = belly) ----
  const PATTERN = { galli: 'speckle', para: 'bands', dilo: 'stripes', stego: 'blotch', allo: 'stripes', pachy: 'spots', carno: 'blotch', anky: 'scutes', trike: 'blotch', rex: 'mottle', raptor: 'stripes', bary: 'stripes', brachi: 'mottle', ptera: 'plain', spino: 'bands', theri: 'speckle', utah: 'stripes', edmo: 'bands', styra: 'blotch', giga: 'mottle', argo: 'mottle', mega: 'stripes' };
  function skin(spId, cols) { const key = 'sk' + spId; if (cache[key]) return cache[key]; const back = C(cols[0]), belly = C(cols[1]), mark = C(cols[2]), pat = PATTERN[spId] || 'mottle', s = spId.length * 7 + spId.charCodeAt(0);
    const t = tex(fill(512, 128, (u, v) => { const top = Math.cos(v * Math.PI * 2) * .5 + .5; // 1 back, 0 belly
      const bl = Math.min(1, Math.max(0, (top - .38) * 3.2)); const c = belly.clone().lerp(back, bl); const n = tf(u, v, 8, 4, s), fine = tn(u * 128, v * 64, 64, s + 3);
      let m = 0; const ue = u * 40 + n * 2.5;
      if (pat === 'stripes') m = (Math.sin(ue * Math.PI) > .35 ? 1 : 0) * Math.min(1, top * 1.8);
      else if (pat === 'bands') m = (Math.sin(u * 18 * Math.PI + n * 4) > .55 ? .8 : 0) * Math.min(1, top * 1.6);
      else if (pat === 'spots' || pat === 'speckle') { const [d1] = cell(u, v, pat === 'spots' ? 22 : 48, s); m = (d1 < (pat === 'spots' ? .32 : .22) ? 1 : 0) * Math.min(1, top * 1.8); }
      else if (pat === 'blotch') m = (tf(u, v, 6, 3, s + 9) > .58 ? .85 : 0) * Math.min(1, top * 1.5);
      else if (pat === 'scutes') { const [d1, d2] = cell(u, v, 26, s); m = d2 - d1 < .08 ? .7 : 0; }
      else if (pat === 'mottle') m = Math.max(0, tf(u, v, 10, 4, s + 5) - .5) * 1.6 * top;
      c.lerp(mark, Math.min(.85, m)); const k = .78 + n * .32 + fine * .12; return rgb(c, k); }));
    return cache[key] = t; }
  function scaleNormal() { if (cache.scN) return cache.scN; const t = tex(normalFrom(128, (u, v) => { const [d1, d2] = cell(u, v, 16, 77); return Math.min(1, (d2 - d1) * 3) * .8 + tf(u, v, 8, 2, 5) * .3; }, 2.2), { srgb: false }); t.encoding = THREE.LinearEncoding; return cache.scN = t; }
  function rockTex() { if (cache.rockT) return cache.rockT; const t = tex(fill(128, 128, (u, v) => { const n = tf(u, v, 4, 5, 33); return [n * 255, n * 255, n * 255]; })); return cache.rockT = t; }
  function sprite(kind) { const key = 'sp' + kind; if (cache[key]) return cache[key]; const c = canvas(64, 64), g = c.getContext('2d');
    if (kind === 'flash') { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(.25, 'rgba(255,200,90,.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,220,140,.8)'; g.lineWidth = 3; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .3; g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * 31, 32 + Math.sin(a) * 31); g.stroke(); } }
    else { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
    const t = new THREE.CanvasTexture(c); return cache[key] = t; }
  function waterNormal() { if (cache.wN) return cache.wN; const t = tex(normalFrom(256, (u, v) => tf(u, v, 6, 4, 91) * .7 + Math.sin((u + tf(u, v, 3, 2, 5) * .3) * Math.PI * 12) * .06, 4), { srgb: false }); t.encoding = THREE.LinearEncoding; return cache.wN = t; }
  function cloth() { if (cache.cloth) return cache.cloth; const t = tex(fill(128, 128, (u, v) => { const w = (Math.sin(u * 128 * Math.PI) * Math.sin(v * 128 * Math.PI)) * .5 + .5, n = tf(u, v, 4, 3, 2); return [200 * (.8 + w * .1 + n * .2), 185 * (.8 + w * .1 + n * .2), 150 * (.8 + w * .1 + n * .2)]; })); return cache.cloth = t; }
  window.PS_TEX = { waterNormal, cloth, terrainSet, bark, barkNormal, wood, leaves, leafCluster, frond, grassBlades, skin, scaleNormal, rockTex, sprite, tf, tn, hash };
})();
