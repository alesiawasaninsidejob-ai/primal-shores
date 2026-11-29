// Multiplayer jeeps + herds on the real server: enter validation, driver-only input, shared sync, gunner shooting, snapshot size.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const assert = require('assert'); const SIM = require('../src/shared/sim.js');
const PORT = 8124; let srv; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client(name) { return new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { ws, name, last: null, events: [], bytes: [], start: null, room: null };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } if (m.t === 'room') c.room = m; if (m.t === 'start') c.start = m; if (m.t === 'snap') { c.last = m.s; c.bytes.push(raw.length); } if (m.t === 'ev') c.events.push(...(m.e || [])); });
  ws.on('error', rej); c.send = (m) => ws.send(JSON.stringify(m)); }); }
(async () => { srv = spawn('node', ['server/server.js'], { env: Object.assign({}, process.env, { PORT }), stdio: ['ignore', 'pipe', 'inherit'] }); await sleep(700);
  try {
    const a = await client('Driver'), b = await client('Gunner'); a.send({ t: 'create', mode: 'coop', hunt: 'f1', name: 'Driver' }); await sleep(200); b.send({ t: 'join', code: a.room.code, name: 'Gunner' }); await sleep(200);
    b.send({ t: 'ready', on: true }); a.send({ t: 'start' }); await sleep(800); assert(a.start && b.start, 'match started');
    const m = new SIM.Match({ hunt: a.start.hunt, mode: a.start.mode, seed: a.start.seed, herdScale: 0, players: a.start.players.map(p => ({ id: p.id, name: p.name })) });
    const s0 = a.last; assert(s0.j && s0.j.length >= 4, 'snapshot carries jeeps: ' + (s0.j || []).length); const herdRows = s0.d.filter(r => r[8] & 8).length; console.log('jeeps', s0.j.length, 'herd rows in a thinned snapshot', herdRows, 'of', s0.d.length);
    const J = s0.j.slice().sort((p, q) => Math.hypot(p[1] - m.T.camp.x, p[3] - m.T.camp.z) - Math.hypot(q[1] - m.T.camp.x, q[3] - m.T.camp.z))[0];
    // too far away: the server refuses
    a.send({ t: 'jeep', a: 'enter' }); await sleep(300); assert(!a.last.j.some(r => r[8] === a.id), 'cannot enter a jeep from far away');
    // walk both up to it with valid claims (same movement code as the client)
    for (const c of [a, b]) { const p = m.players[c.id]; for (let i = 0; i < 400 && Math.hypot(J[1] - p.x, J[3] - p.z) > 3.2; i++) { const g = Math.atan2(J[3] - p.z, J[1] - p.x); m.movePlayer(c.id, Math.cos(g), Math.sin(g), .1, {}); c.send({ t: 'mv', x: +p.x.toFixed(2), z: +p.z.toFixed(2), c: 0, r: 0, y: 0, p: 0 }); await sleep(30); } }
    await sleep(300); a.send({ t: 'jeep', a: 'enter' }); await sleep(250); b.send({ t: 'jeep', a: 'enter' }); await sleep(400);
    let r = a.last.j.find(q => q[0] === J[0]); assert(r && r[8] === a.id && r[9] === b.id, 'driver + gunner seated: ' + JSON.stringify(r)); const rb = b.last.j.find(q => q[0] === J[0]); assert(rb[8] === a.id && rb[9] === b.id, 'gunner sees the same seats');
    // gunner tries to drive: ignored; driver drives: both see it move
    const x0 = r[1], z0 = r[3]; for (let i = 0; i < 10; i++) { b.send({ t: 'drv', th: 1, st: 1 }); await sleep(60); } r = a.last.j.find(q => q[0] === J[0]); assert(Math.hypot(r[1] - x0, r[3] - z0) < .3, 'gunner input ignored');
    for (let i = 0; i < 40; i++) { a.send({ t: 'drv', th: 1, st: .2 }); a.send({ t: 'mv', x: 9999, z: 9999, c: 0, r: 0, y: 0, p: 0 }); await sleep(70); }
    r = a.last.j.find(q => q[0] === J[0]); const rb2 = b.last.j.find(q => q[0] === J[0]); const moved = Math.hypot(r[1] - x0, r[3] - z0); assert(moved > 3, 'jeep moved ' + moved.toFixed(1) + ' m'); assert(Math.hypot(r[1] - rb2[1], r[3] - rb2[3]) < 3, 'both clients agree on the jeep');
    assert(m.T.h(r[1], r[3]) > SIM.WATER - SIM.JEEP.deep && SIM.jeepFree(m.T, r[1], r[3], r[4], r[1], r[3]) === true, 'server jeep stays on valid ground');
    const pa = a.last.p.find(p => p[0] === a.id); const [sx, sz] = SIM.seatPos({ x: r[1], z: r[3], h: r[4] }, 0); assert(Math.hypot(pa[8] - sx, pa[10] - sz) < 1.5 && (pa[11] & 8), 'driver rides in the seat (teleport claims ignored)');
    // insane input values are clamped
    for (let i = 0; i < 20; i++) { a.send({ t: 'drv', th: 1e9, st: -1e9 }); await sleep(50); } r = a.last.j.find(q => q[0] === J[0]); assert(Math.abs(r[7]) <= SIM.JEEP.maxV + .01, 'speed clamped: ' + r[7]);
    // gunner fires from the moving jeep; driver can't
    const evN = (c, k, p) => c.events.filter(e => e.k === k && e.p === p).length; const pb = b.last.p.find(p => p[0] === b.id);
    for (const c of [a, b]) { const me = c.last.p.find(p => p[0] === c.id); c.send({ t: 'shot', w: 'ranger', lv: {}, d: [1, 0, 0], o: [me[8], me[9], me[10]], s: 7 }); } await sleep(400);
    assert(evN(a, 'shot', b.id) >= 1, 'gunner shot went out'); assert(evN(a, 'shot', a.id) === 0, 'driver cannot shoot');
    a.send({ t: 'drv', th: 0, st: 0, b: 1 }); await sleep(800); a.send({ t: 'jeep', a: 'exit' }); b.send({ t: 'jeep', a: 'exit' }); await sleep(400); r = a.last.j.find(q => q[0] === J[0]); assert(r[8] < 0 && r[9] < 0, 'both got out');
    const avg = a.bytes.reduce((x, y) => x + y, 0) / a.bytes.length, mx = Math.max(...a.bytes); console.log('snapshot bytes avg', Math.round(avg), 'max', mx, 'over', a.bytes.length, 'snaps');
    console.log('jeep moved', moved.toFixed(1), 'm; MP JEEP TEST PASS'); a.ws.close(); b.ws.close();
  } catch (e) { console.error('MP JEEP TEST FAIL', e.message); process.exitCode = 1; } finally { srv.kill(); } })();
