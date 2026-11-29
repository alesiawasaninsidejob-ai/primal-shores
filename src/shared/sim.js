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
  const T_SIZE = 640, T_STEP = 2.5, T_N = Math.round(T_SIZE / T_STEP) + 1, T_HALF = T_SIZE / 2;
  const STANDS = [[0, 0], [-22, 8], [22, 8]];
  const WATER = 2.6; // water surface height (terrain heights include +4 offset)
  const terrainCache = {};
  function terrain(seed) {
    if (terrainCache[seed]) return terrainCache[seed];
    const g = new Float32Array(T_N * T_N), s = seed % 100000;
    const raw = (x, z) => { const r = Math.hypot(x, z);
      let h = (fbm(x / 130, z / 130, s, 4) - .45) * 16 + (fbm(x / 30, z / 30, s + 99, 3) - .5) * 4;
      const ridge = 1 - Math.abs(fbm(x / 70, z / 70, s + 7, 3) * 2 - 1); h += ridge * ridge * 26 * sm(200, 270, r) * sm(320, 280, r);  // rim mountains
      h += 14 * Math.exp(-(r * r) / (48 * 48));                     // central hill where the stands are
      const edge = sm(250, 315, r); return h * (1 - edge) - 9 * edge; };
    const top = Math.max(raw(0, 0), ...STANDS.map(st => raw(st[0], st[1]))) + 1.5;
    for (let j = 0; j < T_N; j++) for (let i = 0; i < T_N; i++) {
      const x = -T_HALF + i * T_STEP, z = -T_HALF + j * T_STEP; let h = raw(x, z);
      for (const st of STANDS) { const d = Math.hypot(x - st[0], z - st[1]); const f = sm(14, 4, d); h = h * (1 - f) + top * f; }
      g[j * T_N + i] = Math.max(-12, h + 4);
    }
    const t = { seed, g, n: T_N, step: T_STEP, half: T_HALF, size: T_SIZE,
      h(x, z) { const fx = (x + T_HALF) / T_STEP, fz = (z + T_HALF) / T_STEP; let i = Math.floor(fx), j = Math.floor(fz);
        if (i < 0) i = 0; if (j < 0) j = 0; if (i > T_N - 2) i = T_N - 2; if (j > T_N - 2) j = T_N - 2;
        const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)), a = g[j * T_N + i], b = g[j * T_N + i + 1], c = g[(j + 1) * T_N + i], d = g[(j + 1) * T_N + i + 1];
        return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); } };
    t.stands = STANDS.map(s => ({ x: s[0], z: s[1], y: t.h(s[0], s[1]) + 4.6 }));
    terrainCache[seed] = t; return t;
  }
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
  function rayTerrain(T, o, d, maxT) { const step = 2; let prev = 0;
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
  const ST = { graze: 0, walk: 1, run: 2, flee: 2, charge: 3, attack: 4, dead: 5, fly: 6, dive: 7 };
  function huntById(id) { return HUNTS.find(h => h.id === id); }
  class Match {
    constructor(o) {
      this.hunt = huntById(o.hunt) || HUNTS[0]; this.mode = o.mode || 'solo'; this.seed = (o.seed == null ? strSeed(this.hunt.id) : o.seed) >>> 0;
      this.T = terrain(this.seed % 100000); this.rng = mulberry(this.seed ^ 0x9e3779b9); this.region = REGIONS.findIndex(r => r.id === this.hunt.region);
      this.t = 0; this.dinos = []; this.nid = 1; this.events = []; this.proj = []; this.over = false; this.result = null; this.respawnQ = [];
      this.timeLimit = o.timeLimit || (this.mode === 'versus' ? D.VERSUS_TIME : (this.hunt.time || 300));
      this.goals = (this.hunt.goal || []).map(g => Object.assign({ have: 0 }, g)); this.waveIdx = 0;
      this.players = {}; (o.players || [{ id: 1, name: 'Hunter' }]).forEach((p, i) => this.addPlayer(p, i));
      const mul = this.mode === 'versus' ? 1.5 : (this.mode === 'coop' ? 1 + .25 * (Object.keys(this.players).length - 1) : 1);
      this.spawnList = (this.hunt.spawn || []).map(([sp, n]) => [sp, Math.max(1, Math.round(n * mul))]);
      for (const [sp, n] of this.spawnList) for (let i = 0; i < n; i++) this.spawn(sp, {});
      const tg = this.goals.find(g => g.trophy); if (tg) { const c = this.dinos.find(d => d.sp === tg.sp); if (c) this.makeTrophy(c); else this.spawn(tg.sp, { trophy: 1 }); }
      if (this.hunt.boss) this.bossT = 4;
      this.hpScale = this.mode === 'coop' ? 1 + .45 * (Object.keys(this.players).length - 1) : 1;
    }
    addPlayer(p, i) { const st = this.T.stands[i % 3]; this.players[p.id] = { id: p.id, name: p.name || 'Hunter', stand: i % 3, x: st.x, y: st.y, z: st.z, yaw: 0, pitch: 0, hp: 100, down: 0, score: 0, kills: [], shots: 0, hits: 0, weak: 0, cash: 0, xp: 0, lastShot: -9, adren: 0, deaths: 0 }; }
    removePlayer(id) { delete this.players[id]; }
    alivePlayers() { return Object.values(this.players).filter(p => !p.down); }
    emit(e) { this.events.push(e); }
    makeTrophy(dn) { dn.trophy = 1; dn.size = 1.28; dn.kg = Math.round(SPECIES[dn.sp].kg[1] * (1.12 + this.rng() * .15)); dn.maxhp = dn.hp = SPECIES[dn.sp].hp * 1.35 * (this.hpScale || 1); }
    landPoint(minR, maxR) { for (let k = 0; k < 60; k++) { const a = this.rng() * Math.PI * 2, r = minR + this.rng() * (maxR - minR), x = Math.cos(a) * r, z = Math.sin(a) * r; if (this.T.h(x, z) > WATER + .8) return [x, z]; } return [minR, 0]; }
    spawn(sp, o) {
      const S = SPECIES[sp], [x, z] = o.at || this.landPoint(o.minR || 95, o.maxR || 230), size = o.size || (.88 + this.rng() * .24);
      const dn = { id: this.nid++, sp, x, z, y: this.T.h(x, z), h: this.rng() * 6.283, v: 0, st: 'graze', hp: 0, maxhp: 0, size, trophy: 0, boss: 0,
        kg: Math.round(S.kg[0] + (S.kg[1] - S.kg[0]) * Math.min(1, Math.max(0, (size - .88) / .24))), alarm: 0, timer: 1 + this.rng() * 4, target: null, atkT: 0, poison: [], aggro: !!o.aggro, alt: 0, tgtH: 0, deadT: 0 };
      dn.maxhp = dn.hp = S.hp * size * (this.hpScale || 1);
      if (S.beh === 'flyer') { dn.alt = 30 + this.rng() * 15; dn.st = 'fly'; dn.orbit = 60 + this.rng() * 70; dn.oa = Math.atan2(z, x); }
      if (o.trophy) this.makeTrophy(dn);
      if (o.boss) { const B = o.boss; dn.boss = 1; dn.size = B.size; dn.bossName = B.name; dn.maxhp = dn.hp = S.hp * B.hp * (this.hpScale || 1); dn.armor = B.armor || 1; dn.kg = Math.round(S.kg[1] * 1.3); dn.aggro = true; }
      this.dinos.push(dn); return dn;
    }
    nearestPlayer(x, z) { let best = null, bd = Infinity; for (const p of this.alivePlayers()) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return [best, bd]; }
    alarm(x, z, radius, by) { if (radius <= 0) return; for (const dn of this.dinos) { if (dn.st === 'dead') continue; if (Math.hypot(dn.x - x, dn.z - z) < radius) { dn.alarm = 12; if (!dn.target && by) dn.target = by; } } }
    setAim(pid, a) { const p = this.players[pid]; if (!p) return; p.yaw = +a.yaw || 0; p.pitch = Math.max(-1.5, Math.min(1.5, +a.pitch || 0)); if (a.stand != null && a.stand !== p.stand && a.stand >= 0 && a.stand < 3) { p.stand = a.stand | 0; const st = this.T.stands[p.stand]; p.x = st.x; p.y = st.y; p.z = st.z; } }
    useItem(pid, item) { const p = this.players[pid]; if (!p || p.down) return false; if (item === 'medkit') { p.hp = Math.min(100, p.hp + 60); this.emit({ k: 'heal', p: pid, hp: p.hp }); return true; } if (item === 'adren') { p.adren = 10; return true; } return item === 'xray'; }
    // shot: {w, lv, o:[x,y,z], d:[x,y,z], s:seed}
    shoot(pid, sh) {
      const p = this.players[pid]; if (!p || p.down || this.over) return false; const W = D.wStats(sh.w, sh.lv); if (!W) return false;
      if (this.t - p.lastShot < .75 / W.rate) return false; p.lastShot = this.t;
      let d = sh.d; const l = Math.hypot(d[0], d[1], d[2]); if (!(l > 0)) return false; d = [d[0] / l, d[1] / l, d[2] / l];
      const o = [p.x, p.y, p.z]; // server-authoritative origin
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
    trace(o, d, maxT) { const tt = rayTerrain(this.T, o, d, maxT); let best = null;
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
      const cash = Math.round(S.value * (dn.kg / ((S.kg[0] + S.kg[1]) / 2)) * (weak ? 1.5 : 1) * (dn.trophy ? 2.5 : 1) * (dn.boss ? 3 : 1) / 10) * 10;
      const xp = Math.round(S.xp * (weak ? 1.25 : 1) * (dn.boss ? 2 : 1));
      const p = this.players[pid];
      const rec = { sp: dn.sp, kg: dn.kg, part, weak, trophy: dn.trophy, boss: dn.boss, name: dn.bossName || null, pts, cash };
      if (p) { p.score += pts; p.cash += cash; p.xp += xp; if (weak) p.weak++; p.kills.push(rec); }
      this.emit({ k: 'kill', id: dn.id, p: pid, part, pts, cash, weak, sp: dn.sp, kg: dn.kg, trophy: dn.trophy, boss: dn.boss });
      if (this.mode !== 'versus') for (const g of this.goals) { if (g.have >= g.n) continue; if (!D.goalMatch(g.sp, dn.sp)) continue; if (g.trophy && !dn.trophy) continue; if (g.boss && !dn.boss) continue;
        if (g.req === 'weak' && !weak) continue; if (g.req === 'head' && part !== 'head') continue; g.have++; this.emit({ k: 'goal', goals: this.goals.map(g => g.have) }); break; }
      if (!dn.boss && this.hunt.t !== 'survival') { const isGoal = this.mode === 'versus' || this.goals.some(g => D.goalMatch(g.sp, dn.sp)); this.respawnQ.push({ sp: dn.sp, at: this.t + (isGoal ? 6 + this.rng() * 8 : 25 + this.rng() * 15), trophy: dn.trophy && !this.goalsDone() }); }
      this.checkEnd();
    }
    goalsDone() { return this.goals.length > 0 && this.goals.every(g => g.have >= g.n); }
    checkEnd() {
      if (this.over) return; const h = this.hunt;
      if (this.mode !== 'versus' && h.t !== 'survival' && this.goalsDone()) return this.finish(true, 'complete');
      if (this.t >= this.timeLimit) { if (this.mode === 'versus') return this.finish(true, 'time'); return this.finish(h.t === 'survival', h.t === 'survival' ? 'survived' : 'timeout'); }
      const pl = Object.values(this.players); if (pl.length && pl.every(p => p.down) && this.mode !== 'versus') return this.finish(false, 'killed');
    }
    finish(win, reason) { this.over = true; const ps = {}; for (const id in this.players) { const p = this.players[id]; ps[id] = { name: p.name, score: p.score, kills: p.kills, shots: p.shots, hits: p.hits, weak: p.weak, cash: p.cash, xp: p.xp, deaths: p.deaths }; }
      let winner = null; if (this.mode === 'versus') { let best = -1; for (const id in ps) if (ps[id].score > best) { best = ps[id].score; winner = id; } }
      this.result = { win, reason, time: Math.round(this.t), players: ps, winner, hunt: this.hunt.id, mode: this.mode }; this.emit({ k: 'end', result: this.result }); }
    hurtPlayer(p, dmg, dn) { if (p.down) return; p.hp -= dmg; this.emit({ k: 'hurt', p: p.id, dmg, hp: Math.max(0, p.hp), by: dn.id });
      if (p.hp <= 0) { p.hp = 0; p.down = this.mode === 'solo' ? 999 : (this.mode === 'versus' ? 8 : 12); p.deaths++; if (this.mode === 'versus') p.score = Math.max(0, p.score - 50);
        this.emit({ k: 'down', p: p.id, t: p.down }); for (const d of this.dinos) if (d.target === p.id) { d.target = null; d.alarm = 0; } this.checkEnd(); } }
    step(dt) {
      if (this.over) return; dt = Math.min(dt, .1); this.t += dt; const T = this.T;
      // players
      for (const p of Object.values(this.players)) { if (p.adren > 0) p.adren -= dt; if (p.down && p.down < 900) { p.down -= dt; if (p.down <= 0) { p.down = 0; p.hp = this.mode === 'versus' ? 100 : 50; this.emit({ k: 'up', p: p.id, hp: p.hp }); } } }
      // boss arrival
      if (this.bossT != null && this.bossT > 0) { this.bossT -= dt; if (this.bossT <= 0) { const bd = this.spawn(this.hunt.boss.sp, { boss: this.hunt.boss, minR: 205, maxR: 240 }); this.emit({ k: 'boss', id: bd.id, name: bd.bossName }); this.emit({ k: 'roar', id: bd.id }); } }
      // survival waves
      if (this.hunt.t === 'survival' && this.hunt.waves && this.mode !== 'versus') { const per = this.timeLimit / (this.hunt.waves.length + 1);
        while (this.waveIdx < this.hunt.waves.length && this.t >= per * (this.waveIdx + 1) - per * .7) { const [sp, n] = this.hunt.waves[this.waveIdx]; const cnt = Math.round(n * (this.hpScale > 1 ? 1.3 : 1));
          for (let i = 0; i < cnt; i++) this.spawn(sp, { aggro: true, minR: 120, maxR: 200 }); this.waveIdx++; this.emit({ k: 'wave', n: this.waveIdx, of: this.hunt.waves.length }); } }
      else if (this.hunt.t === 'survival' && this.mode === 'versus') { /* versus on survival map: keep pressure */ if (this.dinos.filter(d => d.st !== 'dead').length < 4) this.spawn(this.hunt.spawn[0][0], { aggro: true }); }
      // respawns
      for (let i = this.respawnQ.length - 1; i >= 0; i--) { const r = this.respawnQ[i]; if (this.t >= r.at) { this.respawnQ.splice(i, 1); this.spawn(r.sp, { trophy: r.trophy, minR: 150, maxR: 235 }); } }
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
        if (dn.st === 'gone') { this.dinos.splice(i, 1); if (this.hunt.t !== 'survival' && !dn.boss) this.respawnQ.push({ sp: dn.sp, at: this.t + 4, trophy: dn.trophy }); this.emit({ k: 'escape', id: dn.id, sp: dn.sp, trophy: dn.trophy }); }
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
    think(dn, dt) {
      const S = SPECIES[dn.sp], T = this.T, b = body(dn.sp, dn.size); let beh = S.beh; if (dn.aggro && beh !== 'flyer') beh = 'aggressive';
      if (dn.alarm > 0) dn.alarm -= dt; dn.timer -= dt; if (dn.atkT > 0) dn.atkT -= dt;
      if (dn.stagger > 0) { dn.stagger -= dt; dn.v = 0; dn.st = 'graze'; return; }
      const [np, nd] = this.nearestPlayer(dn.x, dn.z); let tp = dn.target != null ? this.players[dn.target] : null; if (tp && tp.down) { tp = null; dn.target = null; }
      const runV = S.spd[1] * (dn.enraged ? 1.3 : 1) * (dn.boss ? 1.05 : 1), walkV = S.spd[0];
      let want = dn.h, v = 0;
      if (beh === 'flyer') { const tgt = tp || (nd < (S.detect || 200) ? np : null);
        if (dn.st === 'dive' && tgt) { const dx = tgt.x - dn.x, dz = tgt.z - dn.z, dist = Math.hypot(dx, dz); want = Math.atan2(dz, dx); v = runV;
          const gy = T.h(dn.x, dn.z); const targetAlt = Math.max(0, tgt.y - gy - b.H * .2); dn.alt += (targetAlt - dn.alt) * Math.min(1, dt * 1.2 * (60 / Math.max(15, dist)));
          if (dist < S.atk.reach + 1 && Math.abs(dn.y + dn.alt - tgt.y) < 3) { if (dn.atkT <= 0) { this.hurtPlayer(tgt, S.atk.dmg, dn); dn.atkT = S.atk.int; } dn.st = 'fly'; dn.timer = 5 + this.rng() * 4; }
          if (dn.timer < -12) { dn.st = 'fly'; dn.timer = 4; } }
        else { dn.st = 'fly'; dn.oa += dt * runV * .6 / dn.orbit; const ox = Math.cos(dn.oa) * dn.orbit, oz = Math.sin(dn.oa) * dn.orbit; want = Math.atan2(oz - dn.z, ox - dn.x); v = S.spd[0] * 1.6;
          dn.alt += ((dn.hurt ? 22 : 32) - dn.alt) * Math.min(1, dt * .5); if (tgt && dn.timer <= 0 && (dn.alarm > 0 || this.mode !== 'solo' || this.rng() < .5)) { dn.st = 'dive'; dn.timer = 0; } else if (dn.timer <= 0) dn.timer = 3 + this.rng() * 4; }
        this.turnMove(dn, want, v, dt, 2.2, true); return; }
      const hostile = beh === 'aggressive' ? (tp || (nd < (S.detect || 120) || dn.alarm > 0 ? np : null)) : (beh === 'defensive' && dn.alarm > 0 ? (tp || (dn.hurt ? np : null)) : null);
      if (hostile) { const dx = hostile.x - dn.x, dz = hostile.z - dn.z, dist = Math.hypot(dx, dz); dn.target = hostile.id; want = Math.atan2(dz, dx);
        const reach = S.atk.reach * dn.size + 2.4; if (dist > reach) { dn.st = 'charge'; v = runV; } else { dn.st = 'attack'; v = 0; if (dn.atkT <= 0) { dn.atkT = S.atk.int; this.hurtPlayer(hostile, Math.round(S.atk.dmg * (dn.boss ? .8 : .85) * (dn.enraged ? 1.25 : 1)), dn); } }
        if (dn.boss && !dn.roared && dist < 170) { dn.roared = 1; this.emit({ k: 'roar', id: dn.id }); }
      } else if ((beh === 'skittish' || beh === 'passive' || beh === 'defensive') && dn.alarm > 0 && np) {
        const away = Math.atan2(dn.z - np.z, dn.x - np.x); if (dn.fleeA == null || dn.timer <= 0) { dn.fleeA = away + (this.rng() - .5) * 1.2; dn.timer = 2 + this.rng() * 2; } want = dn.fleeA;
        if (beh !== 'skittish' && Math.hypot(dn.x, dn.z) > 235) want = Math.atan2(dn.z, dn.x) + Math.PI / 2; // big animals circle the valley instead of leaving
        dn.st = beh === 'passive' ? 'walk' : 'flee'; v = beh === 'passive' ? walkV * 1.6 : runV;
        if (Math.hypot(dn.x, dn.z) > 290 && beh === 'skittish') { dn.st = 'gone'; return; }
      } else { dn.fleeA = null; if (!dn.alarm || dn.alarm <= 0) dn.hurt = 0;
        if (dn.timer <= 0) { dn.timer = 3 + this.rng() * 6; dn.mode = this.rng() < .45 ? 'graze' : 'walk'; dn.wander = dn.h + (this.rng() - .5) * 2.2; const r = Math.hypot(dn.x, dn.z); if (r > 240) dn.wander = Math.atan2(-dn.z, -dn.x) + (this.rng() - .5); if (r < 70) dn.wander = Math.atan2(dn.z, dn.x); }
        dn.st = dn.mode === 'walk' ? 'walk' : 'graze'; v = dn.st === 'walk' ? walkV : 0; want = dn.wander == null ? dn.h : dn.wander; }
      this.turnMove(dn, want, v, dt, dn.st === 'charge' ? 2.4 : 1.4, false);
    }
    turnMove(dn, want, v, dt, rate, fly) {
      let da = ((want - dn.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; dn.h += Math.max(-rate * dt, Math.min(rate * dt, da)); dn.v = v;
      if (!v) return; let nx = dn.x + Math.cos(dn.h) * v * dt, nz = dn.z + Math.sin(dn.h) * v * dt;
      if (!fly) { const ah = this.T.h(dn.x + Math.cos(dn.h) * 8, dn.z + Math.sin(dn.h) * 8); if (ah < WATER + .4 && dn.st !== 'flee') { dn.h += rate * dt * 2; dn.wander = Math.atan2(-dn.z, -dn.x); } if (this.T.h(nx, nz) < WATER - .6 && dn.st !== 'flee') { dn.blocked = (dn.blocked || 0) + dt; if (dn.blocked > .8) { dn.blocked = 0; dn.wander = this.rng() * 6.283; dn.fleeA = dn.wander; dn.h += 1.2; } return; } dn.blocked = 0; }
      // don't walk into the stands
      for (const st of this.T.stands) { const d = Math.hypot(nx - st.x, nz - st.z); if (d < 3.5 + body(dn.sp, dn.size).H * .4 && !fly) return; }
      const r = Math.hypot(nx, nz); if (r > 312) { if (dn.st === 'flee') { dn.st = 'gone'; return; } return; }
      dn.x = nx; dn.z = nz; dn.y = this.T.h(nx, nz);
    }
    // compact network snapshot
    snapshot() { return { t: +this.t.toFixed(2), tl: this.timeLimit, d: this.dinos.map(d => [d.id, SP_IDS.indexOf(d.sp), +d.x.toFixed(2), +(d.y + (d.alt || 0)).toFixed(2), +d.z.toFixed(2), +d.h.toFixed(3), ST[d.st] | 0, Math.max(0, Math.round(d.hp / d.maxhp * 100)), (d.trophy ? 1 : 0) | (d.boss ? 2 : 0) | (d.enraged ? 4 : 0), +d.size.toFixed(2), +d.v.toFixed(1)]),
      p: Object.values(this.players).map(p => [p.id, +p.yaw.toFixed(3), +p.pitch.toFixed(3), p.stand, Math.round(p.hp), p.score, p.down > 0 ? 1 : 0, p.kills.length]), g: this.goals.map(g => g.have) }; }
    drainEvents() { const e = this.events; this.events = []; return e; }
  }
  const api = { mulberry, strSeed, terrain, body, rayDino, rayTerrain, spreadDirs, partMult, Match, ST, SP_IDS, huntById, STANDS, T_HALF, WATER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PS_SIM = api;
})(typeof self !== 'undefined' ? self : this);
