// Collision / camera-clipping test. On all 5 region maps, drives a hunter into cliffs, hills, steep banks, river/lake edges,
// rocks and trees from 8 directions, walking / sprinting / crouching, with frame-time spikes (client prediction path) and with
// oversized or teleporting claims (server validation path). After EVERY step it checks the camera against the terrain exactly as
// the client draws it at Low, Medium and High quality, the water plane, rocks and tree trunks.
// usage: node tests/collision_test.js [targetsPerKind=12] [--legacy-lod]   (--legacy-lod = the old 8 m / 4 m near-terrain meshes)
const SIM = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const PER = +(process.argv[2] || 12), LEGACY = process.argv.includes('--legacy-lod');
// near-terrain mesh step the client uses around the camera, per quality (must match world.js QP.*.tStep[0])
// near-terrain mesh spacing per quality, read straight from the client's quality presets so the test checks what is really drawn
const QSRC = require('fs').readFileSync(__dirname + '/../src/client/world.js', 'utf8'); const qStep = q => +QSRC.match(new RegExp(q + ':\\s*\\{[^}]*tStep:\\s*\\[(\\d+)'))[1];
const NEAR_STEP = LEGACY ? { low: 8, med: 4, high: 2 } : { low: qStep('low'), med: qStep('med'), high: qStep('high') };
console.log('near terrain step (m):', JSON.stringify(NEAR_STEP));
const T_HALF = SIM.T_HALF, WATER = SIM.WATER;
// height of the drawn terrain mesh at (x,z) for a lattice step s: same lattice origin and triangle diagonal as world.js chunkGeo
function visH(T, x, z, s) { const fx = (x + T_HALF) / s, fz = (z + T_HALF) / s, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const H = (a, b) => T.h(-T_HALF + a * s, -T_HALF + b * s); const a = H(i, j), b = H(i + 1, j), c = H(i, j + 1), d = H(i + 1, j + 1);
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); }
const RING = [...Array(12)].map((_, k) => [Math.cos(k / 12 * 6.283), Math.sin(k / 12 * 6.283)]);
let probes = 0, steps = 0, checks = 0; const fails = []; const worst = {};
function camCheck(T, cam, ctx) { steps++;
  for (const q of ['low', 'med', 'high']) { const s = NEAR_STEP[q]; checks++;
    const c0 = cam.y - visH(T, cam.x, cam.z, s); let ring = Infinity; for (const [dx, dz] of RING) ring = Math.min(ring, cam.y - visH(T, cam.x + dx * .22, cam.z + dz * .22, s));
    const bad = c0 < .3 ? 'camera ' + c0.toFixed(2) + ' m above ' + q + ' terrain' : ring < .08 ? 'terrain within the near plane at ' + q + ' (' + ring.toFixed(2) + ')' : null;
    const w = worst[q] = worst[q] || { c0: 99, ring: 99 }; w.c0 = Math.min(w.c0, c0); w.ring = Math.min(w.ring, ring);
    if (bad) { fails.push(Object.assign({ why: bad }, ctx)); return false; } }
  if (cam.y < WATER + .2) { fails.push(Object.assign({ why: 'camera under the water surface ' + (cam.y - WATER).toFixed(2) }, ctx)); return false; }
  for (const o of T.near(cam.x, cam.z) || []) { if (o.t !== 0 && o.t !== 1) continue; const d = Math.hypot(cam.x - o.x, cam.z - o.z);
    const top = o.t === 1 ? o.y + (SIM.rockTop ? SIM.rockTop(o) : o.s * .9) : o.y + o.ht; if (d < o.r + .06 && cam.y < top) { fails.push(Object.assign({ why: (o.t ? 'inside a rock' : 'inside a tree trunk') + ' d=' + d.toFixed(2) + ' r=' + o.r.toFixed(2) }, ctx)); return false; } }
  return true; }
// client camera model (game.js): smoothed eye height + walk bob, then the shared camera floor
function clientCam(T, p, st, rdt) { st.eyeY = st.eyeY == null || p.y > st.eyeY ? p.y : st.eyeY + (p.y - st.eyeY) * Math.min(1, rdt * 12); const bob = -.05;
  const y = SIM.camFloor ? Math.max(st.eyeY + bob, SIM.camFloor(T, p.x, p.z, p.crouch)) : st.eyeY + bob; return { x: p.x, y, z: p.z }; }
