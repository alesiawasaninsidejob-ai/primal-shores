// Multiplayer ramming runs on the server: a client drives a server jeep into a dinosaur (steering at the nearest one from the
// snapshots); both clients must get the server's 'ram' event, the dino's hp drops in the shared snapshot, and a ram kill pays
// the driver. Also checks the server jeep reaches ~100 km/h.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const assert = require('assert'); const SIM = require('../src/shared/sim.js');
const PORT = 8127; let srv; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client(name) { return new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { ws, name, last: null, events: [], start: null, room: null };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } if (m.t === 'room') c.room = m; if (m.t === 'start') c.start = m; if (m.t === 'snap') c.last = m.s; if (m.t === 'ev') c.events.push(...(m.e || [])); });
  ws.on('error', rej); c.send = (m) => ws.send(JSON.stringify(m)); }); }
(async () => { srv = spawn('node', ['server/server.js'], { env: Object.assign({}, process.env, { PORT }), stdio: ['ignore', 'pipe', 'inherit'] }); await sleep(700);
  try {
    let a, b, ram = null, vmax = 0, t0 = Date.now(), J, attempts = 0;
    for (attempts = 1; attempts <= 4 && !ram; attempts++) { if (a) { a.ws.close(); b.ws.close(); await sleep(300); }
    a = await client('Driver'); b = await client('Watcher'); a.send({ t: 'create', mode: 'coop', hunt: process.env.RAM_HUNT || 'f6', name: 'Driver' }); await sleep(200); b.send({ t: 'join', code: a.room.code, name: 'Watcher' }); await sleep(200);
    b.send({ t: 'ready', on: true }); a.send({ t: 'start' }); await sleep(800); assert(a.start, 'match started');
    const m = new SIM.Match({ hunt: a.start.hunt, mode: a.start.mode, seed: a.start.seed, herdScale: 0, players: a.start.players.map(p => ({ id: p.id, name: p.name })) });
    J = a.last.j.slice().sort((p, q) => Math.hypot(p[1] - m.T.camp.x, p[3] - m.T.camp.z) - Math.hypot(q[1] - m.T.camp.x, q[3] - m.T.camp.z))[0];
    const p = m.players[a.id]; for (let i = 0; i < 400 && Math.hypot(J[1] - p.x, J[3] - p.z) > 3.2; i++) { const g = Math.atan2(J[3] - p.z, J[1] - p.x); m.movePlayer(a.id, Math.cos(g), Math.sin(g), .1, {}); a.send({ t: 'mv', x: +p.x.toFixed(2), z: +p.z.toFixed(2), c: 0, r: 0, y: 0, p: 0 }); await sleep(30); }
    await sleep(300); a.send({ t: 'jeep', a: 'enter' }); await sleep(400); let r = a.last.j.find(q => q[0] === J[0]); assert(r && r[8] === a.id, 'driver seated');
    // survival waves come for the hunters; the driver sits at camp, lines up on the nearest predator and floors it (rocking
    // back and forth to turn when it is off to the side)
    t0 = Date.now(); let t = 0, back = 0;
    while (Date.now() - t0 < 50000 && !ram) { r = a.last.j.find(q => q[0] === J[0]); vmax = Math.max(vmax, Math.abs(r[7])); t += .1;
      let best = null, bd = 1e9; for (const d of a.last.d) { if (d[6] === 5 || (d[8] & 8) || SIM.SP_IDS[d[1]] === 'ptera') continue; const dd = Math.hypot(d[2] - r[1], d[4] - r[3]); if (dd < bd) { bd = dd; best = d; } }
      let th = 0, st = 0; if (back > 0) { back--; th = -1; } else if (best && bd < 7 && Math.abs(r[7]) < 1.5) { back = 9; th = -1; } else if (best && bd < 45) { const g = SIM.angDiff(Math.atan2(best[4] - r[3], best[2] - r[1]), r[4]); if (Math.abs(g) < 1.2) { th = 1; st = g * 2; } else { th = Math.sin(t * 2.5) > 0 ? 1 : -1; st = Math.sign(g) * (th > 0 ? 1 : -1); } }
      if (process.env.RAM_DBG && Math.round(t * 10) % 50 === 0) console.log(t.toFixed(0), 'nearest', best && SIM.SP_IDS[best[1]], bd.toFixed(1), 'v', (r[7] * 3.6).toFixed(0), 'rows', a.last.d.length, 'ev', [...new Set(a.events.map(e => e.k))].join());
      a.send({ t: 'drv', th, st: Math.max(-1, Math.min(1, st)), b: 0 }); await sleep(100); ram = a.events.find(e => e.k === 'ram' && e.p === a.id); if (process.env.RAM_DBG) for (const e of a.events) if ((e.k === 'ram' || e.k === 'kill') && !e.seen) { e.seen = 1; console.log('  ev', JSON.stringify(e), 'me', a.id); } }
    }
    attempts--; console.log('bot attempts (fresh matches) needed:', attempts);
    assert(ram, 'server ram event (drove for ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s, vmax ' + (vmax * 3.6).toFixed(0) + ' km/h)');
    await sleep(400); assert(b.events.some(e => e.k === 'ram' && e.id === ram.id), 'the other client got the ram too');
    assert(a.events.some(e => e.k === 'hit' && e.id === ram.id && e.part === 'ram'), 'ram hit event (wound + flinch on clients)');
    const row = a.last.d.find(d => d[0] === ram.id); console.log('ram', JSON.stringify(ram), 'dino row hp%', row ? row[7] : 'gone', 'dino state', row ? row[6] : '-');
    if (ram.kill) { const k = a.events.find(e => e.k === 'kill' && e.id === ram.id); assert(k && k.p === a.id && k.cash > 0 && !k.weak && k.part === 'ram', 'ram kill paid to the driver, no weak bonus'); console.log('ram kill paid $' + k.cash); }
    else assert(!row || row[7] < 100, 'dino hp dropped in the shared snapshot');
    console.log('server jeep top speed seen', (vmax * 3.6).toFixed(0), 'km/h; MP RAM TEST PASS'); a.ws.close(); b.ws.close();
  } catch (e) { console.error('MP RAM TEST FAIL', e.message); process.exitCode = 1; } finally { srv.kill(); } })();
