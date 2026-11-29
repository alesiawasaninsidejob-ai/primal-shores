// Headless: a bot plays every hunt (solo) to completion using the shared sim; also checks co-op & versus matches.
const S = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const assert = require('assert'); const RB = require('./roambot.js');
function aimPoint(dn, part) { const b = S.body(dn.sp, dn.size); const hb = b.hits.find(h => h.p === part) || b.hits[0]; const c = Math.cos(dn.h), s = Math.sin(dn.h);
  return [dn.x + hb.x * c - hb.z * s, dn.y + (dn.alt || 0) + hb.y, dn.z + hb.x * s + hb.z * c]; }
function botPlay(m, pid, W, lv, opts) {
  const p = m.players[pid]; if (p.down) return; const st = (m._bst = m._bst || {})[pid] = (m._bst || {})[pid] || {};
  RB.roamStep(m, pid, st, .05, W);
  const R = RB.engageR(W) * 1.25; let best = null, bd = 1e9;
  if (p.hp < 40 && (p.med = (p.med == null ? 3 : p.med)) > 0) { p.med--; m.useItem(pid, 'medkit'); }
  for (const dn of m.dinos) { if (dn.st === 'dead') continue; const dist = Math.hypot(dn.x - p.x, dn.z - p.z); if (dist > R) continue;
    const part = (opts && opts.part) || (dn.sp === 'trike' || dn.sp === 'styra' || dn.sp === 'anky' ? 'heart' : 'head'); const ap = aimPoint(dn, part); if (!RB.canHit(m, p, dn, ap)) continue;
    let pr = dist; if (dn.st === 'charge' || dn.st === 'attack' || dn.st === 'dive') pr -= 1000; if (dn.boss) pr -= 300;
    if (m.goals.some(g => D.goalMatch(g.sp, dn.sp) && (!g.trophy || dn.trophy) && g.have < g.n)) pr -= 200; if (pr < bd) { bd = pr; best = { dn, ap }; } }
  st.losOk = !!(best && st.tgt && best.dn === st.tgt) || !!(best && (best.dn.st === 'charge' || best.dn.st === 'attack'));
  if (!best) return; const dnB = best.dn, ap = best.ap; const d = [ap[0] - p.x, ap[1] - p.y, ap[2] - p.z]; const l = Math.hypot(...d);
  const tFly = W.spd ? l / W.spd : 0; d[0] += Math.cos(dnB.h) * dnB.v * tFly; d[2] += Math.sin(dnB.h) * dnB.v * tFly; if (W.grav) d[1] += .5 * W.grav * tFly * tFly;
  const err = (opts && opts.err) || .002; d[0] += (Math.random() - .5) * err * l; d[1] += (Math.random() - .5) * err * l; d[2] += (Math.random() - .5) * err * l;
  m.shoot(pid, { w: W.id, lv, d, s: (Math.random() * 1e9) | 0 });
}
const lvMax = { dmg: 5, stab: 5, zoom: 5, rel: 5, cap: 5 };
function weaponFor(h) { const ri = D.REGIONS.findIndex(r => r.id === h.region); return ['ranger', 'longreach', 'longreach', 'thunder', 'thunder'][ri]; }
let results = [], fails = 0; const t0 = Date.now();
for (const h of D.HUNTS) {
  const m = new S.Match({ hunt: h.id, mode: 'solo', players: [{ id: 1, name: 'Bot' }] }); const wid = weaponFor(h), lv = h.region === 'fern' ? {} : lvMax; const W = D.wStats(wid, lv);
  let guard = 0; while (!m.over && guard++ < 20 * 1000) { m.step(.05); botPlay(m, 1, W, lv); m.drainEvents(); }
  const r = m.result; results.push(`${h.id.padEnd(3)} ${h.t.padEnd(8)} ${wid.padEnd(9)} ${r ? (r.win ? 'WIN ' : 'LOSE') + ' ' + r.reason.padEnd(8) + ' t=' + r.time + 's kills=' + r.players[1].kills.length + ' acc=' + Math.round(100 * r.players[1].hits / Math.max(1, r.players[1].shots)) + '%' : 'NO END'}`);
  if (!r || !r.win) fails++;
}
console.log(results.join('\n'));
// coop: 3 players share goals, dinos scale
{ const m = new S.Match({ hunt: 'f3', mode: 'coop', players: [{ id: 1 }, { id: 2 }, { id: 3 }] }); const W = D.wStats('ranger', {});
  assert(m.dinos.length >= 9, 'coop spawns scaled'); let g = 0; while (!m.over && g++ < 14000) { m.step(.05); for (const id of [1, 2, 3]) botPlay(m, id, W, {}); m.drainEvents(); }
  assert(m.result && m.result.win, 'coop win'); const ks = [1, 2, 3].map(i => m.result.players[i].kills.length); console.log('coop f3 win, kills per player', ks, 't=', m.result.time); }
// versus: time-limited race, winner = top score
{ const m = new S.Match({ hunt: 'f1', mode: 'versus', players: [{ id: 1 }, { id: 2 }] }); const W1 = D.wStats('ranger', lvMax), W2 = D.wStats('ranger', {});
  let g = 0; while (!m.over && g++ < 20 * 400) { m.step(.05); botPlay(m, 1, W1, lvMax); if (g % 3 === 0) botPlay(m, 2, W2, {}, { part: 'body' }); m.drainEvents(); }
  assert(m.result && m.result.reason === 'time', 'versus ends on time'); const s1 = m.result.players[1].score, s2 = m.result.players[2].score; console.log('versus scores', s1, s2, 'winner', m.result.winner); assert(String(m.result.winner) === '1' && s1 > s2, 'versus winner'); }
console.log(`hunts failed: ${fails}/${D.HUNTS.length}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
// hunts are random and the bot is a deliberately imperfect hunter that can die; more than 2 losses out of 38 means a balance or logic problem
if (fails > 2) process.exitCode = 1; else console.log(fails ? `PASS (within tolerance: ${fails} bot loss${fails > 1 ? "es" : ""})` : "PASS");
