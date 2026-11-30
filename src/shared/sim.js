// Primal Shores — shared simulation: terrain, dinosaur bodies/hitboxes, AI and hunt rules.
// Runs in the browser (offline single-player) and on the Node server (authoritative multiplayer).
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.PS_DATA;
  const { SPECIES, PART_MULT, WEAK_PARTS, HUNTS, REGIONS } = D;
  const SP_IDS = Object.keys(SPECIES);
  // ---------- RNG / noise ----------
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function strSeed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function hash2(x, z, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }
  function vnoise(x, z, s) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz; const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
  function fbm(x, z, s, o) { let t = 0, a = 1, f = 1, n = 0; for (let i = 0; i < o; i++) { t += a * vnoise(x * f, z * f, s + i * 17); n += a; a *= .5; f *= 2.03; } return t / n; }
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // ---------- Terrain ----------
  // 1 km open map: hills, mesas with cliffs, lakes, a river, rim mountains, camp, stands, hides, landmarks, trees and rocks.
  const T_SIZE = 1024, T_STEP = 2, T_N = Math.round(T_SIZE / T_STEP) + 1, T_HALF = T_SIZE / 2;
  const PLAY_R = 455;   // walkable radius for hunters and dinosaurs
  const WATER = 2.6;    // water surface height (terrain heights include +4 offset)
  const CELL = 16, GN = Math.ceil(T_SIZE / CELL);
  // region styles: hills, cliff (mesa) amount, lakes, river, rim height, forest density, tree kind weights [broad, conifer, palm, dead, cycad]
  const STYLE = [
    { hills: 1, cliff: .55, lakes: .35, river: 1, rim: 1, forest: 1, kinds: [4, 1, 3, 0, 3], lm: ['bones', 'arch', 'ruins', 'nest', 'monolith'] },
    { hills: 1.25, cliff: 1.1, lakes: .15, river: 0, rim: 1.3, forest: .6, kinds: [1, 4, 0, 4, 1], lm: ['bones', 'arch', 'monolith', 'ruins', 'bones'] },
    { hills: .55, cliff: .2, lakes: 1.1, river: 1, rim: .8, forest: 1.25, kinds: [3, 0, 2, 1, 4], lm: ['ruins', 'bones', 'nest', 'monolith', 'arch'] },
    { hills: 1.35, cliff: .8, lakes: .3, river: 1, rim: 1.5, forest: .8, kinds: [0, 6, 0, 1, 0], lm: ['bones', 'monolith', 'arch', 'ruins', 'bones'] },
    { hills: 1, cliff: .9, lakes: .45, river: 0, rim: 1.7, forest: .55, kinds: [1, 0, 2, 4, 2], lm: ['bones', 'bones', 'monolith', 'arch', 'nest'] }];
  // landmark collision circles in local space [x, z, r]
  const LM_COL = { bones: [[-9, 0, 2.2], [-5, 3.2, .5], [-5, -3.2, .5], [-2, 3.6, .5], [-2, -3.6, .5], [1, 3.6, .5], [1, -3.6, .5], [4, 3.2, .5], [4, -3.2, .5]],
    arch: [[0, 8.5, 3.2], [0, -8.5, 3.2]], ruins: [0, 1, 2, 3, 4, 5, 6, 7].map(i => [Math.cos(i / 8 * 6.283) * 9, Math.sin(i / 8 * 6.283) * 9, 1.1]),
    monolith: [[0, 0, 2.8], [5, 3, 1.4]], nest: [], camp: [[6, -3, 2.4], [-5, -6, 1], [-6.2, -4.8, .9], [0, 0, .7]] };
  const terrainCache = {}, cacheKeys = [];
  function terrain(seed, region) {
    region = region | 0; const key = seed + ':' + region; if (terrainCache[key]) return terrainCache[key];
    const g = new Float32Array(T_N * T_N), s = seed % 100000, SY = STYLE[region] || STYLE[0], rng = mulberry(s * 7 + region * 131 + 1);
    const rvOff = (rng() < .5 ? -1 : 1) * (135 + rng() * 80), rvPh = rng() * 6.283, rvA = 45 + rng() * 35, rvAng = rng() * Math.PI, ca = Math.cos(rvAng), sa = Math.sin(rvAng);
    const riverD = (x, z) => { const u = x * ca + z * sa, v = -x * sa + z * ca; return Math.abs(v - (rvOff + Math.sin(u / 170 + rvPh) * rvA + Math.sin(u / 61 + rvPh * 2) * 14)); };
    const raw = (x, z) => { const r = Math.hypot(x, z);
      let h = 3 + (fbm(x / 240, z / 240, s, 5) - .45) * 30 * SY.hills + (fbm(x / 48, z / 48, s + 99, 3) - .5) * 5;
      const m = fbm(x / 170, z / 170, s + 31, 3); h += (sm(.6, .63, m) * 15 + sm(.7, .725, m) * 9) * SY.cliff;          // mesas with cliff edges
      const lk = fbm(x / 140, z / 140, s + 57, 3); h -= sm(.6, .74, lk) * 20 * SY.lakes;                                   // lake basins
      const ridge = 1 - Math.abs(fbm(x / 90, z / 90, s + 7, 4) * 2 - 1); h += (ridge * ridge * 55 + 18) * sm(395, 490, r) * SY.rim; // rim mountains
      if (SY.river) { const f = sm(24, 7, riverD(x, z)) * (1 - sm(380, 430, r)); h = h * (1 - f) + -5.5 * f; }
      return h; };
    // features: camp in the middle, stands on high ground, hides at forest edges, landmarks
    const camp = { x: 0, z: 0 }; let campH = Math.max(raw(0, 0), WATER - 4 + 3.5);
    const flat = [{ x: 0, z: 0, r: 34, h: campH }];
    const slope = (x, z) => Math.abs(raw(x + 4, z) - raw(x - 4, z)) + Math.abs(raw(x, z + 4) - raw(x, z - 4));
    const far = (list, x, z, d) => list.every(q => Math.hypot(q.x - x, q.z - z) > d);
    const cands = []; for (let x = -400; x <= 400; x += 26) for (let z = -400; z <= 400; z += 26) { const jx = x + (rng() - .5) * 16, jz = z + (rng() - .5) * 16, r = Math.hypot(jx, jz); if (r > 395 || r < 60) continue; const h = raw(jx, jz);
      if (h < WATER - 4 + 2.5 || slope(jx, jz) > 3.5 || (SY.river && riverD(jx, jz) < 40)) continue; cands.push({ x: jx, z: jz, h, q: h + rng() * 6 }); }
    cands.sort((a, b) => b.q - a.q);
    const stands = [{ x: 16, z: 8, h: campH }];
    for (const c of cands) { if (stands.length >= 7) break; if (far(stands, c.x, c.z, 135)) stands.push(c); }
    const pool = cands.slice().sort(() => rng() - .5);
    const lms = []; const types = SY.lm.slice();
    for (const c of pool) { if (lms.length >= types.length) break; if (far(lms, c.x, c.z, 150) && far(stands, c.x, c.z, 50) && Math.hypot(c.x, c.z) > 90) lms.push({ type: types[lms.length], x: c.x, z: c.z, h: c.h, rot: rng() * 6.283 }); }
    const hides = [];
    for (const c of pool) { if (hides.length >= 6) break; if (far(hides, c.x, c.z, 120) && far(stands, c.x, c.z, 60) && far(lms, c.x, c.z, 40) && Math.hypot(c.x, c.z) > 70) hides.push({ x: c.x, z: c.z, h: c.h, rot: rng() * 6.283 }); }
    stands.forEach((st, i) => { if (i) flat.push({ x: st.x, z: st.z, r: 8, h: raw(st.x, st.z) }); });
    hides.forEach(hd => flat.push({ x: hd.x, z: hd.z, r: 5, h: raw(hd.x, hd.z) }));
    lms.forEach(l => flat.push({ x: l.x, z: l.z, r: l.type === 'ruins' ? 14 : 11, h: raw(l.x, l.z) }));
    for (let j = 0; j < T_N; j++) for (let i = 0; i < T_N; i++) {
      const x = -T_HALF + i * T_STEP, z = -T_HALF + j * T_STEP; let h = raw(x, z);
      for (const f of flat) { const dx = x - f.x, dz = z - f.z; if (Math.abs(dx) > f.r * 1.8 || Math.abs(dz) > f.r * 1.8) continue; const k = sm(f.r * 1.7, f.r * .6, Math.hypot(dx, dz)); h = h * (1 - k) + f.h * k; }
      g[j * T_N + i] = Math.max(-14, h + 4);
    }
    const t = { seed, region, g, n: T_N, step: T_STEP, half: T_HALF, size: T_SIZE, playR: PLAY_R,
      h(x, z) { const fx = (x + T_HALF) / T_STEP, fz = (z + T_HALF) / T_STEP; let i = Math.floor(fx), j = Math.floor(fz);
        if (i < 0) i = 0; if (j < 0) j = 0; if (i > T_N - 2) i = T_N - 2; if (j > T_N - 2) j = T_N - 2;
        const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)), a = g[j * T_N + i], b = g[j * T_N + i + 1], c = g[(j + 1) * T_N + i], d = g[(j + 1) * T_N + i + 1];
        return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); },
      slope(x, z) { return (Math.abs(this.h(x + 1.5, z) - this.h(x - 1.5, z)) + Math.abs(this.h(x, z + 1.5) - this.h(x, z - 1.5))) / 3; } };
    t.camp = { x: camp.x, z: camp.z, y: t.h(camp.x, camp.z) };
    t.stands = stands.map(st => ({ x: st.x, z: st.z, y: t.h(st.x, st.z) + 4.6, g: t.h(st.x, st.z) }));
    t.hides = hides.map(hd => ({ x: hd.x, z: hd.z, y: t.h(hd.x, hd.z), rot: hd.rot }));
    t.landmarks = lms.map(l => ({ type: l.type, x: l.x, z: l.z, y: t.h(l.x, l.z), rot: l.rot }));
    t.landmarks.push({ type: 'camp', x: 0, z: 0, y: t.campY = t.h(0, 0), rot: 0 });
    t.riverD = SY.river ? riverD : null;
    // obstacles (shared so the server collides exactly like the client): t: 0 tree, 1 rock, 2 stand, 3 landmark part, 4 hide
    const obs = [], orng = mulberry(s * 13 + region + 5), kw = SY.kinds, ksum = kw.reduce((a, b) => a + b, 0);
    const clear = (x, z) => Math.hypot(x, z) < 40 || t.stands.some(q => Math.hypot(q.x - x, q.z - z) < 10) || t.hides.some(q => Math.hypot(q.x - x, q.z - z) < 7) || t.landmarks.some(q => Math.hypot(q.x - x, q.z - z) < (q.type === 'ruins' ? 16 : 13));
    for (let x = -T_HALF + 4; x < T_HALF; x += 7) for (let z = -T_HALF + 4; z < T_HALF; z += 7) {
      const px = x + (orng() - .5) * 6.5, pz = z + (orng() - .5) * 6.5, r = Math.hypot(px, pz); if (r > 500) continue; const h = t.h(px, pz); if (h < WATER + .7) { orng(); orng(); continue; }
      const sl = t.slope(px, pz), dens = sm(.47, .62, fbm(px / 115, pz / 115, s + 300, 3)) * .42 * SY.forest + .018, roll = orng(), sz = orng();
      if (clear(px, pz)) continue;
      if (sl < .75 && roll < dens * (r > 470 ? 1.6 : 1)) { let pick = orng() * ksum, k = 0; while (k < kw.length - 1 && pick > kw[k]) { pick -= kw[k]; k++; } const sc = .75 + sz * .8; obs.push({ t: 0, k, x: px, z: pz, y: h, s: sc, r: .42 * sc, ht: 7 * sc, rot: orng() * 6.283 }); }
      else if (roll > 1 - (.012 + Math.min(.06, sl * .03))) { const sc = .7 + sz * sz * 3.4; obs.push({ t: 1, k: 0, x: px, z: pz, y: h, s: sc, r: sc * 1.04, ht: sc * 1.1, rot: orng() * 6.283 }); }
    }
    t.stands.forEach((st, i) => obs.push({ t: 2, k: i, x: st.x, z: st.z, y: st.g, s: 1, r: 1.9, ht: 6 }));
    t.hides.forEach((hd, i) => { for (let a = 0; a < 5; a++) { const an = hd.rot + a / 5 * 4.4 + .9; obs.push({ t: 4, k: i, x: hd.x + Math.cos(an) * 2.3, z: hd.z + Math.sin(an) * 2.3, y: hd.y, s: 1, r: .45, ht: 1.6 }); } });
    t.landmarks.forEach(l => { const c = Math.cos(l.rot), sn = Math.sin(l.rot); for (const [lx, lz, lr] of LM_COL[l.type] || []) obs.push({ t: 3, k: 0, x: l.x + lx * c - lz * sn, z: l.z + lx * sn + lz * c, y: l.y, s: 1, r: lr, ht: l.type === 'nest' ? 1 : 12 }); });
    const grid = new Array(GN * GN); for (let i = 0; i < obs.length; i++) { const o = obs[i]; const rr = o.r + 2.5, i0 = Math.floor((o.x - rr + T_HALF) / CELL), i1 = Math.floor((o.x + rr + T_HALF) / CELL), j0 = Math.floor((o.z - rr + T_HALF) / CELL), j1 = Math.floor((o.z + rr + T_HALF) / CELL); // padded by the widest body so a body near a cell edge still sees the obstacle
      for (let a = Math.max(0, i0); a <= Math.min(GN - 1, i1); a++) for (let b = Math.max(0, j0); b <= Math.min(GN - 1, j1); b++) (grid[b * GN + a] = grid[b * GN + a] || []).push(o); }
    t.obs = obs;
    t.near = (x, z) => { const a = Math.floor((x + T_HALF) / CELL), b = Math.floor((z + T_HALF) / CELL); if (a < 0 || b < 0 || a >= GN || b >= GN) return null; return grid[b * GN + a] || null; };
    terrainCache[key] = t; cacheKeys.push(key); if (cacheKeys.length > 6) delete terrainCache[cacheKeys.shift()]; return t;
  }
  // push a circle (x,z,r) out of obstacles; returns [x,z]
  function pushOut(T, x, z, r, skipStand) { for (let it = 0; it < 3; it++) { let moved = false; const L = T.near(x, z); if (!L) break;
      for (const o of L) { if (skipStand != null && o.t === 2 && o.k === skipStand) continue; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + r; if (d < m) { if (d < 1e-4) { x += m; } else { x = o.x + dx / d * m; z = o.z + dz / d * m; } moved = true; } }
      if (!moved) break; } return [x, z]; }
  // hunter / animal ground movement with slope limit, deep-water block, obstacles and the map boundary
  // hunter / animal ground movement: sub-stepped (<= .3 m per step, so no big frame or network step can tunnel through a ridge,
  // bank or rock), slope limit at the centre AND at the leading edge of the body (so you stop with your body radius clear of a
  // wall instead of leaning into it), axis sliding along walls, deep-water block, obstacles and the map boundary
  function moveStep(T, x, z, nx, nz, r, maxSl, deep, lim, edge) { const h0 = T.h(x, z);
    const ok = (ax, az) => { const h = T.h(ax, az); if (h < WATER - deep) return false; const dh = h - h0, dl = Math.hypot(ax - x, az - z) || 1e-3;
      if (dh > 0 && dh / dl > maxSl && (T.slope(ax, az) > maxSl * .85 || dh / dl > maxSl * 1.4)) return false;
      const ux = (ax - x) / dl, uz = (az - z) / dl; for (const [cx, cz] of [[ux, uz], [ux * .7 - uz * .7, uz * .7 + ux * .7], [ux * .7 + uz * .7, uz * .7 - ux * .7]]) { // leading edge of the body
        if (!edge) break; const fx = ax + cx * r, fz = az + cz * r, rise = T.h(fx, fz) - Math.max(h, h0); if (rise > maxSl * 1.25 * r && rise > T.h(x + cx * r, z + cz * r) - h0 + 1e-3) return false; }
      return true; };
    let tx = nx, tz = nz; if (!ok(tx, tz)) { if (ok(nx, z)) { tx = nx; tz = z; } else if (ok(x, nz)) { tx = x; tz = nz; } else { tx = x; tz = z; } }
    [tx, tz] = pushOut(T, tx, tz, r); const rr = Math.hypot(tx, tz); if (rr > lim) { tx *= lim / rr; tz *= lim / rr; }
    if (T.h(tx, tz) < WATER - deep && T.h(x, z) >= WATER - deep) { tx = x; tz = z; } // never shoved into deep water
    { const dh = T.h(tx, tz) - h0, dl = Math.hypot(tx - x, tz - z); if (dl > 1e-4 && dh > 0 && dh / dl > maxSl * 1.4) { tx = x; tz = z; } } // obstacle push-out may not shove the body up a wall
    const inObs = (ax, az) => { for (const o of T.near(ax, az) || []) if (o.t !== 2 && Math.hypot(ax - o.x, az - o.z) < o.r + r * .8) return true; return false; };
    if (inObs(tx, tz) && !inObs(x, z)) { tx = x; tz = z; } // wedged between two obstacles: stay put
    if (api.trace) api.trace.push([tx, tz]); return [tx, tz]; }
  function moveBody(T, x, z, nx, nz, r, o) { o = o || {}; const maxSl = o.maxSlope || 1.05, deep = o.deep == null ? 1.1 : o.deep, lim = o.lim || PLAY_R;
    const dx = nx - x, dz = nz - z, n = Math.min(80, Math.max(1, Math.ceil(Math.hypot(dx, dz) / .3))); let cx = x, cz = z;
    const sl = Math.hypot(dx, dz) / n; for (let k = 1; k <= n; k++) { let gx = x + dx * k / n, gz = z + dz * k / n; { const ex = gx - cx, ez = gz - cz, el = Math.hypot(ex, ez); if (el > sl * 1.05) { gx = cx + ex / el * sl; gz = cz + ez / el * sl; } } // aim at the next point on the requested line, never more than one sub-step away
      const q = moveStep(T, cx, cz, gx, gz, r, maxSl, deep, lim, o.edge); if (Math.hypot(q[0] - cx, q[1] - cz) < 1e-5 && k > 1) { const q2 = moveStep(T, cx, cz, cx + dx / n, cz + dz / n, r, maxSl, deep, lim, o.edge); cx = q2[0]; cz = q2[1]; } else { cx = q[0]; cz = q[1]; } }
    return [cx, cz]; }
  // steepest local gradient (rise per metre) at a point, sampled over the 2 m heightfield cell scale
  // every kill pays: species value (size / danger) x body weight, +50% for a head / heart kill; herd animals pay less each
  // (small grazers least) so the big herds don't flood the economy
  function killCash(dn, weak) { const S = SPECIES[dn.sp]; const danger = S.beh === 'aggressive' ? 1.15 : S.beh === 'defensive' ? 1.05 : 1;
    const herd = dn.herd != null && !dn.trophy && !dn.boss ? (S.H < 2 ? .3 : S.H < 3 ? .45 : .6) : 1;
    return Math.max(10, Math.round(S.value * (dn.kg / ((S.kg[0] + S.kg[1]) / 2)) * danger * herd * (weak ? 1.5 : 1) * (dn.trophy ? 2.5 : 1) * (dn.boss ? 3 : 1) / 10) * 10); }
  // ---------- jeeps ----------
  // body = two circles (front / rear axle); same terrain rules as hunters: sub-stepped (<= .25 m), climb limit, deep-water
  // block, obstacles and the map edge. A blocked jeep stops dead (bounces back a little) instead of passing through.
  const JEEP = { r: 1.05, axle: 1.15, maxV: 100 / 3.6, revV: 6, acc: 8.5, brake: 17, drag: .1, roll: 1.4, turn: 1.15, mass: 1600, maxSlope: .8, deep: .75, wade: WATER - .3, hp: 220, seatY: 1.8, enterR: 4.6 };
  function jeepPts(x, z, h) { const c = Math.cos(h) * JEEP.axle, s = Math.sin(h) * JEEP.axle; return [[x + c, z + s], [x - c, z - s]]; }
  function jeepFree(T, x, z, h, ox, oz, dinos) { // can the jeep body sit at (x,z,h) having come from (ox,oz)?
    if (Math.hypot(x, z) > PLAY_R - 2) return false; const pts = jeepPts(x, z, h), o0 = jeepPts(ox, oz, h);
    for (let i = 0; i < 2; i++) { const [px, pz] = pts[i], g = T.h(px, pz); if (g < WATER - JEEP.deep) return false;
      const [qx, qz] = o0[i], dl = Math.hypot(px - qx, pz - qz), dh = g - T.h(qx, qz); if (dl > 1e-4 && dh > 0 && dh / dl > JEEP.maxSlope * 1.6 && T.slope(px, pz) > JEEP.maxSlope) return false;
      for (const o of T.near(px, pz) || []) if (Math.hypot(px - o.x, pz - o.z) < o.r + JEEP.r) return false; }
    for (const o of T.near(x, z) || []) if (Math.hypot(x - o.x, z - o.z) < o.r + JEEP.r) return false; // middle of the body too
    const hf = T.h(pts[0][0], pts[0][1]), hb = T.h(pts[1][0], pts[1][1]); if (Math.abs(hf - hb) / (2 * JEEP.axle) > 1.15) return false; // would stand on its nose / tail on a cliff
    if (dinos) for (const d of dinos) { if (d.st === 'dead' || d.alt > 2) continue; const br = Math.min(1.6, Math.max(.45, body(d.sp, d.size).H * .32)); if (Math.abs(d.x - x) + Math.abs(d.z - z) > 12) continue; for (const [px, pz] of pts) if (Math.hypot(px - d.x, pz - d.z) < br + JEEP.r * .8) { jeepFree.dino = d; return 'dino'; } }
    return true; }
  function jeepPose(T, j) { const [f, b] = jeepPts(j.x, j.z, j.h), hf = T.h(f[0], f[1]), hb = T.h(b[0], b[1]); const sx = -Math.sin(j.h) * .9, sz = Math.cos(j.h) * .9, hl = T.h(j.x + sx, j.z + sz), hr = T.h(j.x - sx, j.z - sz);
    j.y = Math.max((hf + hb) / 2, Math.min(hf, hb) + .1, WATER - JEEP.deep); j.pitch = Math.atan2(hf - hb, 2 * JEEP.axle); j.roll = Math.atan2(hl - hr, 1.8); }
  // advance a jeep one tick from its driver's input; returns impact speed if it hit something
  function driveJeep(T, j, inp, dt, dinos, ram) { inp = inp || {}; const th = Math.max(-1, Math.min(1, +inp.th || 0)), st = Math.max(-1, Math.min(1, +inp.st || 0)), br = !!inp.b;
    const wade = T.h(j.x, j.z) < JEEP.wade, top = JEEP.maxV * (wade ? .45 : 1), slope = (T.h(...jeepPts(j.x, j.z, j.h)[0]) - T.h(...jeepPts(j.x, j.z, j.h)[1])) / (2 * JEEP.axle);
    if (br) j.v -= Math.sign(j.v) * Math.min(Math.abs(j.v), JEEP.brake * dt);
    else if (th > 0) j.v += (j.v < 0 ? JEEP.brake : JEEP.acc * (1 - .55 * Math.max(0, j.v) / JEEP.maxV)) * th * dt; // pulls hard off the line, tapers near 100 km/h else if (th < 0) j.v += (j.v > 0 ? -JEEP.brake : -JEEP.acc * .7) * -th * dt;
    else j.v -= Math.sign(j.v) * Math.min(Math.abs(j.v), JEEP.roll * dt);
    j.v -= j.v * JEEP.drag * dt * (wade ? 4 : 1) + slope * 4.5 * dt; j.v = Math.max(-JEEP.revV, Math.min(top, j.v)); if (Math.abs(j.v) < .02 && !th) j.v = 0;
    { const nh = j.h + st * JEEP.turn * Math.max(-1, Math.min(1, j.v / 4)) * Math.min(dt, .1) * Math.max(1, dt / .1) * (1 - Math.min(.58, Math.abs(j.v) / 48)); if (jeepFree(T, j.x, j.z, nh, j.x, j.z) === true) j.h = nh; } // never swing the body into a rock / wall
    const L = j.v * dt, n = Math.max(1, Math.ceil(Math.abs(L) / .25)); let hit = 0;
    for (let k = 0; k < n; k++) { const nx = j.x + Math.cos(j.h) * L / n, nz = j.z + Math.sin(j.h) * L / n, ok = jeepFree(T, nx, nz, j.h, j.x, j.z, dinos);
      if (ok === 'dino' && ram) { const r = ram(jeepFree.dino, Math.abs(j.v)); if (r === 'through' && jeepFree(T, nx, nz, j.h, j.x, j.z, dinos) === true) { j.x = nx; j.z = nz; continue; } if (r === 'bounce') { j.hitDino = true; break; } }
      if (ok === true) { j.x = nx; j.z = nz; } else { hit = ok === 'dino' ? 0 : Math.abs(j.v); j.v = ok === 'dino' ? j.v * .25 : -j.v * .2; j.hitDino = ok === 'dino'; break; } }
    if (jeepFree(T, j.x, j.z, j.h, j.x, j.z) !== true) jeepUnstick(T, j);
    jeepPose(T, j); return hit; }
  function jeepUnstick(T, j) { // safety net: a jeep that somehow overlaps a rock / cliff / deep water is moved to the nearest free spot
    for (let r = .5; r < 12; r += .5) for (let a = 0; a < 16; a++) { const x = j.x + Math.cos(a * .3927) * r, z = j.z + Math.sin(a * .3927) * r; if (jeepFree(T, x, z, j.h, x, z) === true) { j.x = x; j.z = z; j.v = 0; return true; } } return false; }
  function seatPos(j, seat) { const c = Math.cos(j.h), s = Math.sin(j.h), f = -.25, side = seat ? .48 : -.48; return [j.x + c * f - s * side, j.z + s * f + c * side]; }
  const PL_MOVE = { edge: 1 }; // hunters also test the leading edge of their body
  function grad(T, x, z) { const e = .5, gx = (T.h(x + e, z) - T.h(x - e, z)) / (2 * e), gz = (T.h(x, z + e) - T.h(x, z - e)) / (2 * e); return [gx, gz, Math.hypot(gx, gz)]; }
  // lowest the camera may ever be: clear of the terrain around the lens (near-plane radius) and above the water surface
  function camFloor(T, x, z) { let hm = T.h(x, z); for (let k = 0; k < 8; k++) { const a = k * .785; hm = Math.max(hm, T.h(x + Math.cos(a) * .35, z + Math.sin(a) * .35)); } return Math.max(hm + .4, WATER + .45); }
  // safety net: a hunter left standing on a cliff face slides down it; one that ends up in deep water, off the map or inside an
  // obstacle is put back on the last safe spot
  function settle(T, p, dt) { const nIt = dt == null ? 24 : Math.max(1, Math.min(24, Math.ceil(dt * 30))); for (let it = 0; it < nIt; it++) { const [gx, gz, g] = grad(T, p.x, p.z); if (g < 1.6) break; const q = moveStep(T, p.x, p.z, p.x - gx / g * .3, p.z - gz / g * .3, .4, 99, 1, PLAY_R); if (Math.hypot(q[0] - p.x, q[1] - p.z) < .01) break; p.x = q[0]; p.z = q[1]; } // slide at up to 9 m/s
    const [px, pz] = pushOut(T, p.x, p.z, .4); p.x = px; p.z = pz;
    const bad = !isFinite(p.x) || !isFinite(p.z) || T.h(p.x, p.z) < WATER - 1.15 || Math.hypot(p.x, p.z) > PLAY_R + .5 || (T.near(p.x, p.z) || []).some(o => o.t !== 2 && Math.hypot(p.x - o.x, p.z - o.z) < o.r * .9);
    if (bad && p.safe) { p.x = p.safe[0]; p.z = p.safe[1]; if (api.trace) api.trace.push(['snap', p.x, p.z]); } else if (!bad) p.safe = [p.x, p.z]; }
  function rockTop(o) { return o.s * .66; }
  // third-person chase camera behind a jeep: orbits with the view yaw / pitch, then is pulled in towards the jeep wherever
  // terrain, a rock or a trunk would come between them (never inside a hill) and kept above the ground / water.
  function chaseCam(T, j, yaw, pitch, dist) { dist = dist || 7.5; const F = [j.x, j.y + 2.3, j.z], el = Math.max(-.05, Math.min(1.1, .3 - pitch * .7)), ce = Math.cos(el);
    const D = [-ce * Math.cos(yaw), Math.sin(el), -ce * Math.sin(yaw)]; let L = 0;
    const bad = (x, y, z) => { if (y < camFloor(T, x, z)) return true; for (const o of T.near(x, z) || []) { if (o.t === 2 || o.t === 4) continue; if (Math.hypot(x - o.x, z - o.z) < o.r + .45 && y < o.y + Math.max(o.ht || 0, o.s ? rockTop(o) : 0) + .5) return true; } return false; };
    let hit = false; for (let t = .25; t < dist + .25 - 1e-6; t += .25) { const u = Math.min(t, dist); if (bad(F[0] + D[0] * u, F[1] + D[1] * u, F[2] + D[2] * u)) { hit = true; break; } L = u; }
    if (hit) L = Math.max(0, L - .3); const x = F[0] + D[0] * L, z = F[2] + D[2] * L; return { x, y: Math.max(F[1] + D[1] * L, camFloor(T, x, z)), z, dist: L }; }
  // ray vs tree trunks, rocks, stand legs and landmark parts (2D circles with a height range)
  function rayObs(T, o, d, maxT) { let best = Infinity; const seen = new Set(), hl = Math.hypot(d[0], d[2]); if (hl < 1e-4) return best;
    for (let t = 0; t <= maxT + CELL; t += CELL * .5) { const L = T.near(o[0] + d[0] * Math.min(t, maxT), o[2] + d[2] * Math.min(t, maxT)); if (!L) continue;
      for (const ob of L) { if (seen.has(ob)) continue; seen.add(ob); if (ob.t === 4 || ob.t === 2) continue;
        const fx = o[0] - ob.x, fz = o[2] - ob.z, a = d[0] * d[0] + d[2] * d[2], b = 2 * (fx * d[0] + fz * d[2]), c = fx * fx + fz * fz - ob.r * ob.r * (ob.t === 0 ? .8 : 1), disc = b * b - 4 * a * c; if (disc < 0) continue;
        const th = (-b - Math.sqrt(disc)) / (2 * a); if (th < 0 || th > maxT || th >= best) continue; const y = o[1] + d[1] * th; if (y < ob.y - 1 || y > ob.y + ob.ht) continue; best = th; }
      if (t > best) break; }
    return best; }
  // ---------- Bodies & hitboxes ----------
  // returns spine nodes [x,y,rw,rh,tag] (metres, local: +x forward, +y up, +z right), legs, hit spheres
  const bodyCache = {};
  function body(spId, size) {
    const key = spId + '|' + (size || 1).toFixed(2); if (bodyCache[key]) return bodyCache[key];
    const sp = SPECIES[spId], H = sp.H * (size || 1), p = sp.p || {}, b = p.b || 1, n = p.n || 0, hl = p.hl || 1, tl = p.tl || 1;
    let spine = [], legs = [], arms = null, wings = null;
    if (sp.plan === 'theropod' || sp.plan === 'raptor') {
      const ny = sp.plan === 'raptor' ? .15 : .12;
      spine = [[-2.3 * tl, .8, .03, .03, 'tail'], [-1.75 * tl, .86, .08, .09, 'tail'], [-1.2 * tl, .93, .15, .17, 'tail'], [-.7, 1.0, .25, .28, 'tail'],
        [-.25, 1.06, .34 * b, .4 * b, 'body'], [.18, 1.08, .37 * b, .45 * b, 'body'], [.55, 1.12, .3 * b, .36 * b, 'body'],
        [.8 + .12 * n, 1.32 + ny * n, .19 * Math.min(b, 1.1), .21 * Math.min(b, 1.1), 'neck'], [.95 + .22 * n, 1.5 + .28 * n, .15, .17, 'neck'],
        [1.05 + .28 * n, 1.62 + .3 * n, .2 * hl, .21 * hl, 'head'], [1.05 + .28 * n + .32 * hl, 1.6 + .3 * n, .15 * hl, .15 * hl, 'head'], [1.05 + .28 * n + .62 * hl, 1.55 + .3 * n, .08 * hl, .09 * hl, 'head']];
      legs = [{ x: -.05, z: .27 * b, len: 1.06, th: .16 * b }, { x: -.05, z: -.27 * b, len: 1.06, th: .16 * b }];
      arms = { x: .62, y: .98, len: spId === 'theri' ? .7 : (sp.plan === 'raptor' ? .45 : .3), z: .22 * b };
    } else if (sp.plan === 'quad') {
      const r = p.r || 0, fr = p.front || 1, back = p.back || .15;
      spine = [[-2.1 * tl, .72, .04, .04, 'tail'], [-1.6 * tl, .82, .1, .1, 'tail'], [-1.1 * tl, .95, .19, .19, 'tail'], [-.75, 1.1, .32 * b, .3 * b, 'tail'],
        [-.35, 1.2 + back * .5, .5 * b, .48 * b, 'body'], [.15, 1.25 + back, .55 * b, .55 * b, 'body'], [.55, 1.15 * fr + back * .4, .45 * b, .45 * b, 'body']];
      const segs = Math.max(1, Math.round(n * 2.2)); let px = .75, py = 1.1 * fr;
      for (let i = 1; i <= segs; i++) { const f = i / segs; spine.push([.75 + n * .75 * f, 1.1 * fr + r * Math.pow(f, 1.2) * 1.0, .24 - .08 * f, .26 - .08 * f, 'neck']); }
      const last = spine[spine.length - 1]; px = last[0] + .2; py = last[1] + (r > 0 ? .1 : -.05);
      spine.push([px + .1, py, .22 * hl, .24 * hl, 'head'], [px + .1 + .3 * hl, py - .05, .15 * hl, .16 * hl, 'head'], [px + .1 + .55 * hl, py - .1, .1 * hl, .1 * hl, 'head']);
      const lt = .2 * b * (fr > 1.1 ? .8 : 1);
      legs = [{ x: .55, z: .34 * b, len: 1.0 * fr, th: lt, front: 1 }, { x: .55, z: -.34 * b, len: 1.0 * fr, th: lt, front: 1 }, { x: -.4, z: .38 * b, len: 1.08, th: lt * 1.1 }, { x: -.4, z: -.38 * b, len: 1.08, th: lt * 1.1 }];
    } else if (sp.plan === 'ptero') {
      spine = [[-.7, 0, .05, .05, 'body'], [-.35, 0, .14, .14, 'body'], [0, 0, .18, .18, 'body'], [.35, .05, .1, .1, 'neck'], [.6, .12, .12, .12, 'head'], [.95, .1, .05, .06, 'head']];
      wings = { span: 3.6 }; legs = [];
    }
    spine = spine.map(s => [s[0] * H, s[1] * H, s[2] * H, s[3] * H, s[4]]);
    const hits = [];
    for (let i = 0; i < spine.length; i++) { const s = spine[i]; hits.push({ p: s[4], x: s[0], y: s[1], z: 0, r: Math.max(s[2], s[3]) * 1.02 });
      if (i < spine.length - 1) { const t = spine[i + 1]; if (t[4] === s[4] || (s[4] !== 'head' && t[4] !== 'head')) hits.push({ p: t[2] > s[2] ? t[4] : s[4], x: (s[0] + t[0]) / 2, y: (s[1] + t[1]) / 2, z: 0, r: Math.min(s[2], t[2], s[3], t[3]) * 1.08 }); } }
    // heart: inside front torso, smaller sphere, wins over body
    const torso = spine.filter(s => s[4] === 'body'); const front = torso[torso.length - 1] || spine[0];
    if (sp.plan === 'ptero') hits.push({ p: 'heart', x: 0, y: -.02 * H, z: 0, r: .1 * H });
    else hits.push({ p: 'heart', x: front[0] - .1 * H, y: front[1] - .12 * H, z: 0, r: Math.max(front[2], front[3]) * .45 });
    legs.forEach(l => { const lx = l.x * H, lz = l.z * H, L = l.len * H; hits.push({ p: 'leg', x: lx, y: L * .72, z: lz, r: l.th * H * 1.2 }, { p: 'leg', x: lx + .04 * H, y: L * .32, z: lz, r: l.th * H * .9 }); l.x = lx; l.z = lz; l.len = L; l.th = l.th * H; });
    if (wings) { wings.span *= H; hits.push({ p: 'wing', x: 0, y: 0, z: wings.span * .3, r: .3 * H }, { p: 'wing', x: 0, y: 0, z: -wings.span * .3, r: .3 * H }); }
    if (arms) { arms.x *= H; arms.y *= H; arms.z *= H; arms.len *= H; }
    const feats = sp.feats || [];
    const headN = spine.filter(s => s[4] === 'head'); const hd = headN[0];
    if (feats.includes('frill') || feats.includes('sfrill')) hits.push({ p: 'armor', x: hd[0] - .15 * H, y: hd[1] + .28 * H, z: 0, r: .33 * H, shield: 1 });
    if (feats.includes('club')) { const tt = spine[0]; hits.push({ p: 'armor', x: tt[0] - .1 * H, y: tt[1], z: 0, r: .18 * H }); }
    if (feats.includes('dome')) hits.push({ p: 'armor', x: hd[0] - .02 * H, y: hd[1] + .12 * H, z: 0, r: .17 * H, shield: 1 });
    let maxR = 0; hits.forEach(h => { maxR = Math.max(maxR, Math.hypot(h.x, h.y, h.z) + h.r); });
    const out = { H, spine, legs, arms, wings, hits, maxR, feats };
    bodyCache[key] = out; return out;
  }
  function partMult(spId, part) { const o = SPECIES[spId].mult; return (o && o[part] != null) ? o[part] : PART_MULT[part]; }
  // ray (o, unit d) vs dino; returns {t, part} of best part along the first-hit region
  function rayDino(o, d, dn, maxT) {
    const b = body(dn.sp, dn.size), cy = dn.y + (dn.alt || 0), c = Math.cos(dn.h), s = Math.sin(dn.h);
    // bounding sphere
    const bx = dn.x - o[0], by = cy - o[1], bz = dn.z - o[2]; const tb = bx * d[0] + by * d[1] + bz * d[2];
    const R = b.maxR; if (bx * bx + by * by + bz * bz - tb * tb > R * R || tb < -R || tb - R > maxT) return null;
    let first = Infinity, list = [];
    for (const hb of b.hits) {
      const wx = dn.x + hb.x * c - hb.z * s, wy = cy + hb.y + (dn.pitchY || 0) * 0, wz = dn.z + hb.x * s + hb.z * c;
      const ox = wx - o[0], oy = wy - o[1], oz = wz - o[2], tc = ox * d[0] + oy * d[1] + oz * d[2]; const d2 = ox * ox + oy * oy + oz * oz - tc * tc;
      if (d2 > hb.r * hb.r) continue; const th = tc - Math.sqrt(hb.r * hb.r - d2); if (th < 0 || th > maxT) continue;
      list.push({ t: th, part: hb.p, shield: hb.shield }); if (th < first) first = th;
    }
    if (!list.length) return null;
    // a shield (frill/dome) hit first blocks; otherwise best multiplier within a short penetration depth
    const pen = b.H * .5; let best = null;
    for (const h of list) { if (h.t > first + pen) continue; const m = h.part === 'armor' ? -1 : partMult(dn.sp, h.part);
      if (h.shield && h.t <= first + .01) { best = { t: h.t, part: 'armor', m: partMult(dn.sp, 'armor') }; break; }
      if (!best || m > best.m) best = { t: h.t, part: h.part, m: m < 0 ? partMult(dn.sp, 'armor') : m }; }
    if (best) best.t = first; return best;
  }
  function rayTerrain(T, o, d, maxT) { const step = 1.5; let prev = 0;
    for (let t = step; t <= maxT; t += step) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; if (Math.abs(x) > T_HALF || Math.abs(z) > T_HALF) return Infinity;
      if (y < T.h(x, z)) { let a = prev, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (o[1] + d[1] * m < T.h(o[0] + d[0] * m, o[2] + d[2] * m)) b = m; else a = m; } return (a + b) / 2; } prev = t; }
    return Infinity; }
  // deterministic pellet directions for shotguns/spread weapons
  function spreadDirs(d, n, spr, seed) { const r = mulberry(seed | 0), out = [];
    let ux = -d[2], uy = 0, uz = d[0]; let ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul; // right
    const vx = uy * d[2] - uz * d[1], vy = uz * d[0] - ux * d[2], vz = ux * d[1] - uy * d[0]; // up
    for (let i = 0; i < n; i++) { if (n === 1 && !spr) { out.push(d); continue; } const a = r() * Math.PI * 2, m = Math.sqrt(r()) * spr;
      const x = d[0] + (ux * Math.cos(a) + vx * Math.sin(a)) * m, y = d[1] + (uy * Math.cos(a) + vy * Math.sin(a)) * m, z = d[2] + (uz * Math.cos(a) + vz * Math.sin(a)) * m; const l = Math.hypot(x, y, z); out.push([x / l, y / l, z / l]); }
    return out; }
  // ---------- Match ----------
  const ST = { graze: 0, walk: 1, run: 2, flee: 2, charge: 3, attack: 4, dead: 5, fly: 6, dive: 7, alert: 8, stalk: 9 };
  const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const SPEED = { walk: 3.3, sprint: 6.2, crouch: 1.7 };
  function huntById(id) { return HUNTS.find(h => h.id === id); }
  class Match {
    constructor(o) {
      this.hunt = huntById(o.hunt) || HUNTS[0]; this.mode = o.mode || 'solo'; this.seed = (o.seed == null ? strSeed(this.hunt.id) : o.seed) >>> 0;
      this.region = Math.max(0, REGIONS.findIndex(r => r.id === this.hunt.region)); this.T = terrain(this.seed % 100000, this.region); this.rng = mulberry(this.seed ^ 0x9e3779b9);
      this.t = 0; this.dinos = []; this.nid = 1; this.events = []; this.proj = []; this.over = false; this.result = null; this.respawnQ = [];
      this.timeLimit = this.mode === 'versus' ? (o.timeLimit || D.VERSUS_TIME) : Infinity; // only versus races have a clock
      this.goals = (this.hunt.goal || []).map(g => Object.assign({ have: 0 }, g)); this.waveIdx = 0;
      this.players = {}; (o.players || [{ id: 1, name: 'Hunter' }]).forEach((p, i) => this.addPlayer(p, i));
      const mul = this.mode === 'versus' ? 1.5 : (this.mode === 'coop' ? 1 + .25 * (Object.keys(this.players).length - 1) : 1);
      this.spawnList = (this.hunt.spawn || []).map(([sp, n]) => [sp, Math.max(1, Math.round(n * mul))]);
      for (const [sp, n] of this.spawnList) for (let i = 0; i < n; i++) this.spawn(sp, {});
      const tg = this.goals.find(g => g.trophy); if (tg) { const c = this.dinos.find(d => d.sp === tg.sp); if (c) this.makeTrophy(c); else this.spawn(tg.sp, { trophy: 1 }); }
      if (this.hunt.boss) this.bossT = 4;
      // big herbivore herds roam every map (15-40 head each; herdScale trims them on low-end devices / busy co-op servers)
      this.jeeps = []; this.placeJeeps();
      this.herds = []; const hs = o.herdScale == null ? 1 : +o.herdScale; const R = REGIONS[this.region];
      if (hs > 0) for (const [sp, n] of (R.herds || [])) this.spawnHerd(sp, Math.max(15, Math.min(40, Math.round(n * hs))));
      this.hpScale = this.mode === 'coop' ? 1 + .45 * (Object.keys(this.players).length - 1) : 1;
    }
    addPlayer(p, i) { const T = this.T, a = -1.9 + i * .55, x = T.camp.x + Math.cos(a) * 9, z = T.camp.z + Math.sin(a) * 9;
      const pl = this.players[p.id] = { id: p.id, name: p.name || 'Hunter', stand: -1, x, y: 0, z, yaw: a, pitch: 0, hp: 100, down: 0, score: 0, kills: [], shots: 0, hits: 0, weak: 0, cash: 0, xp: 0, lastShot: -9, adren: 0, deaths: 0, crouch: false, sprint: false, hide: false, mv: 0, sta: 100 };
      this.placeEye(pl); }
    placeEye(p) { if (p.stand >= 0) { const st = this.T.stands[p.stand]; p.x = st.x; p.z = st.z; p.y = st.y; } else p.y = Math.max(this.T.h(p.x, p.z) + (p.crouch ? 1.05 : 1.62), camFloor(this.T, p.x, p.z)); p.hide = p.stand < 0 && this.T.hides.some(h => Math.hypot(h.x - p.x, h.z - p.z) < 2.6); }
    // local movement (offline and client prediction); mx,mz = world-space move intent, |m| <= 1
    movePlayer(pid, mx, mz, dt, fl) { const p = this.players[pid]; if (!p || p.down || this.over) return; fl = fl || {}; if (p.veh != null) { const j = this.jeepOf && this.jeepOf(p); if (j) { this.placeSeat(p, j); return; } p.veh = null; } p.crouch = !!fl.crouch;
      if (p.stand >= 0) { p.mv = 0; p.sprint = false; p.sta = Math.min(100, p.sta + 11 * dt); this.placeEye(p); return; }
      let m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; m = 1; }
      const sprint = !!fl.sprint && !p.crouch && m > .5 && p.sta > 4, wade = this.T.h(p.x, p.z) < WATER - .25;
      const spd = (p.crouch ? SPEED.crouch : sprint ? SPEED.sprint : SPEED.walk) * (wade ? .6 : 1) * (p.adren > 0 ? 1.15 : 1);
      p.sta = sprint ? Math.max(0, p.sta - 15 * dt) : Math.min(100, p.sta + 11 * dt); p.sprint = sprint;
      const [nx, nz] = m > .02 ? moveBody(this.T, p.x, p.z, p.x + mx * spd * dt, p.z + mz * spd * dt, .4, PL_MOVE) : [p.x, p.z];
      const v = Math.hypot(nx - p.x, nz - p.z) / Math.max(dt, 1e-3); p.mv += (v - p.mv) * Math.min(1, dt * 8); if (v < .05 && p.mv < .1) p.mv = 0; p.x = nx; p.z = nz; settle(this.T, p, dt); this.placeEye(p); }
    // server: validate a client-reported position (speed limit, terrain, obstacles, bounds). Returns true when the client must be corrected.
    claimPos(pid, x, z, fl, now) { const p = this.players[pid]; if (!p || p.down || this.over) return false; fl = fl || {}; if (!isFinite(x) || !isFinite(z)) return true; if (p.veh != null) { p.lastMv = now; return false; } // seated: the server drives the jeep
      const dt = Math.max(.02, Math.min(.5, now - (p.lastMv == null ? now - .1 : p.lastMv))); p.lastMv = now; p.crouch = !!fl.crouch; p.sprint = !!fl.sprint && !p.crouch;
      if (p.stand >= 0) { p.mv = 0; this.placeEye(p); return Math.hypot(x - p.x, z - p.z) > 1; }
      const maxD = SPEED.sprint * 1.15 * 1.25 * dt + .6; let dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), bad = false; if (d > maxD) { dx *= maxD / d; dz *= maxD / d; bad = true; }
      const [nx, nz] = moveBody(this.T, p.x, p.z, p.x + dx, p.z + dz, .4, PL_MOVE); if (Math.hypot(nx - x, nz - z) > .9) bad = true;
      const v = Math.hypot(nx - p.x, nz - p.z) / dt; p.mv += (v - p.mv) * .5; if (v < .05) p.mv *= .5; p.x = nx; p.z = nz; const sx = p.x, sz = p.z; settle(this.T, p, dt); if (Math.hypot(p.x - sx, p.z - sz) > .5) bad = true; this.placeEye(p); return bad; }
    // climb into the nearest stand, or climb down
    climb(pid) { const p = this.players[pid]; if (!p || p.down || this.over || p.veh != null) return false; const T = this.T;
      if (p.stand >= 0) { const st = T.stands[p.stand]; let bx = st.x + 3.4, bz = st.z; for (let k = 0; k < 8; k++) { const a = p.yaw + Math.PI + k * .8, x = st.x + Math.cos(a) * 3.4, z = st.z + Math.sin(a) * 3.4; if (T.h(x, z) > WATER - .5 && pushOut(T, x, z, .4)[0] === x) { bx = x; bz = z; break; } }
        p.stand = -1; p.x = bx; p.z = bz; this.placeEye(p); this.emit({ k: 'climb', p: pid, s: -1, x: +bx.toFixed(2), z: +bz.toFixed(2) }); return true; }
      let bi = -1, bd = 4.2; T.stands.forEach((st, i) => { const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; bi = i; } });
      if (bi < 0) return false; p.stand = bi; p.crouch = false; this.placeEye(p); this.emit({ k: 'climb', p: pid, s: bi }); return true; }
    nearStand(pid) { const p = this.players[pid]; if (!p) return -1; let bi = -1, bd = 4.2; this.T.stands.forEach((st, i) => { const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; bi = i; } }); return bi; }
    removePlayer(id) { delete this.players[id]; }
    alivePlayers() { return Object.values(this.players).filter(p => !p.down); }
    emit(e) { this.events.push(e); }
    makeTrophy(dn) { dn.trophy = 1; dn.size = 1.28; dn.kg = Math.round(SPECIES[dn.sp].kg[1] * (1.12 + this.rng() * .15)); dn.maxhp = dn.hp = SPECIES[dn.sp].hp * 1.35 * (this.hpScale || 1); }
    landPoint(minR, maxR) { // a free spot minR..maxR metres from a random hunter (or the camp), away from every hunter
      const T = this.T, pl = this.alivePlayers(), c = pl.length ? pl[Math.floor(this.rng() * pl.length)] : T.camp; let fb = null;
      for (let k = 0; k < 80; k++) { const a = this.rng() * Math.PI * 2, r = minR + this.rng() * (maxR - minR), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (Math.hypot(x, z) > PLAY_R - 25 || T.h(x, z) < WATER + .8 || T.slope(x, z) > .8) continue; const q = pushOut(T, x, z, 1); if (q[0] !== x || q[1] !== z) continue;
        if (!fb) fb = [x, z]; if (pl.every(p => Math.hypot(p.x - x, p.z - z) > minR * .8)) return [x, z]; }
      return fb || [T.camp.x + minR, T.camp.z]; }
    spawn(sp, o) {
      const S = SPECIES[sp], [x, z] = o.at || this.landPoint(o.minR || 110, o.maxR || 330), size = o.size || (.88 + this.rng() * .24);
      const dn = { id: this.nid++, sp, x, z, y: this.T.h(x, z), h: this.rng() * 6.283, v: 0, st: 'graze', hp: 0, maxhp: 0, size, trophy: 0, boss: 0,
        kg: Math.round(S.kg[0] + (S.kg[1] - S.kg[0]) * Math.min(1, Math.max(0, (size - .88) / .24))), alarm: 0, timer: 1 + this.rng() * 4, target: null, atkT: 0, poison: [], aggro: !!o.aggro, alt: 0, tgtH: 0, deadT: 0 };
      dn.maxhp = dn.hp = S.hp * size * (this.hpScale || 1);
      dn.aware = 0; dn.perT = this.rng() * .25;
      if (S.beh === 'flyer') { dn.alt = 30 + this.rng() * 15; dn.st = 'fly'; dn.orbit = 50 + this.rng() * 50; dn.ocx = x * .5; dn.ocz = z * .5; dn.oa = this.rng() * 6.283; }
      if (o.trophy) this.makeTrophy(dn);
      if (o.boss) { const B = o.boss; dn.boss = 1; dn.size = B.size; dn.bossName = B.name; dn.maxhp = dn.hp = S.hp * B.hp * (this.hpScale || 1); dn.armor = B.armor || 1; dn.kg = Math.round(S.kg[1] * 1.3); dn.aggro = true; }
      this.dinos.push(dn); return dn;
    }
    placeJeeps() { const T = this.T, r = mulberry(this.seed ^ 0x6a33f), c = T.camp, spots = [];
      const tryAt = (x, z, h) => { if (Math.hypot(x, z) > PLAY_R - 30 || T.h(x, z) < WATER + .6 || T.slope(x, z) > .35) return false; if (jeepFree(T, x, z, h, x, z) !== true) return false; if (spots.some(q => Math.hypot(q[0] - x, q[1] - z) < 8)) return false; spots.push([x, z, h]); return true; };
      for (let k = 0, got = 0; k < 200 && got < 2; k++) { const a = r() * 6.283, d = 13 + r() * 12; if (tryAt(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, a + 1.57)) got++; } // two at camp
      for (let k = 0, got = 0; k < 400 && got < 5; k++) { const a = r() * 6.283, d = 90 + r() * 300; if (tryAt(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, r() * 6.283)) got++; } // more around the map
      spots.forEach(([x, z, h], i) => { const j = { id: i + 1, x, z, h, y: 0, v: 0, pitch: 0, roll: 0, drv: null, pas: null, hp: JEEP.hp, inp: { th: 0, st: 0, b: 0 }, noiseT: 0 }; jeepPose(T, j); this.jeeps.push(j); }); }
    jeepOf(p) { return p && p.veh != null ? this.jeeps.find(j => j.id === p.veh) : null; }
    // enter the nearest jeep within reach (driver seat first), or leave the one you're in
    useJeep(pid, want) { const p = this.players[pid]; if (!p || p.down || this.over || p.stand >= 0) return false; const T = this.T; let j = this.jeepOf(p);
      if (j) { if (want === 'enter') return false; const seat = p.seat; if (seat === 0) j.drv = null; else j.pas = null; p.veh = null; p.seat = null; if (seat === 0) j.inp = { th: 0, st: 0, b: 0 };
        let best = null; for (let k = 0; k < 16 && !best; k++) { const a = j.h + (seat ? 1.57 : -1.57) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .4, d = 2.3 + (k > 8 ? 1 : 0), x = j.x + Math.cos(a) * d, z = j.z + Math.sin(a) * d;
          if (T.h(x, z) > WATER - 1 && T.slope(x, z) < 1.3 && pushOut(T, x, z, .4)[0] === x && Math.hypot(x, z) < PLAY_R) best = [x, z]; }
        if (!best) best = seatPos(j, seat); p.x = best[0]; p.z = best[1]; p.safe = null; settle(T, p); this.placeEye(p); this.emit({ k: 'jeep', p: pid, j: j.id, a: 'exit', x: +p.x.toFixed(2), z: +p.z.toFixed(2) }); return true; }
      if (want === 'exit') return false; let bj = null, bd = JEEP.enterR; for (const q of this.jeeps) { if (q.hp <= 0 || (q.drv != null && q.pas != null)) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; bj = q; } }
      if (!bj) return false; const seat = bj.drv == null ? 0 : 1; if (seat === 0) bj.drv = pid; else bj.pas = pid; p.veh = bj.id; p.seat = seat; p.crouch = false; p.sprint = false; this.placeSeat(p, bj);
      this.emit({ k: 'jeep', p: pid, j: bj.id, a: 'enter', seat }); return true; }
    swapSeat(pid) { const p = this.players[pid], j = this.jeepOf(p); if (!j) return false; const other = p.seat === 0 ? 1 : 0; if ((other === 0 ? j.drv : j.pas) != null) return false;
      if (p.seat === 0) { j.drv = null; j.inp = { th: 0, st: 0, b: 0 }; } else j.pas = null; if (other === 0) j.drv = pid; else j.pas = pid; p.seat = other; this.placeSeat(p, j); this.emit({ k: 'jeep', p: pid, j: j.id, a: 'seat', seat: other }); return true; }
    drive(pid, inp) { const p = this.players[pid], j = this.jeepOf(p); if (!j || p.seat !== 0 || !inp) return false; j.inp = { th: Math.max(-1, Math.min(1, +inp.th || 0)), st: Math.max(-1, Math.min(1, +inp.st || 0)), b: inp.b ? 1 : 0 }; return true; }
    placeSeat(p, j) { const [x, z] = seatPos(j, p.seat); p.x = x; p.z = z; p.y = Math.max(j.y + JEEP.seatY, camFloor(this.T, x, z)); p.mv = Math.abs(j.v); p.hide = false; }
    jeepStep(dt) { const T = this.T;
      for (const j of this.jeeps) { const dv = j.drv != null ? this.players[j.drv] : null; if (dv && (dv.down || dv.veh !== j.id)) { j.drv = null; j.inp = { th: 0, st: 0, b: 0 }; }
        const pv = j.pas != null ? this.players[j.pas] : null; if (pv && (pv.veh !== j.id)) j.pas = null;
        if (j.hp > 0 && (j.v !== 0 || j.drv != null)) { if (j.drv != null) j.lastDrv = j.drv; const hit = driveJeep(T, j, j.drv != null ? j.inp : { b: 1 }, dt, this.dinos, (d, v) => this.ram(j, d, v)); if (hit > 7) { j.hp -= (hit - 7) * 4; this.emit({ k: 'crash', j: j.id, v: +hit.toFixed(1) }); } }
        // engine noise: the louder the faster; herds bolt, predators come looking for the driver
        if (j.drv != null && j.hp > 0 && (j.noiseT -= dt) <= 0) { j.noiseT = .5; const R = 45 + Math.abs(j.v) * 6; this.alarm(j.x, j.z, R * (Math.abs(j.v) > 2 ? 1 : .5), j.drv);
          for (const d of this.dinos) if (d.st !== 'dead' && SPECIES[d.sp].beh === 'aggressive' && Math.hypot(d.x - j.x, d.z - j.z) < R * 1.6) { d.aware = Math.max(d.aware || 0, 1.1); d.sus = j.drv; d.susX = j.x; d.susZ = j.z; } }
        if (j.hp <= 0 && !j.wreck) { j.wreck = 1; j.hp = 0; j.v = 0; this.emit({ k: 'wreck', j: j.id }); for (const id of [j.drv, j.pas]) if (id != null) this.useJeep(id, 'exit'); }
        for (const id of [j.drv, j.pas]) if (id != null && this.players[id]) this.placeSeat(this.players[id], j); } }
    // jeep vs dinosaur: damage from impact energy split by mass. Light animals are knocked aside (or killed) and the jeep keeps
    // going; heavy ones stop it dead, get shoved a little and dent the jeep. Ram kills pay the driver (no weak-spot bonus).
    ram(j, d, v) { if (d.st === 'dead') return 'through'; if (v < 2.5 || (d.ramT || 0) > this.t) return 'block'; d.ramT = this.t + .6;
      const mj = JEEP.mass, kg = d.kg, share = mj / (mj + kg), dmg = Math.round(v * v * 2.2 * share * (.6 + .4 * Math.min(1, kg / 1000))), jd = Math.round(v * v * (kg / (mj + kg)) * .12);
      const pid = j.drv != null ? j.drv : (j.lastDrv != null ? j.lastDrv : null), c = Math.cos(j.h), s = Math.sin(j.h), side = Math.sign(-s * (d.x - j.x) + c * (d.z - j.z)) || 1, b = body(d.sp, d.size);
      const pt = [d.x - c * .4, d.y + b.H * .9, d.z - s * .4]; const hp0 = d.hp; this.damage(d, dmg, 'ram', pid, pt, null); const killed = d.st === 'dead';
      this.emit({ k: 'ram', j: j.id, id: d.id, p: pid, v: +v.toFixed(1), dmg, kill: killed ? 1 : 0, jd, sp: d.sp });
      if (jd > 0) { j.hp -= jd; if (jd >= 4) this.emit({ k: 'jeephit', j: j.id, by: d.id, hp: Math.max(0, Math.round(j.hp)), ram: 1 }); }
      if (killed || kg < 1000) { if (!killed) { const k = Math.min(1, hp0 / Math.max(1, dmg)); const push = (Math.min(1.6, Math.max(.45, b.H * .32)) + JEEP.r + .6);
          for (const f of [1, .6, -1]) { const nx = d.x - s * side * push * f + c * v * .08, nz = d.z + c * side * push * f + s * v * .08, q = pushOut(this.T, nx, nz, 1); if (this.T.h(q[0], q[1]) > WATER - .6 && Math.hypot(q[0], q[1]) < PLAY_R) { d.x = q[0]; d.z = q[1]; d.y = this.T.h(q[0], q[1]); break; } }
          d.stagger = 1 + .5 * k; d.h = Math.atan2(c * side, -s * side); }
        j.v *= 1 - .6 * kg / (mj + kg); return 'through'; }
      j.v = -Math.sign(j.v) * Math.min(3, v * .15); const sh = Math.min(.8, mj / kg * .9 + .1), q = pushOut(this.T, d.x + c * sh, d.z + s * sh, 1); if (this.T.h(q[0], q[1]) > WATER - .6) { d.x = q[0]; d.z = q[1]; }
      d.stagger = Math.max(d.stagger || 0, .4); return 'bounce'; }
    spawnHerd(sp, n) { const T = this.T, c = T.camp; let at = null;
      for (let k = 0; k < 120 && !at; k++) { const a = this.rng() * 6.283, r = 140 + this.rng() * 230, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (Math.hypot(x, z) > PLAY_R - 90) continue;
        let ok = 0; for (let j = 0; j < 9; j++) { const qx = x + Math.cos(j) * 14, qz = z + Math.sin(j) * 14; if (T.h(qx, qz) > WATER + .8 && T.slope(qx, qz) < .7) ok++; } if (ok >= 8) at = [x, z]; }
      if (!at) return null; const H = { id: this.herds.length, sp, x: at[0], z: at[1], tx: at[0], tz: at[1], mode: 'graze', timer: 10 + this.rng() * 20, panic: 0, fleeA: 0, n: 0, spread: 4 + Math.sqrt(n) * 2.2 };
      this.herds.push(H);
      for (let i = 0; i < n; i++) { let x = 0, z = 0; for (let k = 0; k < 20; k++) { const a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * H.spread; x = H.x + Math.cos(a) * r; z = H.z + Math.sin(a) * r; const q = pushOut(T, x, z, 1.2); if (q[0] === x && T.h(x, z) > WATER + .3) break; }
        const dn = this.spawn(sp, { at: [x, z], size: .82 + this.rng() * .3 }); dn.herd = H.id; dn.perT = this.rng() * .5; }
      return H; }
    herdStep(dt) { // herd centre, grazing / moving phases and stampede timers
      for (const H of this.herds) { let sx = 0, sz = 0, n = 0; for (const d of this.dinos) if (d.herd === H.id && d.st !== 'dead') { sx += d.x; sz += d.z; n++; } H.n = n; if (!n) continue; H.x = sx / n; H.z = sz / n;
        if (H.panic > 0) { H.panic -= dt; const r = Math.hypot(H.x, H.z); if (r > PLAY_R - 70) { const inA = Math.atan2(-H.z, -H.x); H.fleeA += angDiff(inA, H.fleeA) * Math.min(1, dt * 1.5); } if (H.panic <= 0) { H.mode = 'graze'; H.timer = 15 + this.rng() * 15; } continue; }
        H.timer -= dt; if (H.timer <= 0) { if (H.mode === 'graze') { for (let k = 0; k < 30; k++) { const a = this.rng() * 6.283, r = 40 + this.rng() * 60, x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r;
              if (Math.hypot(x, z) < PLAY_R - 90 && this.T.h(x, z) > WATER + .8 && this.T.slope(x, z) < .7) { H.tx = x; H.tz = z; H.mode = 'move'; H.timer = 40; break; } } if (H.mode !== 'move') H.timer = 8; }
          else { H.mode = 'graze'; H.timer = 15 + this.rng() * 25; } }
        if (H.mode === 'move' && Math.hypot(H.tx - H.x, H.tz - H.z) < 8) { H.mode = 'graze'; H.timer = 15 + this.rng() * 25; } } }
    stampede(H, fromX, fromZ) { if (!H) return; const fresh = H.panic <= 0; H.panic = Math.max(H.panic, 9 + this.rng() * 4); if (fresh) { H.fleeA = Math.atan2(H.z - fromZ, H.x - fromX) + (this.rng() - .5) * .6; this.emit({ k: 'stampede', h: H.id, sp: H.sp, x: Math.round(H.x), z: Math.round(H.z) }); } }
    // a herd member's move: flock (cohesion to the herd centre, alignment with the herd's heading, separation from neighbours)
    herdThink(dn, H, S, dt, alerted, from) { const T = this.T, runV = S.spd[1], walkV = S.spd[0];
      if (alerted && from && H.panic <= 0) this.stampede(H, from.x, from.z);
      if ((dn.sepT = (dn.sepT || 0) - dt) <= 0) { dn.sepT = .3 + this.rng() * .1; let sx = 0, sz = 0; const rr = 2.2 + body(dn.sp, dn.size).H * .9;
        for (const o of this.dinos) { if (o === dn || o.herd !== dn.herd || o.st === 'dead') continue; const dx = dn.x - o.x, dz = dn.z - o.z, d = Math.abs(dx) + Math.abs(dz); if (d < rr * 1.4 && d > 1e-3) { const w = (rr * 1.4 - d) / (rr * 1.4) / d; sx += dx * w; sz += dz * w; } }
        dn.sepX = sx; dn.sepZ = sz; }
      const cx = H.x - dn.x, cz = H.z - dn.z, cd = Math.hypot(cx, cz) || 1; let gx = 0, gz = 0, v = 0, st = 'graze';
      if (H.panic > 0) { gx = Math.cos(H.fleeA) * 1.6; gz = Math.sin(H.fleeA) * 1.6; const k = Math.max(0, cd - H.spread * .8) / H.spread * .8; gx += cx / cd * k; gz += cz / cd * k; v = runV * (.86 + (dn.id % 7) * .025); st = 'flee'; }
      else if (H.mode === 'move') { const tx = H.tx - dn.x, tz = H.tz - dn.z, td = Math.hypot(tx, tz) || 1; gx = tx / td; gz = tz / td; const k = Math.max(0, cd - H.spread * .6) / H.spread; gx += cx / cd * k; gz += cz / cd * k; v = walkV * (.75 + (dn.id % 5) * .04); st = 'walk'; }
      else { if (cd > H.spread) { gx = cx / cd; gz = cz / cd; v = walkV * .7; st = 'walk'; } else { if (dn.timer <= 0) { dn.timer = 4 + this.rng() * 8; dn.wander = this.rng() < .3 ? this.rng() * 6.283 : null; } if (dn.wander != null) { gx = Math.cos(dn.wander) * .4; gz = Math.sin(dn.wander) * .4; v = walkV * .35; st = 'walk'; } } }
      gx += (dn.sepX || 0) * 1.6; gz += (dn.sepZ || 0) * 1.6; const gl = Math.hypot(gx, gz);
      if (gl > .05) { if (!v) { v = walkV * .4; st = 'walk'; } } else v = 0;
      dn.st = st; this.turnMove(dn, gl > .05 ? Math.atan2(gz, gx) : dn.h, v, dt, st === 'flee' ? 2.6 : 1.6, false); }
    // predators that aren't after a hunter stalk the nearest herd, rush it and pull down a straggler
    preyThink(dn, S, dt) { if (dn.feedT > 0) { dn.feedT -= dt; dn.st = 'graze'; dn.v = 0; return true; } if (dn.preyCd > 0) { dn.preyCd -= dt; return false; }
      let H = dn.preyH != null ? this.herds[dn.preyH] : null; if (!H || !H.n) { H = null; let bd = 220; for (const h of this.herds) { if (!h.n) continue; const d = Math.hypot(h.x - dn.x, h.z - dn.z); if (d < bd) { bd = d; H = h; } } if (!H) { dn.preyCd = 8; return false; } dn.preyH = H.id; dn.chaseT = 0; }
      const runV = S.spd[1], walkV = S.spd[0], dH = Math.hypot(H.x - dn.x, H.z - dn.z);
      if (dH > H.spread + 30 && !dn.preyId) { dn.st = 'stalk'; this.turnMove(dn, Math.atan2(H.z - dn.z, H.x - dn.x), walkV * .9, dt, 1.4, false); return true; }
      let pr = dn.preyId ? this.dinos.find(d => d.id === dn.preyId && d.st !== 'dead') : null;
      if (!pr) { let bd = 1e9; for (const d of this.dinos) if (d.herd === H.id && d.st !== 'dead') { const dd = Math.hypot(d.x - dn.x, d.z - dn.z); if (dd < bd) { bd = dd; pr = d; } } if (!pr) return false; dn.preyId = pr.id; this.stampede(H, dn.x, dn.z); this.emit({ k: 'roar', id: dn.id }); }
      dn.chaseT = (dn.chaseT || 0) + dt; const dx = pr.x - dn.x, dz = pr.z - dn.z, dist = Math.hypot(dx, dz), reach = S.atk.reach * dn.size + body(pr.sp, pr.size).H * .6 + 1.5;
      if (H.panic > 0 && H.panic < 3) H.panic = 3; // keep the herd running while it's chased
      if (dist < reach) { dn.st = 'attack'; dn.v = 0; if (dn.atkT <= 0) { dn.atkT = S.atk.int; pr.hp -= S.atk.dmg * 3 * dn.size; if (pr.hp <= 0) { this.kill(pr, 'body', null); dn.feedT = 25 + this.rng() * 20; dn.preyId = null; dn.preyH = null; dn.preyCd = 30; } } return true; }
      if (dn.chaseT > 16) { dn.preyId = null; dn.preyH = null; dn.preyCd = 35 + this.rng() * 20; return false; }
      dn.st = 'charge'; this.turnMove(dn, Math.atan2(dz, dx), runV * .92, dt, 2.4, false); return true; }
    nearestPlayer(x, z) { let best = null, bd = Infinity; for (const p of this.alivePlayers()) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return [best, bd]; }
    alarm(x, z, radius, by) { if (radius <= 0) return; for (const dn of this.dinos) { if (dn.st === 'dead') continue; if (Math.hypot(dn.x - x, dn.z - z) < radius) { dn.alarm = 12; dn.aware = 1.6; if (by != null) { dn.sus = by; const p = this.players[by]; if (p) { dn.susX = p.x; dn.susZ = p.z; } } if (!dn.target && by) dn.target = by; } } }
    setAim(pid, a) { const p = this.players[pid]; if (!p) return; p.yaw = +a.yaw || 0; p.pitch = Math.max(-1.5, Math.min(1.5, +a.pitch || 0)); }
    useItem(pid, item) { const p = this.players[pid]; if (!p || p.down) return false; if (item === 'medkit') { p.hp = Math.min(100, p.hp + 60); this.emit({ k: 'heal', p: pid, hp: p.hp }); return true; } if (item === 'adren') { p.adren = 10; return true; } return item === 'xray'; }
    // shot: {w, lv, o:[x,y,z], d:[x,y,z], s:seed}
    shoot(pid, sh) {
      const p = this.players[pid]; if (!p || p.down || this.over) return false; const W = D.wStats(sh.w, sh.lv); if (!W) return false;
      if (p.veh != null && p.seat === 0) return false; // the driver keeps both hands on the wheel
      if (this.t - p.lastShot < .75 / W.rate) return false; p.lastShot = this.t;
      let d = sh.d; const l = Math.hypot(d[0], d[1], d[2]); if (!(l > 0)) return false; d = [d[0] / l, d[1] / l, d[2] / l];
      let o = [p.x, p.y, p.z]; // server-authoritative origin (a client origin within 2.5 m of it is accepted for lag)
      if (sh.o && sh.o.length === 3 && sh.o.every(isFinite) && Math.hypot(sh.o[0] - p.x, sh.o[1] - p.y, sh.o[2] - p.z) < 2.5) o = [+sh.o[0], +sh.o[1], +sh.o[2]];
      p.shots++; this.emit({ k: 'shot', p: pid, w: sh.w, o, d, s: sh.s | 0 });
      this.alarm(p.x, p.z, W.noise, pid);
      const dirs = spreadDirs(d, W.pel || 1, W.spr || 0, sh.s | 0);
      if (W.spd) { for (const dd of dirs) this.proj.push({ x: o[0], y: o[1], z: o[2], vx: dd[0] * W.spd, vy: dd[1] * W.spd, vz: dd[2] * W.spd, W, pid, life: 6 }); return true; }
      let anyHit = false; const per = {}; const saved = this.rewind(sh.vt);
      for (const dd of dirs) { const r = this.trace(o, dd, 600); if (r.dn) { const k = r.dn.id; (per[k] = per[k] || { dn: r.dn, dmg: 0, part: r.part, m: 0, t: r.t, pt: r.pt });
          let dmg = W.dmg * partMult(r.dn.sp, r.part); if (W.range && r.t > W.range) dmg *= Math.max(.12, 1 - (r.t - W.range) / W.range);
          per[k].dmg += dmg; const m = partMult(r.dn.sp, r.part); if (m > per[k].m) { per[k].m = m; per[k].part = r.part; per[k].pt = r.pt; } anyHit = true; }
        else if (r.pt && dirs.length < 3) this.emit({ k: 'imp', pt: r.pt }); }
      this.restore(saved);
      for (const k in per) this.damage(per[k].dn, per[k].dmg, per[k].part, pid, per[k].pt, W);
      if (anyHit) p.hits++;
      return true;
    }
    trace(o, d, maxT) { const tt = Math.min(rayTerrain(this.T, o, d, maxT), rayObs(this.T, o, d, maxT)); let best = null;
      for (const dn of this.dinos) { if (dn.st === 'dead') continue; const r = rayDino(o, d, dn, Math.min(maxT, tt)); if (r && (!best || r.t < best.t)) best = Object.assign(r, { dn }); }
      if (best) return { dn: best.dn, part: best.part, t: best.t, pt: [o[0] + d[0] * best.t, o[1] + d[1] * best.t, o[2] + d[2] * best.t] };
      return { pt: tt < Infinity ? [o[0] + d[0] * tt, o[1] + d[1] * tt, o[2] + d[2] * tt] : null, t: tt }; }
    damage(dn, dmg, part, pid, pt, W) {
      if (dn.st === 'dead') return; dmg *= (dn.armor || 1); dmg = Math.round(dmg);
      dn.hp -= dmg; dn.lastBy = pid; dn.alarm = 15; if (pid != null) dn.target = pid; dn.hurt = 1;
      if (W && W.poison) dn.poison.push({ dps: W.poison * (W.dmg / D.WEAPONS[W.id].dmg) / 6 * 6 / 6, t: 6, by: pid });
      this.emit({ k: 'hit', id: dn.id, p: pid, part, dmg, pt });
      this.alarm(dn.x, dn.z, 45, pid);
      if (dn.boss && (part === 'head' || part === 'heart') && dmg >= dn.maxhp * .06) { dn.stagger = 1.3; this.emit({ k: 'stagger', id: dn.id }); }
      if (dn.boss && !dn.enraged && dn.hp < dn.maxhp * .5) { dn.enraged = 1; this.emit({ k: 'roar', id: dn.id, enrage: 1 }); }
      if (dn.hp <= 0) this.kill(dn, part, pid);
    }
    kill(dn, part, pid) {
      dn.hp = 0; dn.st = 'dead'; dn.deadT = 0; dn.v = 0; const S = SPECIES[dn.sp]; const weak = !!WEAK_PARTS[part];
      const pts = Math.round(S.value / 10 * (weak ? 1.5 : 1) * (dn.trophy ? 2 : 1) * (dn.boss ? 3 : 1));
      const cash = killCash(dn, weak);
      const xp = Math.round(S.xp * (weak ? 1.25 : 1) * (dn.boss ? 2 : 1));
      const p = this.players[pid];
      const rec = { sp: dn.sp, kg: dn.kg, part, weak, trophy: dn.trophy, boss: dn.boss, name: dn.bossName || null, pts, cash };
      if (p) { p.score += pts; p.cash += cash; p.xp += xp; if (weak) p.weak++; p.kills.push(rec); }
      this.emit({ k: 'kill', id: dn.id, p: pid, part, pts, cash, weak, sp: dn.sp, kg: dn.kg, trophy: dn.trophy, boss: dn.boss });
      if (this.mode !== 'versus' && p) for (const g of this.goals) { if (g.have >= g.n) continue; if (!D.goalMatch(g.sp, dn.sp)) continue; if (g.trophy && !dn.trophy) continue; if (g.boss && !dn.boss) continue;
        if (g.req === 'weak' && !weak) continue; if (g.req === 'head' && part !== 'head') continue; g.have++; this.emit({ k: 'goal', goals: this.goals.map(g => g.have) }); break; }
      if (!dn.boss && this.hunt.t !== 'survival' && dn.herd == null) { const isGoal = this.mode === 'versus' || this.goals.some(g => D.goalMatch(g.sp, dn.sp)); this.respawnQ.push({ sp: dn.sp, at: this.t + (isGoal ? 6 + this.rng() * 8 : 25 + this.rng() * 15), trophy: dn.trophy && !this.goalsDone() }); }
      this.checkEnd();
    }
    goalsDone() { return this.goals.length > 0 && this.goals.every(g => g.have >= g.n); }
    checkEnd() {
      if (this.over) return; const h = this.hunt;
      if (this.mode !== 'versus' && h.t !== 'survival' && this.goalsDone()) return this.finish(true, 'complete');
      if (this.mode === 'versus' && this.t >= this.timeLimit) return this.finish(true, 'time');
      if (this.mode !== 'versus' && h.t === 'survival' && h.waves && this.waveIdx >= h.waves.length && !this.dinos.some(d => d.wave && d.st !== 'dead')) return this.finish(true, 'survived');
      const pl = Object.values(this.players); if (pl.length && pl.every(p => p.down) && this.mode !== 'versus') return this.finish(false, 'killed');
    }
    finish(win, reason) { this.over = true; const ps = {}; for (const id in this.players) { const p = this.players[id]; ps[id] = { name: p.name, score: p.score, kills: p.kills, shots: p.shots, hits: p.hits, weak: p.weak, cash: p.cash, xp: p.xp, deaths: p.deaths }; }
      let winner = null; if (this.mode === 'versus') { let best = -1; for (const id in ps) if (ps[id].score > best) { best = ps[id].score; winner = id; } }
      this.result = { win, reason, time: Math.round(this.t), players: ps, winner, hunt: this.hunt.id, mode: this.mode }; this.emit({ k: 'end', result: this.result }); }
    hurtPlayer(p, dmg, dn) { if (p.down) return; const j = this.jeepOf(p);
      if (j) { j.hp -= dmg * 1.3; const a = Math.atan2(j.z - dn.z, j.x - dn.x); for (let k = 0; k < 6; k++) { const nx = j.x + Math.cos(a) * .25, nz = j.z + Math.sin(a) * .25; if (jeepFree(this.T, nx, nz, j.h, j.x, j.z) !== true) break; j.x = nx; j.z = nz; } j.v *= .3; jeepPose(this.T, j);
        this.emit({ k: 'jeephit', j: j.id, by: dn.id, hp: Math.max(0, Math.round(j.hp)) }); dmg = Math.round(dmg * .3); if (j.hp <= 0) { this.jeepStep(0); } }
      p.hp -= dmg; this.emit({ k: 'hurt', p: p.id, dmg, hp: Math.max(0, p.hp), by: dn.id });
      if (p.hp <= 0) { p.hp = 0; p.down = this.mode === 'solo' ? 999 : (this.mode === 'versus' ? 8 : 12); p.deaths++; if (this.mode === 'versus') p.score = Math.max(0, p.score - 50);
        this.emit({ k: 'down', p: p.id, t: p.down }); for (const d of this.dinos) if (d.target === p.id) { d.target = null; d.alarm = 0; } this.checkEnd(); } }
    step(dt) {
      if (this.over) return; dt = Math.min(dt, .1); this.t += dt; const T = this.T;
      // players
      for (const p of Object.values(this.players)) { if (p.adren > 0) p.adren -= dt; if (p.down && p.down < 900) { p.down -= dt; if (p.down <= 0) { p.down = 0; p.hp = this.mode === 'versus' ? 100 : 50; this.emit({ k: 'up', p: p.id, hp: p.hp }); } } }
      // boss arrival
      if (this.bossT != null && this.bossT > 0) { this.bossT -= dt; if (this.bossT <= 0) { const bd = this.spawn(this.hunt.boss.sp, { boss: this.hunt.boss, minR: 170, maxR: 230 }); this.emit({ k: 'boss', id: bd.id, name: bd.bossName }); this.emit({ k: 'roar', id: bd.id }); } }
      if (this.jeeps.length) this.jeepStep(dt);
      if (this.herds.length) this.herdStep(dt);
      // survival waves
      if (this.hunt.t === 'survival' && this.hunt.waves && this.mode !== 'versus') { // the next wave comes a few seconds after the last one is down
        for (const d of this.dinos) if (d.wave && d.st !== 'dead' && this.t - d.waveT > 75) { // a straggler that never closed in breaks off, so a wave can always end
          let nd = 1e9; for (const p of Object.values(this.players)) if (!p.down) nd = Math.min(nd, Math.hypot(p.x - d.x, p.z - d.z)); if (nd > 25) { d.wave = 0; d.aggro = false; d.st = 'flee'; d.timer = 0; } }
        if (this.waveIdx < this.hunt.waves.length && !this.dinos.some(d => d.wave && d.st !== 'dead')) { if (this.waveAt == null) this.waveAt = this.t + (this.waveIdx ? 6 : 8);
          if (this.t >= this.waveAt) { this.waveAt = null; const [sp, n] = this.hunt.waves[this.waveIdx]; const cnt = Math.round(n * (this.hpScale > 1 ? 1.3 : 1));
            for (let i = 0; i < cnt; i++) { const w = this.spawn(sp, { aggro: true, minR: 110, maxR: 180 }); if (w) { w.wave = 1; w.waveT = this.t; } } this.waveIdx++; this.emit({ k: 'wave', n: this.waveIdx, of: this.hunt.waves.length }); } }
        if (this.waveIdx >= this.hunt.waves.length) this.checkEnd(); }
      else if (this.hunt.t === 'survival' && this.mode === 'versus') { /* versus on survival map: keep pressure */ if (this.dinos.filter(d => d.st !== 'dead').length < 4) this.spawn(this.hunt.spawn[0][0], { aggro: true }); }
      // respawns
      for (let i = this.respawnQ.length - 1; i >= 0; i--) { const r = this.respawnQ[i]; if (this.t >= r.at) { this.respawnQ.splice(i, 1); this.spawn(r.sp, { trophy: r.trophy, minR: 140, maxR: 300 }); } }
      // projectiles
      for (let i = this.proj.length - 1; i >= 0; i--) { const q = this.proj[i]; q.life -= dt; q.vy -= (q.W.grav || 0) * dt;
        const sp = Math.hypot(q.vx, q.vy, q.vz), seg = sp * dt, d = [q.vx / sp, q.vy / sp, q.vz / sp], o = [q.x, q.y, q.z]; const r = this.trace(o, d, seg);
        if (r.dn || (r.pt && r.t <= seg) || q.life <= 0) { this.proj.splice(i, 1); const pt = r.pt || o;
          if (q.W.splash) { this.emit({ k: 'boom', pt, r: q.W.splash }); this.alarm(pt[0], pt[2], 120, q.pid); const direct = r.dn;
            if (direct) this.damage(direct, q.W.dmg * partMult(direct.sp, r.part), r.part, q.pid, pt, q.W);
            for (const dn of this.dinos) { if (dn === direct || dn.st === 'dead') continue; const dd = Math.hypot(dn.x - pt[0], dn.y + body(dn.sp, dn.size).H - pt[1], dn.z - pt[2]) - body(dn.sp, dn.size).H * .6; if (dd < q.W.splash) this.damage(dn, q.W.dmg * .6 * (1 - Math.max(0, dd) / q.W.splash), 'body', q.pid, pt, null); }
            if (direct) this.players[q.pid] && this.players[q.pid].hits++;
          } else if (r.dn) { this.damage(r.dn, q.W.dmg * partMult(r.dn.sp, r.part), r.part, q.pid, r.pt, q.W); if (this.players[q.pid]) this.players[q.pid].hits++; }
          else if (r.pt) this.emit({ k: 'imp', pt: r.pt });
          continue; }
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
      // dinos
      for (let i = this.dinos.length - 1; i >= 0; i--) { const dn = this.dinos[i];
        if (dn.st === 'dead') { dn.deadT += dt; if (dn.deadT > 45 && this.dinos.length > 12) this.dinos.splice(i, 1); continue; }
        if (dn.poison.length) { let pd = 0, by = null; dn.poison = dn.poison.filter(q => { q.t -= dt; pd += q.dps * dt; by = q.by; return q.t > 0; }); dn.ptick = (dn.ptick || 0) + pd; if (dn.ptick >= 5) { const a = Math.round(dn.ptick); dn.ptick = 0; dn.hp -= a; this.emit({ k: 'hit', id: dn.id, p: by, part: 'poison', dmg: a }); if (dn.hp <= 0) { this.kill(dn, 'body', by); continue; } } }
        this.think(dn, dt);
        if (dn.st === 'gone') { this.dinos.splice(i, 1); if (this.hunt.t !== 'survival' && !dn.boss && dn.herd == null) this.respawnQ.push({ sp: dn.sp, at: this.t + 4, trophy: dn.trophy }); this.emit({ k: 'escape', id: dn.id, sp: dn.sp, trophy: dn.trophy }); }
      }
      for (const dn of this.dinos) { if (!dn.hist) dn.hist = []; dn.hist.push([this.t, dn.x, dn.y, dn.z, dn.h, dn.alt || 0]); if (dn.hist.length > 14) dn.hist.shift(); }
      this.checkEnd();
    }
    // lag compensation: temporarily move dinos to where a client saw them at match time vt
    rewind(vt) { const saved = []; if (!(vt > 0) || vt >= this.t) return saved; vt = Math.max(this.t - .6, vt);
      for (const dn of this.dinos) { const h = dn.hist; if (!h || h.length < 2 || dn.st === 'dead') continue; let a = null, b = null; for (let i = h.length - 1; i > 0; i--) if (h[i - 1][0] <= vt) { a = h[i - 1]; b = h[i]; break; } if (!a) { a = b = h[0]; }
        const f = b[0] > a[0] ? Math.min(1, (vt - a[0]) / (b[0] - a[0])) : 0; let dh = b[4] - a[4]; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI;
        saved.push([dn, dn.x, dn.y, dn.z, dn.h, dn.alt]); dn.x = a[1] + (b[1] - a[1]) * f; dn.y = a[2] + (b[2] - a[2]) * f; dn.z = a[3] + (b[3] - a[3]) * f; dn.h = a[4] + dh * f; dn.alt = a[5] + (b[5] - a[5]) * f; }
      return saved; }
    restore(saved) { for (const [dn, x, y, z, h, alt] of saved) { dn.x = x; dn.y = y; dn.z = z; dn.h = h; dn.alt = alt; } }
    // sight + hearing: builds dn.aware (0 calm, >=.35 suspicious, >=1 alerted) toward the most noticeable hunter
    perceive(dn, dt, beh) { const S = SPECIES[dn.sp]; let best = null, bg = 0;
      const sight = (S.detect || (beh === 'aggressive' ? 105 : beh === 'skittish' ? 95 : 80)) * (dn.boss ? 1.25 : 1) * (dn.size > 1.2 ? 1.1 : 1), fov = beh === 'aggressive' ? 1.35 : 2.0;
      for (const p of this.alivePlayers()) { const dx = p.x - dn.x, dz = p.z - dn.z, d = Math.hypot(dx, dz); if (d > sight * 1.4 + 60) continue; let g = 0; const mv = p.mv || 0;
        const vis = (p.crouch ? .5 : 1) * (mv > .3 ? (p.sprint ? 1.35 : 1) : .6) * (p.hide ? .3 : 1) * (p.stand >= 0 ? .6 : 1), R = sight * vis;
        if (d < R && (d < 12 || Math.abs(angDiff(Math.atan2(dz, dx), dn.h)) < fov)) { const eye = [dn.x, dn.y + body(dn.sp, dn.size).H * 1.5, dn.z], dd = [dx / (d || 1), (p.y - eye[1]) / (d || 1), dz / (d || 1)], l = Math.hypot(dd[0], dd[1], dd[2]); dd[0] /= l; dd[1] /= l; dd[2] /= l;
          const dist3 = d * l; if (rayTerrain(this.T, eye, dd, dist3 - 1) >= dist3 - 1.5 && rayObs(this.T, eye, dd, dist3 - 1) >= dist3 - 1.5) g += 1.8 * (1 - d / R) + .25; }
        const nR = mv > .3 ? (p.sprint ? 55 : (p.crouch ? 7 : 22)) : 0; if (d < nR) g += 1.4 * (1 - d / nR) + .1;
        if (g > bg) { bg = g; best = p; } }
      if (best) { dn.aware = Math.min(1.6, (dn.aware || 0) + bg * dt); dn.sus = best.id; dn.susX = best.x; dn.susZ = best.z; } else dn.aware = Math.max(0, (dn.aware || 0) - .09 * dt); }
    think(dn, dt) {
      const S = SPECIES[dn.sp], T = this.T, b = body(dn.sp, dn.size); let beh = S.beh; if (dn.aggro && beh !== 'flyer') beh = 'aggressive';
      if (dn.alarm > 0) dn.alarm -= dt; dn.timer -= dt; if (dn.atkT > 0) dn.atkT -= dt;
      if (dn.stagger > 0) { dn.stagger -= dt; dn.v = 0; dn.st = 'graze'; return; }
      dn.perT -= dt; if (dn.perT <= 0) { dn.perT = .25; if (beh !== 'flyer') this.perceive(dn, .25, beh); }
      const [np, nd] = this.nearestPlayer(dn.x, dn.z); let tp = dn.target != null ? this.players[dn.target] : null; if (tp && tp.down) { tp = null; dn.target = null; }
      const runV = S.spd[1] * (dn.enraged ? 1.3 : 1) * (dn.boss ? 1.05 : 1), walkV = S.spd[0];
      let want = dn.h, v = 0;
      if (beh === 'flyer') { const tgt = tp || (nd < (S.detect || 200) ? np : null);
        if (np) { const k = Math.min(1, dt * .08); dn.ocx += (np.x - dn.ocx) * k; dn.ocz += (np.z - dn.ocz) * k; }
        if (dn.st === 'dive' && tgt) { const dx = tgt.x - dn.x, dz = tgt.z - dn.z, dist = Math.hypot(dx, dz); want = Math.atan2(dz, dx); v = runV;
          const gy = T.h(dn.x, dn.z); const targetAlt = Math.max(0, tgt.y - gy - b.H * .2); dn.alt += (targetAlt - dn.alt) * Math.min(1, dt * 1.2 * (60 / Math.max(15, dist)));
          if (dist < S.atk.reach + 1 && Math.abs(dn.y + dn.alt - tgt.y) < 3) { if (dn.atkT <= 0) { this.hurtPlayer(tgt, S.atk.dmg, dn); dn.atkT = S.atk.int; } dn.st = 'fly'; dn.timer = 5 + this.rng() * 4; }
          if (dn.timer < -12) { dn.st = 'fly'; dn.timer = 4; } }
        else { dn.st = 'fly'; dn.oa += dt * runV * .6 / dn.orbit; const ox = dn.ocx + Math.cos(dn.oa) * dn.orbit, oz = dn.ocz + Math.sin(dn.oa) * dn.orbit; want = Math.atan2(oz - dn.z, ox - dn.x); v = S.spd[0] * 1.6;
          dn.alt += ((dn.hurt ? 22 : 32) - dn.alt) * Math.min(1, dt * .5); if (tgt && dn.timer <= 0 && (dn.alarm > 0 || this.mode !== 'solo' || this.rng() < .5)) { dn.st = 'dive'; dn.timer = 0; } else if (dn.timer <= 0) dn.timer = 3 + this.rng() * 4; }
        this.turnMove(dn, want, v, dt, 2.2, true); return; }
      const aw = dn.aware || 0, sus = dn.sus != null ? this.players[dn.sus] : null, susOk = sus && !sus.down;
      const alerted = aw >= 1 || dn.alarm > 0;
      let hostile = null;
      if (beh === 'aggressive') hostile = (dn.aggro || alerted) ? (tp || (susOk ? sus : null) || (dn.aggro ? np : null)) : null;
      else if (beh === 'defensive') { const cand = tp || (susOk ? sus : null); if (cand && ((dn.hurt && dn.alarm > 0) || (alerted && Math.hypot(cand.x - dn.x, cand.z - dn.z) < 28))) hostile = cand; }
      if (hostile) { const dx = hostile.x - dn.x, dz = hostile.z - dn.z, dist = Math.hypot(dx, dz); dn.target = hostile.id; want = Math.atan2(dz, dx);
        const reach = S.atk.reach * dn.size + 2.4, chargeR = (dn.boss ? 110 : 60) * (b.H > 3 ? 1.2 : 1), canReach = hostile.stand < 0 || b.H * 1.7 > 3.4;
        if (dist > reach) { if (dist < chargeR || dn.hurt || dn.enraged || dn.aggro || beh === 'defensive') { dn.st = 'charge'; v = runV; } else { dn.st = 'stalk'; v = Math.min(runV, walkV * 1.5); } }
        else if (!canReach) { dn.st = 'alert'; v = 0; if (dn.atkT <= 0) { dn.atkT = 3 + this.rng() * 2; this.emit({ k: 'roar', id: dn.id }); } }
        else if (rayObs(T, [dn.x, dn.y + 1, dn.z], [dx / (dist || 1), 0, dz / (dist || 1)], dist) < dist - .3) { dn.st = 'charge'; v = walkV; want += .9; } // something in the way: work around it
        else { dn.st = 'attack'; v = 0; if (dn.atkT <= 0) { dn.atkT = S.atk.int; this.hurtPlayer(hostile, Math.round(S.atk.dmg * (dn.boss ? .8 : .85) * (dn.enraged ? 1.25 : 1)), dn); } }
        if (dn.boss && !dn.roared && dist < 170) { dn.roared = 1; this.emit({ k: 'roar', id: dn.id }); }
        if (beh === 'defensive' && !dn.hurt && dist > 70) { dn.target = null; dn.aware = .6; }
      } else if (dn.herd != null && this.herds[dn.herd]) { this.herdThink(dn, this.herds[dn.herd], S, dt, alerted, susOk ? sus : (alerted ? np : null)); return;
      } else if (beh === 'aggressive' && !dn.aggro && !dn.boss && this.herds.length && this.preyThink(dn, S, dt)) { return;
      } else if ((beh === 'skittish' || beh === 'passive' || beh === 'defensive') && alerted && (susOk || np)) {
        const from = susOk ? sus : np, away = Math.atan2(dn.z - from.z, dn.x - from.x);
        if (dn.fleeA == null || dn.timer <= 0) { dn.fleeA = away + (this.rng() - .5) * 1.2; dn.timer = 2 + this.rng() * 2;
          if (dn.st !== 'flee') for (const o of this.dinos) if (o !== dn && o.st !== 'dead' && o.sp === dn.sp && Math.hypot(o.x - dn.x, o.z - dn.z) < 45) { o.aware = Math.max(o.aware || 0, 1.05); o.sus = dn.sus; } }
        want = dn.fleeA; const r = Math.hypot(dn.x, dn.z);
        if (beh !== 'skittish' && r > PLAY_R - 70) want = Math.atan2(dn.z, dn.x) + Math.PI / 2; // big animals circle instead of leaving
        dn.st = beh === 'passive' ? 'walk' : 'flee'; v = beh === 'passive' ? walkV * 1.6 : runV;
        if (r > PLAY_R - 12 && beh === 'skittish') { dn.st = 'gone'; return; }
        if (dn.alarm <= 0 && aw < 1 && Math.hypot(from.x - dn.x, from.z - dn.z) > 160) { dn.aware = .5; }
      } else if (aw >= .35 && susOk) {
        const dx = dn.susX - dn.x, dz = dn.susZ - dn.z, dist = Math.hypot(dx, dz); want = Math.atan2(dz, dx); dn.fleeA = null;
        if (beh === 'aggressive' && dist > 8) { dn.st = 'stalk'; v = walkV * .8; } else { dn.st = 'alert'; v = 0; }
      } else { dn.fleeA = null; if (!dn.alarm || dn.alarm <= 0) dn.hurt = 0; if (dn.target != null && aw < .2) dn.target = null;
        if (dn.timer <= 0) { dn.timer = 3 + this.rng() * 6; dn.mode = this.rng() < .45 ? 'graze' : 'walk'; dn.wander = dn.h + (this.rng() - .5) * 2.2; const r = Math.hypot(dn.x, dn.z); if (r > PLAY_R - 70) dn.wander = Math.atan2(-dn.z, -dn.x) + (this.rng() - .5); }
        dn.st = dn.mode === 'walk' ? 'walk' : 'graze'; v = dn.st === 'walk' ? walkV : 0; want = dn.wander == null ? dn.h : dn.wander; }
      this.turnMove(dn, want, v, dt, dn.st === 'charge' ? 2.4 : 1.4, false);
    }
    turnMove(dn, want, v, dt, rate, fly) {
      const T = this.T; dn.v = v;
      if (!fly && v > 0) { // steer around trees, rocks, cliffs and deep water
        const br = Math.min(1.3, Math.max(.45, body(dn.sp, dn.size).H * .32)), look = 2.5 + v * .45;
        const free = (h) => { const x = dn.x + Math.cos(h) * look, z = dn.z + Math.sin(h) * look, gh = T.h(x, z); if (gh < WATER - (dn.size * SPECIES[dn.sp].H > 3 ? 2.2 : .6)) return false; if (gh - dn.y > look * 1.2) return false; const q = pushOut(T, x, z, br); return q[0] === x && q[1] === z && Math.hypot(x, z) < PLAY_R + (dn.st === 'flee' ? 30 : 0); };
        if (!free(want)) { for (const k of [.45, -.45, .9, -.9, 1.4, -1.4, 2.1, -2.1]) { if (free(want + k)) { want += k; break; } } }
      }
      let da = angDiff(want, dn.h); dn.h += Math.max(-rate * dt, Math.min(rate * dt, da));
      if (!v) return; let nx = dn.x + Math.cos(dn.h) * v * dt, nz = dn.z + Math.sin(dn.h) * v * dt;
      if (!fly) { const big = dn.size * SPECIES[dn.sp].H > 3, br = Math.min(1.3, Math.max(.45, body(dn.sp, dn.size).H * .32));
        const q = moveBody(T, dn.x, dn.z, nx, nz, br, { maxSlope: 1.5, deep: big ? 2.4 : .8, lim: PLAY_R + (dn.st === 'flee' ? 30 : 0) });
        const moved = Math.hypot(q[0] - dn.x, q[1] - dn.z); if (moved < v * dt * .3) { dn.blocked = (dn.blocked || 0) + dt; if (dn.blocked > .7) { dn.blocked = 0; dn.wander = dn.h + Math.PI * (.6 + this.rng() * .8); dn.fleeA = dn.wander; dn.timer = 2; dn.h += 1.2; } } else dn.blocked = 0;
        nx = q[0]; nz = q[1]; }
      else { const r = Math.hypot(nx, nz); if (r > PLAY_R + 40) { nx *= (PLAY_R + 40) / r; nz *= (PLAY_R + 40) / r; } }
      dn.x = nx; dn.z = nz; dn.y = T.h(nx, nz);
    }
    // compact network snapshot
    // thin: leave out live herd animals more than 200 m from every hunter (the server sends them only every few snapshots)
    snapshot(o) { const pl = o && o.thin ? Object.values(this.players) : null; const far = d => d.herd != null && d.st !== 'dead' && pl.every(p => Math.abs(p.x - d.x) + Math.abs(p.z - d.z) > 260);
      return { t: +this.t.toFixed(2), tl: isFinite(this.timeLimit) ? this.timeLimit : 0, d: (pl ? this.dinos.filter(d => !far(d)) : this.dinos).map(d => [d.id, SP_IDS.indexOf(d.sp), +d.x.toFixed(2), +(d.y + (d.alt || 0)).toFixed(2), +d.z.toFixed(2), +d.h.toFixed(3), ST[d.st] | 0, Math.max(0, Math.round(d.hp / d.maxhp * 100)), (d.trophy ? 1 : 0) | (d.boss ? 2 : 0) | (d.enraged ? 4 : 0) | (d.herd != null ? 8 : 0), +d.size.toFixed(2), +d.v.toFixed(1)]),
      p: Object.values(this.players).map(p => [p.id, +p.yaw.toFixed(3), +p.pitch.toFixed(3), p.stand, Math.round(p.hp), p.score, p.down > 0 ? 1 : 0, p.kills.length, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), (p.crouch ? 1 : 0) | (p.sprint ? 2 : 0) | (p.hide ? 4 : 0) | (p.veh != null ? 8 : 0), +p.mv.toFixed(1)]), g: this.goals.map(g => g.have), j: this.jeeps.map(j => [j.id, +j.x.toFixed(2), +j.y.toFixed(2), +j.z.toFixed(2), +j.h.toFixed(3), +j.pitch.toFixed(3), +j.roll.toFixed(3), +j.v.toFixed(1), j.drv == null ? -1 : j.drv, j.pas == null ? -1 : j.pas, Math.round(j.hp)]) }; }
    drainEvents() { const e = this.events; this.events = []; return e; }
  }
  const api = { mulberry, strSeed, terrain, body, rayDino, rayTerrain, rayObs, moveBody, pushOut, killCash, JEEP, driveJeep, jeepFree, jeepPose, seatPos, chaseCam, camFloor, settle, rockTop, grad, spreadDirs, partMult, Match, ST, SP_IDS, huntById, T_HALF, T_SIZE, PLAY_R, WATER, SPEED, angDiff };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PS_SIM = api;
})(typeof self !== 'undefined' ? self : this);