// body checks: the move from prev to the new spot must not climb a too-steep wall, tunnel through a ridge / bank, or end inside an obstacle
let bodyChecks = 0, snaps = 0, jeepTop = 0, chaseChecks = 0;
function bodyCheck(T, px, pz, p, ctx) { const tr = SIM.trace || []; SIM.trace = []; let qx = px, qz = pz; for (const e of tr) { if (e[0] === 'snap') { snaps++; qx = e[1]; qz = e[2]; continue; } const [x, z] = e; if (!seg(T, qx, qz, { x, z }, ctx)) return false; qx = x; qz = z; } return seg(T, qx, qz, p, ctx); }
function seg(T, px, pz, p, ctx) { bodyChecks++; const d = Math.hypot(p.x - px, p.z - pz), h0 = T.h(px, pz), h1 = T.h(p.x, p.z);
  if (d > 1e-3 && h1 - h0 > .35 && (h1 - h0) / d > 1.6) { fails.push(Object.assign({ why: 'climbed a wall ' + ((h1 - h0) / d).toFixed(2) }, ctx)); return false; }
  const n = Math.ceil(d / .25); let hm = -1e9; for (let i = 1; i < n; i++) hm = Math.max(hm, T.h(px + (p.x - px) * i / n, pz + (p.z - pz) * i / n));
  if (hm - Math.max(h0, h1) > .8) { fails.push(Object.assign({ why: 'tunnelled through terrain ' + (hm - Math.max(h0, h1)).toFixed(2) + ' m' }, ctx)); return false; }
  for (const o of T.near(p.x, p.z) || []) { if (o.t !== 0 && o.t !== 1) continue; if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + .3) { fails.push(Object.assign({ why: 'body inside obstacle' }, ctx)); return false; } }
  if (T.h(p.x, p.z) < WATER - 1.15) { fails.push(Object.assign({ why: 'body in deep water' }, ctx)); return false; }
  return true; }
const rng = SIM.mulberry(12345); SIM.trace = [];
function pickTargets(T) { const K = { cliff: [], hill: [], bank: [], shore: [], rock: [], tree: [] };
  for (let n = 0; n < 60000; n++) { const x = (rng() - .5) * 860, z = (rng() - .5) * 860; if (Math.hypot(x, z) > SIM.PLAY_R - 15) continue; const h = T.h(x, z), sl = T.slope(x, z);
    if (sl > 1.4) K.cliff.push([x, z]); else if (sl > .55 && sl < 1.05 && h > WATER + 2) K.hill.push([x, z]); if (h > WATER - 1 && h < WATER + 2.5 && sl > .6) K.bank.push([x, z]); else if (Math.abs(h - WATER) < .4) K.shore.push([x, z]); }
  for (const o of T.obs) { if (Math.hypot(o.x, o.z) > SIM.PLAY_R - 15) continue; if (o.t === 1) K.rock.push([o.x, o.z, o]); else if (o.t === 0) K.tree.push([o.x, o.z, o]); }
  K.rock.sort((a, b) => b[2].s - a[2].s); K.rock = K.rock.slice(0, PER * 3);
  for (const k in K) { const L = K[k]; for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } K[k] = L.slice(0, PER); } return K; }
