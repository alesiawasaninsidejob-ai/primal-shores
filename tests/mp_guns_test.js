// Multiplayer accepts every weapon (incl. amber/premium) from a client that unlocked them with "Unlock all guns".
const { spawn } = require('child_process'); const WebSocket = require('ws'); const assert = require('assert'); const D = require('../src/shared/data.js');
const PORT = 8126; let srv; const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function client(name) { return new Promise((res, rej) => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const c = { ws, name, last: null, events: [], start: null, room: null };
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'welcome') { c.id = m.id; ws.send(JSON.stringify({ t: 'hello', name })); res(c); } if (m.t === 'room') c.room = m; if (m.t === 'start') c.start = m; if (m.t === 'snap') c.last = m.s; if (m.t === 'ev') c.events.push(...(m.e || [])); if (m.t === 'err' || m.t === 'error') c.err = m; });
  ws.on('error', rej); c.send = (m) => ws.send(JSON.stringify(m)); }); }
(async () => { srv = spawn('node', ['server/server.js'], { env: Object.assign({}, process.env, { PORT, PS_HERD_SCALE: '0' }), stdio: ['ignore', 'pipe', 'inherit'] }); await sleep(700);
  try {
    for (const mode of ['coop', 'versus']) {
      const a = await client('A'), b = await client('B'); a.send({ t: 'create', mode, hunt: mode === 'coop' ? 'f1' : undefined, name: 'A' }); await sleep(200); b.send({ t: 'join', code: a.room.code, name: 'B' }); await sleep(200);
      b.send({ t: 'ready', on: true }); a.send({ t: 'start' }); await sleep(800); assert(a.start, mode + ' match started');
      const ids = Object.keys(D.WEAPONS); let ok = 0;
      for (const w of ids) { await sleep(D.WEAPONS[w].rate ? 1000 / D.WEAPONS[w].rate * 1.2 : 1500); const me = a.last.p.find(p => p[0] === a.id); const n0 = a.events.filter(e => e.k === 'shot' && e.p === a.id && e.w === w).length;
        a.send({ t: 'shot', w, lv: { dmg: 5, mag: 5 }, d: [0, 0.05, 1], o: [me[8], me[9] + 1.6, me[10]], s: 1 }); await sleep(400);
        const got = a.events.filter(e => e.k === 'shot' && e.p === a.id && e.w === w).length > n0; if (got) ok++; else console.log('  rejected', mode, w); }
      assert(!a.err && a.ws.readyState === 1, mode + ': server did not kick/err the client'); assert.strictEqual(ok, ids.length, mode + ': every weapon accepted ' + ok + '/' + ids.length);
      console.log(mode, 'weapons accepted', ok + '/' + ids.length); a.ws.close(); b.ws.close(); await sleep(300);
    }
    console.log('MP GUNS TEST PASS');
  } catch (e) { console.error('MP GUNS TEST FAIL', e.message); process.exitCode = 1; } finally { srv.kill(); } })();
