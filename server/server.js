// Primal Shores multiplayer server: serves the client and runs authoritative hunts over WebSocket.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const D = require('./shared/data.js'), SIM = require('./shared/sim.js');
const PORT = +process.env.PORT || 8080, TICK = 50, MAX_ROOMS = 300, MAX_PLAYERS = 4;
const PUB = path.join(__dirname, 'public');
let INDEX = null; const loadIndex = () => { try { INDEX = fs.readFileSync(path.join(PUB, 'index.html')); } catch (e) { INDEX = Buffer.from('<h1>Primal Shores server</h1><p>Client build missing: run node tools/build.js</p>'); } }; loadIndex();
const rooms = new Map(); let nextId = 1;
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: wss ? wss.clients.size : 0 })); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url === '/' || url === '/index.html') { if (process.env.NODE_ENV !== 'production') loadIndex();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }); return res.end(req.method === 'HEAD' ? undefined : INDEX); }
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found');
});
const wss = new WebSocketServer({ server, maxPayload: 4096 });
const send = (ws, m) => { if (ws && ws.readyState === 1) { try { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); } catch (e) {} } };
const clean = (s, n) => String(s == null ? '' : s).replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, n || 14);
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let c; do { c = ''; for (let i = 0; i < 5; i++) c += ALPHA[Math.floor(Math.random() * ALPHA.length)]; } while (rooms.has(c)); return c; };
const fin = (v) => typeof v === 'number' && isFinite(v);
function roomView(r) { return { t: 'room', code: r.code, mode: r.mode, hunt: r.hunt, host: r.host, state: r.match ? 'play' : 'lobby', players: [...r.players.values()].map(p => ({ id: p.id, name: p.name, ready: p.ready, inMatch: p.inMatch })), board: r.board }; }
function broadcastRoom(r) { const v = JSON.stringify(roomView(r)); for (const p of r.players.values()) send(p.ws, v); }
function toMatch(r, m) { const s = JSON.stringify(m); for (const p of r.players.values()) if (p.inMatch) send(p.ws, s); }
function leaveRoom(c) { const r = c.room; if (!r) return; r.players.delete(c.id); c.room = null;
  if (r.match && r.match.players[c.id]) { r.match.removePlayer(c.id); if (!Object.keys(r.match.players).length) r.match = null; }
  if (!r.players.size) { rooms.delete(r.code); return; } if (r.host === c.id) r.host = r.players.keys().next().value; broadcastRoom(r); }
function startMatch(r) {
  const list = [...r.players.values()].slice(0, MAX_PLAYERS); const seed = (Math.random() * 2 ** 31) >>> 0;
  r.match = new SIM.Match({ hunt: r.hunt, mode: r.mode, seed, players: list.map(p => ({ id: p.id, name: p.name })), herdScale: +(process.env.PS_HERD_SCALE || .6), timeLimit: r.mode === 'versus' && process.env.PS_VERSUS_TIME ? +process.env.PS_VERSUS_TIME : undefined }); r.tick = 0;
  list.forEach(p => { p.inMatch = true; p.ready = false; p.lastMed = -99; });
  toMatch(r, { t: 'start', hunt: r.hunt, mode: r.mode, seed, players: list.map(p => ({ id: p.id, name: p.name })) }); broadcastRoom(r);
}
function endMatch(r) { const res = r.match.result; r.match = null;
  for (const id in res.players) { const p = res.players[id]; const b = r.board[p.name] || (r.board[p.name] = { wins: 0, pts: 0, games: 0 }); b.games++; b.pts += p.score;
    if (r.mode === 'versus' ? String(res.winner) === String(id) : res.win) b.wins++; }
  toMatch(r, { t: 'end', result: res, board: r.board }); for (const p of r.players.values()) { p.inMatch = false; } broadcastRoom(r); }
setInterval(() => { for (const r of rooms.values()) { const m = r.match; if (!m) continue; m.step(TICK / 1000); r.tick++;
    const ev = m.drainEvents().filter(e => e.k !== 'end'); if (ev.length) toMatch(r, { t: 'ev', e: ev });
    if (r.tick % 2 === 0 || m.over) toMatch(r, { t: 'snap', s: m.snapshot({ thin: r.tick % 8 !== 0 && !m.over }) }); // far herd animals every 4th snapshot
    if (m.over) endMatch(r); } }, TICK).unref();
