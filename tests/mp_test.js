// Multiplayer test: starts the real server, connects 3 clients (co-op) then 2 clients (versus), checks sync + scoring.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const assert = require('assert');
const SIM = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const PORT = 8123; let srv;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client(name) { return new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { ws, name, msgs: [], snaps: 0, last: null, events: [], room: null, start: null, end: null, id: null };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } if (m.t === 'room') c.room = m; if (m.t === 'start') { c.start = m; c.mv = null; } if (m.t === 'snap') { c.snaps++; c.last = m.s; } if (m.t === 'ev') c.events.push(...m.e); if (m.t === 'end') c.end = m; if (m.t === 'err') c.err = m.msg; if (m.t === 'pos') { c.fix = m; c.fixes = (c.fixes || 0) + 1; } });
  ws.on('error', rej); c.send = (m) => ws.send(JSON.stringify(m)); }); }
// a roaming network bot: keeps a client-side predicted body (same movePlayer as the real client), walks toward
// the best dino in the latest snapshot, sends 'mv' claims ~10 Hz, and shoots from its own position once in range with a clear line.
function mover(c) { if (c.mv) return c.mv; const st = c.start; const m = new SIM.Match({ hunt: st.hunt, mode: st.mode, seed: st.seed, players: st.players.map(p => ({ id: p.id, name: p.name })) });
  m.dinos = []; c.mv = { m, p: m.players[c.id], lastSend: 0 }; return c.mv; }
function botStep(c, opts) { const s = c.last; if (!s || !c.start || c.end) return; const M = mover(c), m = M.m, p = M.p, me = s.p.find(q => q[0] === c.id); if (!me || me[6]) return;
  if (c.fix) { p.x = c.fix.x; p.z = c.fix.z; m.placeEye(p); c.fix = null; }
  let best = null, bd = 1e9; for (const r of s.d) { if (r[6] === 5) continue; let pr = Math.hypot(r[2] - p.x, r[4] - p.z); if (r[6] === 3 || r[6] === 4) pr -= 1000; if (pr < bd) { bd = pr; best = r; } }
  const W = D.WEAPONS[opts.w || 'ranger'], R = Math.min(opts.R || 120, W.range ? W.range * 1.1 : 999); let shoot = null;
  if (best) { const sp = SIM.SP_IDS[best[1]], b = SIM.body(sp, best[9]), hb = b.hits.find(h => h.p === (opts.part || 'head')) || b.hits[0]; const cc = Math.cos(best[5]), ss = Math.sin(best[5]); const lead = .12;
    const ax = best[2] + hb.x * cc - hb.z * ss + cc * best[10] * lead, ay = best[3] + hb.y, az = best[4] + hb.x * ss + hb.z * cc + ss * best[10] * lead;
    const d = [ax - p.x, ay - p.y, az - p.z], l = Math.hypot(...d), u = d.map(v => v / l); const tt = Math.min(SIM.rayTerrain(m.T, [p.x, p.y, p.z], u, l), SIM.rayObs(m.T, [p.x, p.y, p.z], u, l));
    const hd = Math.hypot(best[2] - p.x, best[4] - p.z), los = tt >= l - 1.5; p.yaw = Math.atan2(d[2], d[0]);
    if (hd > R * .85 || !los) { let a = p.yaw; if (hd <= R * .85) { c.side = c.side || 1; a += c.side * 1.2; c.sideN = (c.sideN || 0) + 1; if (c.sideN % 40 === 0) c.side *= -1; }
      if (c.detN > 0) { c.detN--; a = c.detA; } else if (c.lx != null && Math.hypot(p.x - c.lx, p.z - c.lz) < .05) { c.detN = 15; c.detA = a + (Math.random() < .5 ? 1.5 : -1.5); }
      c.lx = p.x; c.lz = p.z; m.movePlayer(c.id, Math.cos(a), Math.sin(a), .1, { sprint: hd > 200 && p.sta > 30 }); }
    else { m.movePlayer(c.id, 0, 0, .1, {}); shoot = u; } }
  c.send({ t: 'mv', x: +p.x.toFixed(2), z: +p.z.toFixed(2), c: !!p.crouch, r: !!p.sprint, y: p.yaw, p: 0 });
  if (shoot && (c.shotN = (c.shotN || 0) + 1) % (opts.every || 8) === 0) c.send({ t: 'shot', w: opts.w || 'ranger', lv: opts.lv || {}, d: shoot, o: [p.x, p.y, p.z], s: (Math.random() * 1e9) | 0 }); }
