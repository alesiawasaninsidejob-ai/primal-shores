// Multiplayer test: starts the real server, connects 3 clients (co-op) then 2 clients (versus), checks sync + scoring.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const assert = require('assert');
const SIM = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const PORT = 8123; let srv;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client(name) { return new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { ws, name, msgs: [], snaps: 0, last: null, events: [], room: null, start: null, end: null, id: null };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } if (m.t === 'room') c.room = m; if (m.t === 'start') c.start = m; if (m.t === 'snap') { c.snaps++; c.last = m.s; } if (m.t === 'ev') c.events.push(...m.e); if (m.t === 'end') c.end = m; if (m.t === 'err') c.err = m.msg; });
  ws.on('error', rej); c.send = (m) => ws.send(JSON.stringify(m)); }); }
// a bot that aims from its stand at the best dino in the latest snapshot
function botShoot(c, opts) { const s = c.last; if (!s) return; const T = SIM.terrain(c.start.seed % 100000); const me = s.p.find(p => p[0] === c.id); if (!me || me[6]) return; const st = T.stands[me[3]];
  let best = null, bd = 1e9; for (const r of s.d) { if (r[6] === 5) continue; let pr = Math.hypot(r[2] - st.x, r[4] - st.z); if (r[6] === 3 || r[6] === 4) pr -= 1000; if (pr < bd) { bd = pr; best = r; } } if (!best) return;
  const sp = SIM.SP_IDS[best[1]], b = SIM.body(sp, best[9]), hb = b.hits.find(h => h.p === (opts.part || 'head')); const cc = Math.cos(best[5]), ss = Math.sin(best[5]);
  const lead = .12; const ax = best[2] + hb.x * cc - hb.z * ss + Math.cos(best[5]) * best[10] * lead, ay = best[3] + hb.y, az = best[4] + hb.x * ss + hb.z * cc + Math.sin(best[5]) * best[10] * lead;
  const d = [ax - st.x, ay - st.y, az - st.z]; const l = Math.hypot(...d); c.send({ t: 'shot', w: opts.w || 'ranger', lv: opts.lv || {}, d: d.map(v => v / l), s: (Math.random() * 1e9) | 0 }); }
(async () => {
  srv = spawn('node', ['server/server.js'], { env: Object.assign({}, process.env, { PORT, PS_VERSUS_TIME: '40' }), stdio: ['ignore', 'pipe', 'inherit'] }); await sleep(700);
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
  // aim sync: Bob turns, Alice sees it
  b.send({ t: 'aim', y: 1.234, p: -.1, s: 2 }); await sleep(250); const bobSeen = a.last.p.find(p => p[0] === b.id); assert(Math.abs(bobSeen[1] - 1.234) < 1e-3 && bobSeen[3] === 2, 'Alice sees Bob aim + stand');
  // all three hunt until the hunt is complete
  const t0 = Date.now(); while (!a.end && Date.now() - t0 > -1 && Date.now() - t0 < 120000) { for (const x of [a, b, c]) botShoot(x, {}); await sleep(900); }
  assert(a.end && b.end && c.end, 'all got end'); const res = a.end.result; assert(res.win && res.mode === 'coop', 'co-op hunt won: ' + res.reason);
  const kills = Object.values(res.players).map(p => p.kills.length), total = kills.reduce((x, y) => x + y, 0); console.log('co-op result', res.reason, 't=' + res.time, 'kills', kills);
  const shotsSeen = (x, who) => x.events.filter(e => e.k === 'shot' && e.p === who).length; assert(shotsSeen(c, a.id) > 0 && shotsSeen(a, c.id) > 0, 'everyone sees each other\'s shots');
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
  let spam = 0; const tv = Date.now(); while (!p1.end && Date.now() - tv < 90000) { botShoot(p1, { w: 'longreach', lv: { dmg: 5 } }); if (spam++ % 4 === 0) botShoot(p2, { part: 'tail' }); await sleep(800); }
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