setInterval(() => wss.clients.forEach(ws => { if (ws.alive === false) return ws.terminate(); ws.alive = false; try { ws.ping(); } catch (e) {} }), 25000).unref();
wss.on('connection', (ws) => {
  const c = { id: nextId++, ws, name: 'Hunter', room: null, hits: [] }; ws.alive = true; ws.on('pong', () => ws.alive = true);
  send(ws, { t: 'welcome', id: c.id, v: D.VERSION });
  ws.on('message', (raw) => {
    const now = Date.now(); c.hits = c.hits.filter(t => now - t < 1000); c.hits.push(now); if (c.hits.length > 60) return;
    let m; try { m = JSON.parse(raw); } catch (e) { return; } if (!m || typeof m !== 'object') return; const r = c.room, me = r && r.players.get(c.id);
    switch (m.t) {
      case 'hello': c.name = clean(m.name) || 'Hunter'; break;
      case 'create': { if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'err', msg: 'Server is full, try later' }); leaveRoom(c); if (m.name) c.name = clean(m.name) || c.name;
        const hunt = SIM.huntById(m.hunt) ? m.hunt : 'f1'; const code = newCode();
        const room = { code, mode: m.mode === 'versus' ? 'versus' : 'coop', hunt, host: c.id, players: new Map(), match: null, board: {}, created: now };
        rooms.set(code, room); room.players.set(c.id, { id: c.id, name: c.name, ws, ready: true, inMatch: false }); c.room = room; broadcastRoom(room); break; }
      case 'join': { const room = rooms.get(String(m.code || '').toUpperCase().trim()); if (!room) return send(ws, { t: 'err', msg: 'Room not found' });
        if (room === r) return broadcastRoom(room); if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'err', msg: 'Room is full (4 hunters max)' });
        leaveRoom(c); if (m.name) c.name = clean(m.name) || c.name; let nm = c.name, k = 2; while ([...room.players.values()].some(p => p.name === nm)) nm = (c.name.slice(0, 11) + ' ' + k++); c.name = nm;
        room.players.set(c.id, { id: c.id, name: c.name, ws, ready: false, inMatch: false }); c.room = room; broadcastRoom(room); break; }
      case 'leave': leaveRoom(c); break;
      case 'ready': if (me) { me.ready = !!m.on; broadcastRoom(r); } break;
      case 'hunt': if (r && r.host === c.id && !r.match && SIM.huntById(m.hunt)) { r.hunt = m.hunt; broadcastRoom(r); } break;
      case 'mode': if (r && r.host === c.id && !r.match) { r.mode = m.mode === 'versus' ? 'versus' : 'coop'; broadcastRoom(r); } break;
      case 'start': if (r && r.host === c.id && !r.match) startMatch(r); else if (r && r.match) send(ws, { t: 'err', msg: 'A match is already running' }); break;
      case 'aim': if (r && r.match && me && me.inMatch && fin(m.y) && fin(m.p)) r.match.setAim(c.id, { yaw: m.y, pitch: m.p }); break;
      case 'mv': if (r && r.match && me && me.inMatch && fin(m.x) && fin(m.z) && fin(m.y) && fin(m.p)) { r.match.setAim(c.id, { yaw: m.y, pitch: m.p });
          // server-side validation: speed limit, terrain/obstacle collision and map bounds; correct the client when its claim is rejected
          if (r.match.claimPos(c.id, +m.x, +m.z, { crouch: !!m.c, sprint: !!m.r }, now / 1000)) { const p = r.match.players[c.id]; if (p && (!me.lastFix || now - me.lastFix > 250)) { me.lastFix = now; send(ws, { t: 'pos', x: +p.x.toFixed(2), z: +p.z.toFixed(2), s: p.stand }); } } } break;
      case 'climb': if (r && r.match && me && me.inMatch) r.match.climb(c.id); break;
      // jeeps: server-authoritative. Entering checks reach and free seats, only the driver's input is accepted (clamped), and the
      // server runs the same terrain / obstacle physics for the jeep that the client shows
      case 'jeep': if (r && r.match && me && me.inMatch) { if (m.a === 'seat') r.match.swapSeat(c.id); else r.match.useJeep(c.id, m.a === 'exit' ? 'exit' : m.a === 'enter' ? 'enter' : undefined); } break;
      case 'drv': if (r && r.match && me && me.inMatch && fin(m.th) && fin(m.st)) r.match.drive(c.id, { th: +m.th, st: +m.st, b: !!m.b }); break;
      case 'shot': if (r && r.match && me && me.inMatch && D.WEAPONS[m.w] && Array.isArray(m.d) && m.d.length === 3 && m.d.every(fin)) {
          const lv = {}; if (m.lv && typeof m.lv === 'object') for (const k of Object.keys(D.UPGRADES)) lv[k] = Math.max(0, Math.min(D.MAX_UP, m.lv[k] | 0));
          r.match.shoot(c.id, { w: m.w, lv, d: m.d, o: Array.isArray(m.o) && m.o.length === 3 && m.o.every(fin) ? m.o : null, s: m.s | 0, vt: fin(m.vt) ? m.vt : 0 }); } break;
      case 'use': if (r && r.match && me && me.inMatch && (m.item === 'medkit' || m.item === 'adren')) { if (m.item === 'medkit') { if (r.match.t - me.lastMed < 3) return; me.lastMed = r.match.t; } r.match.useItem(c.id, m.item); } break;
      case 'leaveMatch': if (r && me && me.inMatch) { me.inMatch = false; if (r.match) { r.match.removePlayer(c.id); if (!Object.keys(r.match.players).length) r.match = null; } broadcastRoom(r); } break;
      case 'lobby': if (r) send(ws, roomView(r)); break;
    }
  });
  ws.on('close', () => leaveRoom(c)); ws.on('error', () => { try { ws.terminate(); } catch (e) {} });
});
server.listen(PORT, () => console.log(`Primal Shores server on :${PORT}`));
module.exports = { server, rooms };