const MODES = [{ n: 'walk' }, { n: 'sprint', sprint: true }, { n: 'crouch', crouch: true }];
// frame times: normal 60/30 fps plus spikes. The client clamps a frame to 50 ms; the sim itself must also survive raw spikes.
const DTS = [1 / 60, 1 / 60, 1 / 30, .05, 1 / 60, .25, 1 / 60, .5, 1 / 30, 2.0];
const t0 = Date.now();
D.REGIONS.forEach((R, ri) => { const hunt = D.HUNTS.find(h => h.region === R.id); const m = new SIM.Match({ hunt: hunt.id, mode: 'solo', seed: 4242 + ri, players: [{ id: 1, name: 'probe' }] }); m.dinos = []; const T = m.T, p = m.players[1];
  const K = pickTargets(T); const counts = {};
  for (const kind in K) for (const [tx, tz] of K[kind]) for (let a = 0; a < 8; a++) { const ang = a / 8 * 6.283, sx = tx + Math.cos(ang) * 14, sz = tz + Math.sin(ang) * 14;
    for (const md of MODES) { // ---- client prediction path (movePlayer), with frame spikes
      p.x = sx; p.z = sz; p.stand = -1; p.down = false; p.sta = 100; p.lastMv = null; p.safe = null; const sp = SIM.pushOut(T, sx, sz, .4); p.x = sp[0]; p.z = sp[1]; if (T.h(p.x, p.z) < WATER - 1.1 || Math.hypot(p.x, p.z) > SIM.PLAY_R) continue;
      if (SIM.settle) SIM.settle(T, p); m.placeEye(p); SIM.trace = []; probes++; counts[kind] = (counts[kind] || 0) + 1; const st = {}; let t = 0, k = 0, ok = true;
      const ctx = { region: R.id, kind, target: [+tx.toFixed(1), +tz.toFixed(1)], from: a, mode: md.n, path: 'client' };
      while (t < 7 && ok) { const raw = DTS[k++ % DTS.length], dt = Math.min(raw, .05); // client clamps; every 4th lap feed the raw spike straight into the sim
        const use = (k % 40 < 10) ? raw : dt; const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz) || 1; const wob = Math.sin(t * 1.7) * .35;
        const ox = p.x, oz = p.z; m.movePlayer(1, dx / l * Math.cos(wob) - dz / l * Math.sin(wob), dz / l * Math.cos(wob) + dx / l * Math.sin(wob), use, { sprint: md.sprint, crouch: md.crouch }); t += use;
        ok = bodyCheck(T, ox, oz, p, Object.assign({ t, dt: use }, ctx)) && camCheck(T, clientCam(T, p, st, dt), Object.assign({ t: +t.toFixed(2), pos: [+p.x.toFixed(2), +p.z.toFixed(2)], dt: use }, ctx)); }
      // ---- server validation path (claimPos): honest 15 Hz claims, oversized late claims, and straight-line teleports through the target
      p.x = sp[0]; p.z = sp[1]; p.safe = null; if (SIM.settle) SIM.settle(T, p); m.placeEye(p); p.lastMv = 0; SIM.trace = []; let now = 0; probes++; counts[kind + '/server'] = (counts[kind + '/server'] || 0) + 1; ok = true; const st2 = {};
      const ctx2 = Object.assign({}, ctx, { path: 'server' }); let cx = p.x, cz = p.z;
      for (let i = 0; i < 90 && ok; i++) { const gap = i % 17 === 16 ? .5 : 1 / 15; now += gap; const dx = tx - cx, dz = tz - cz, l = Math.hypot(dx, dz) || 1; const stepL = i % 23 === 22 ? 12 : (md.sprint ? 6.2 : md.crouch ? 1.7 : 3.3) * gap * 1.1;
        cx += dx / l * Math.min(l + 3, stepL); cz += dz / l * Math.min(l + 3, stepL); const ox = p.x, oz = p.z; const fix = m.claimPos(1, cx, cz, { sprint: md.sprint, crouch: md.crouch }, now); if (fix) { cx = p.x; cz = p.z; }
        ok = bodyCheck(T, ox, oz, p, Object.assign({ i }, ctx2)) && camCheck(T, clientCam(T, p, st2, 1 / 15), Object.assign({ i, pos: [+p.x.toFixed(2), +p.z.toFixed(2)] }, ctx2)); } } }
  // ---- jeeps: drive one flat out into every target from 8 directions, forwards and in reverse, with frame spikes
  if (SIM.driveJeep) { const J = SIM.JEEP; m.jeeps = m.jeeps || [];
    for (const kind in K) for (const [tx, tz] of K[kind]) for (let a = 0; a < 8; a++) for (const [rev, fast] of [[false, 0], [true, 0], [false, 1]]) { const ang = a / 8 * 6.283, sx = tx + Math.cos(ang) * (fast ? 40 : 24), sz = tz + Math.sin(ang) * (fast ? 40 : 24);
      const face = Math.atan2(tz - sz, tx - sx) + (rev ? Math.PI : 0); if (SIM.jeepFree(T, sx, sz, face, sx, sz) !== true) continue;
      const j = { id: 99, x: sx, z: sz, h: face, v: fast ? J.maxV : 0, y: 0, pitch: 0, roll: 0, hp: 1e9, inp: {} }; SIM.jeepPose(T, j); probes++; const ck = 'jeep ' + kind + (fast ? ' @100' : ''); counts[ck] = (counts[ck] || 0) + 1; const st = {};
      const ctx = { region: R.id, kind: 'jeep ' + kind, target: [+tx.toFixed(1), +tz.toFixed(1)], from: a, rev, fast, path: 'jeep' }; let ok = true;
      for (let k = 0, t = 0; t < 9 && ok; k++) { const dt = k % 37 === 36 ? .5 : k % 11 === 10 ? .1 : (k % 3 ? 1 / 60 : 1 / 30); const ox = j.x, oz = j.z;
        SIM.driveJeep(T, j, { th: rev ? -1 : 1, st: Math.sin(t * .9) * .5 }, dt, null); t += dt; bodyChecks++;
        if (SIM.jeepFree(T, j.x, j.z, j.h, j.x, j.z) !== true) { fails.push(Object.assign({ why: 'jeep inside a rock / tree / cliff / deep water', t }, ctx)); ok = false; break; }
        const d = Math.hypot(j.x - ox, j.z - oz), n = Math.ceil(d / .2); for (let i = 1; i < n && ok; i++) { const qx = ox + (j.x - ox) * i / n, qz = oz + (j.z - oz) * i / n;
          for (const o of T.near(qx, qz) || []) if (Math.hypot(qx - o.x, qz - o.z) < o.r) { fails.push(Object.assign({ why: 'jeep drove through an obstacle', t }, ctx)); ok = false; break; } }
        if (!ok) break; const [cx, cz] = SIM.seatPos(j, 0); const y = Math.max(j.y + J.seatY, SIM.camFloor(T, cx, cz)); ok = camCheck(T, { x: cx, y, z: cz }, Object.assign({ t }, ctx));
        jeepTop = Math.max(jeepTop, Math.abs(j.v));
        // third-person chase cam from 4 orbit angles / 2 pitches: never inside the ground (any quality) or a rock / trunk
        if (SIM.chaseCam) for (const [dy, pp] of [[0, 0], [Math.PI, .2], [1.6, -.4], [-1.6, .5]]) { if (!ok) break; const c = SIM.chaseCam(T, j, j.h + dy, pp); chaseChecks++;
          ok = camCheck(T, c, Object.assign({ t, cam: 'chase' }, ctx));
          for (const o of T.near(c.x, c.z) || []) if (ok && o.t !== 2 && o.t !== 4 && Math.hypot(c.x - o.x, c.z - o.z) < o.r && c.y < o.y + Math.max(o.ht || 0, o.s ? SIM.rockTop(o) : 0)) { fails.push(Object.assign({ why: 'chase cam inside an obstacle', t }, ctx)); ok = false; } } } } }
  console.log(R.id.padEnd(6), JSON.stringify(counts)); });
console.log(`jeep top speed seen ${(jeepTop * 3.6).toFixed(1)} km/h, chase-cam checks ${chaseChecks}`);
console.log(`probes ${probes}, steps ${steps}, camera checks ${checks} (x3 quality levels), body checks ${bodyChecks}, safety snaps ${snaps}, failures ${fails.length}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
console.log('closest camera clearance per quality (centre / near-plane ring):', JSON.stringify(Object.fromEntries(Object.entries(worst).map(([q, w]) => [q, [+w.c0.toFixed(3), +w.ring.toFixed(3)]]))));
const byWhy = {}; for (const f of fails) { const k = f.region + ' ' + f.kind + ' ' + f.path + ': ' + f.why.replace(/[-\d.]+/g, '#'); byWhy[k] = (byWhy[k] || 0) + 1; }
if (fails.length) { console.log('failure classes:', JSON.stringify(byWhy, null, 1)); console.log('first failures:', JSON.stringify(fails.slice(0, 5))); }
process.exitCode = fails.length ? 1 : 0;