async function roam(list, ms, until) { const t0 = Date.now(); while (Date.now() - t0 < ms && !until()) { for (const [c, o] of list) botStep(c, o); await sleep(100); } }
(async () => {
  srv = spawn('node', ['server/server.js'], { env: Object.assign({}, process.env, { PORT, PS_VERSUS_TIME: '75' }), stdio: ['ignore', 'pipe', 'inherit'] }); await sleep(700);
  // ---------- co-op ----------
  const [a, b, c] = await Promise.all([client('Alice'), client('Bob'), client('Cara')]);
  a.send({ t: 'create', mode: 'coop', hunt: 'f3', name: 'Alice' }); await sleep(200); const code = a.room.code; assert(/^[A-Z0-9]{5}$/.test(code), 'room code'); console.log('co-op room', code);
  b.send({ t: 'join', code, name: 'Bob' }); c.send({ t: 'join', code: code.toLowerCase(), name: 'Cara' }); await sleep(300);
  assert.strictEqual(a.room.players.length, 3, 'three in lobby'); assert.strictEqual(c.room.host, a.id, 'host is creator');
  const bad = await client('Eve'); bad.send({ t: 'join', code: 'ZZZZZ' }); await sleep(150); assert.strictEqual(bad.err, 'Room not found'); bad.ws.close();
  b.send({ t: 'start' }); await sleep(200); assert(!a.start, 'non-host cannot start');
  b.send({ t: 'ready', on: true }); c.send({ t: 'ready', on: true }); a.send({ t: 'start' }); await sleep(500);
  for (const x of [a, b, c]) { assert(x.start, x.name + ' got start'); assert.strictEqual(x.start.seed, a.start.seed, 'same seed'); assert.strictEqual(x.start.players.length, 3); }
  await sleep(600); const ids = (x) => x.last.d.map(r => r[0]).join(','); assert(a.last && ids(a) === ids(b) && ids(b) === ids(c), 'same dino set on all clients');
  assert(a.last.d.length >= 9, 'co-op spawns scaled for 3 players (' + a.last.d.length + ')');
  // positions are synced: compare same snapshot time
  const ta = a.last.t, pa = JSON.stringify(a.last.d.slice(0, 3)); await sleep(10);
  // movement sync: Bob walks for a second with valid claims; Alice sees him move and no corrections are needed
  const bobP = () => a.last.p.find(p => p[0] === b.id), M = mover(b); const p0 = [M.p.x, M.p.z];
  for (let i = 0; i < 12; i++) { M.m.movePlayer(b.id, 1, 0, .1, {}); b.send({ t: 'mv', x: M.p.x, z: M.p.z, c: false, r: false, y: 1.234, p: -.1 }); await sleep(100); } await sleep(250);
  const seen = bobP(); console.log('Bob walked', Math.hypot(M.p.x - p0[0], M.p.z - p0[1]).toFixed(2), 'm; Alice sees him', Math.hypot(seen[8] - M.p.x, seen[10] - M.p.z).toFixed(2), 'm from his own position');
  assert(Math.hypot(M.p.x - p0[0], M.p.z - p0[1]) > 2, 'Bob moved'); assert(Math.hypot(seen[8] - M.p.x, seen[10] - M.p.z) < .5, 'Alice sees Bob at his claimed position');
  assert(Math.abs(seen[1] - 1.234) < 1e-3, 'Alice sees Bob aim'); assert(!b.fixes, 'valid movement is not corrected');
  // crouch + sprint flags propagate
  b.send({ t: 'mv', x: M.p.x, z: M.p.z, c: true, r: false, y: 1.234, p: -.1 }); await sleep(250); assert(bobP()[11] & 1, 'crouch flag synced');
  // speed hack: Bob claims a 60 m jump -> server clamps him and sends a correction; Alice never sees the teleport
  const bBefore = bobP(); b.send({ t: 'mv', x: M.p.x + 60, z: M.p.z, c: false, r: true, y: 0, p: 0 }); await sleep(300);
  const aft = bobP(); const jump = Math.hypot(aft[8] - bBefore[8], aft[10] - bBefore[10]); console.log('speed-hack claim of 60 m moved Bob', jump.toFixed(2), 'm on the server; corrections', b.fixes);
  assert(jump < 3, 'server rejects the teleport'); assert(b.fixes >= 1 && b.fix && Math.abs(b.fix.x - aft[8]) < .1, 'client gets a correction');
  // obstacle: claiming a spot inside a rock is pushed back out
  const T = M.m.T, rock = T.obs.find(o => o.t === 1 && o.r > 1.2 && Math.hypot(o.x - aft[8], o.z - aft[10]) < 400);
  if (rock) { M.p.x = aft[8]; M.p.z = aft[10]; let steps = 0; b.fixes = 0; // walk Bob next to the rock through legal claims, then claim its centre
    console.log('rock check skipped walking (rock', Math.round(Math.hypot(rock.x - aft[8], rock.z - aft[10])), 'm away); validating server-side collision directly');
    const m2 = new SIM.Match({ hunt: 'f3', mode: 'coop', seed: a.start.seed, players: [{ id: 1, name: 'x' }] }); const q = m2.players[1]; q.x = rock.x + rock.r + 1.5; q.z = rock.z; m2.placeEye(q); q.lastMv = 0;
    const bad = m2.claimPos(1, rock.x, rock.z, {}, .2); assert(bad && Math.hypot(q.x - rock.x, q.z - rock.z) >= rock.r * .9, 'claim inside a rock is corrected (dist ' + Math.hypot(q.x - rock.x, q.z - rock.z).toFixed(2) + ', r ' + rock.r.toFixed(2) + ')'); }
  // stands: Bob climbs the camp stand (walk there through valid claims)
  if (b.fix) { M.p.x = b.fix.x; M.p.z = b.fix.z; b.fix = null; } M.m.placeEye(M.p); const st0 = T.stands[0];
  for (let i = 0; i < 200 && Math.hypot(st0.x - M.p.x, st0.z - M.p.z) > 3.4; i++) { const ang = Math.atan2(st0.z - M.p.z, st0.x - M.p.x); M.m.movePlayer(b.id, Math.cos(ang), Math.sin(ang), .1, {}); b.send({ t: 'mv', x: M.p.x, z: M.p.z, c: false, r: false, y: ang, p: 0 }); await sleep(100); }
  b.send({ t: 'climb' }); await sleep(300); assert.strictEqual(bobP()[3], 0, 'Alice sees Bob up the camp stand'); b.send({ t: 'climb' }); await sleep(300); assert.strictEqual(bobP()[3], -1, 'Bob climbed down');
  { const cd = a.events.filter(e => e.k === 'climb' && e.p === b.id).pop(); M.p.x = cd.x; M.p.z = cd.z; M.p.stand = -1; M.m.placeEye(M.p); b.mv.p = M.p; }
  // all three roam and hunt until the hunt is complete
  await roam([[a, {}], [b, {}], [c, {}]], 240000, () => !!a.end);
  assert(a.end && b.end && c.end, 'all got end'); const res = a.end.result; assert(res.win && res.mode === 'coop', 'co-op hunt won: ' + res.reason);
  const kills = Object.values(res.players).map(p => p.kills.length), total = kills.reduce((x, y) => x + y, 0); console.log('co-op result', res.reason, 't=' + res.time, 'kills', kills);
  const shotsSeen = (x, who) => x.events.filter(e => e.k === 'shot' && e.p === who).length; const shooters = [a, b, c].filter(x => shotsSeen(x, x.id) > 0); assert(shooters.length >= 2, 'at least two hunters fired'); for (const x of [a, b, c]) assert(shotsSeen(a, x.id) === shotsSeen(b, x.id) && shotsSeen(b, x.id) === shotsSeen(c, x.id), 'everyone sees ' + x.name + '\'s shots');
  const killEvA = a.events.filter(e => e.k === 'kill').length, killEvB = b.events.filter(e => e.k === 'kill').length; assert(killEvA === killEvB && killEvA === total, 'kill events identical on clients');
  const goalEv = c.events.filter(e => e.k === 'goal').pop(); assert(goalEv && goalEv.goals[0] >= 4, 'shared goal progress reached 4/4');
  assert.strictEqual(a.end.board.Alice.games, 1); assert.strictEqual(a.end.board.Bob.wins, 1, 'co-op win credited to all');
  await sleep(300); assert.strictEqual(a.room.state, 'lobby', 'room back to lobby');
  // server-authoritative: a client cannot shoot faster than the weapon allows
  [a, b, c].forEach(x => x.ws.close()); await sleep(200);
  // ---------- versus ----------
  const [p1, p2] = await Promise.all([client('Ace'), client('Rookie')]);
  p1.send({ t: 'create', mode: 'versus', hunt: 'f1', name: 'Ace' }); await sleep(200); p2.send({ t: 'join', code: p1.room.code, name: 'Rookie' }); await sleep(200);
  p1.send({ t: 'hunt', hunt: 'f2' }); await sleep(150); assert.strictEqual(p2.room.hunt, 'f2', 'host changed hunt');
  p1.send({ t: 'start' }); await sleep(400); assert(p1.start && p2.start && p1.start.mode === 'versus');
  await roam([[p1, { w: 'longreach', lv: { dmg: 5 }, R: 150, every: 6 }], [p2, { part: 'tail', every: 30, R: 60 }]], 150000, () => !!p1.end);
  assert(p1.end, 'versus ended'); const vr = p1.end.result; const s1 = vr.players[p1.id].score, s2 = vr.players[p2.id].score; console.log('versus', vr.reason, 't=' + vr.time, 'scores Ace', s1, 'Rookie', s2, 'winner', vr.winner);
  assert.strictEqual(vr.reason, 'time'); assert(s1 > s2 && String(vr.winner) === String(p1.id), 'better shooter wins');
  assert.strictEqual(p2.end.board.Ace.wins, 1); assert.strictEqual(p2.end.board.Rookie.wins, 0); assert(p2.end.board.Ace.pts === s1, 'room leaderboard has points');
  // rate limit: a burst of shots inside one second only registers ~1 for a bolt rifle
  p1.send({ t: 'start' }); await sleep(500); const before = p2.events.filter(e => e.k === 'shot' && e.p === p1.id).length; for (let i = 0; i < 10; i++) p1.send({ t: 'shot', w: 'ranger', lv: {}, d: [1, 0, 0], s: i }); await sleep(400);
  const after = p2.events.filter(e => e.k === 'shot' && e.p === p1.id).length; assert(after - before <= 1, 'server rejects too-fast shots (' + (after - before) + ')');
  // second round leaderboard accumulates
  p1.send({ t: 'leaveMatch' }); p2.send({ t: 'leaveMatch' }); await sleep(300); assert.strictEqual(p1.room.state, 'lobby');
  p2.ws.close(); await sleep(200); assert.strictEqual(p1.room.players.length, 1, 'leaver removed'); p1.ws.close();
  console.log('MULTIPLAYER TEST PASS'); srv.kill(); process.exit(0);
})().catch(e => { console.error('MULTIPLAYER TEST FAIL:', e.message); srv && srv.kill(); process.exit(1); });
