// Jeep ramming: damage scales with speed + mass, light dinos knocked aside / killed (jeep keeps going), heavy ones stop the
// jeep and dent it; ram kills pay the driver, count for goals, no weak-spot bonus. Also 0-100 km/h and top speed.
const SIM = require('../src/shared/sim.js'), D = require('../src/shared/data.js'), assert = require('assert');
const mk = (hunt) => { const m = new SIM.Match({ hunt, mode: 'solo', seed: 4242, herdScale: 0, players: [{ id: 1, name: 'T' }] }); m.dinos.length = 0; return m; };
function flat(m) { const T = m.T; for (let k = 0; k < 4000; k++) { const a = k * .7, r = 60 + k * .15, x = T.camp.x + Math.cos(a) * r, z = T.camp.z + Math.sin(a) * r; let ok = true;
    for (let t = -40; t <= 30 && ok; t += 2) { const qx = x + t, gz = z; if (SIM.jeepFree(T, qx, gz, 0, qx, gz) !== true || T.slope(qx, gz) > .25 || T.h(qx, gz) < SIM.WATER + .5) ok = false; } if (ok) return [x, z]; } throw new Error('no flat strip'); }
const out = []; let fails = 0; const chk = (c, w) => { if (!c) { fails++; console.log('  FAIL', w); } };
function run(sp, kmh) { const m = mk('f1'), [x, z] = flat(m), p = m.players[1]; const S = D.SPECIES[sp];
  const dn = { id: 900, sp, x: x + 14, z, y: m.T.h(x + 14, z), h: Math.PI / 2, v: 0, st: 'graze', size: 1, kg: (S.kg[0] + S.kg[1]) / 2, hp: S.hp, maxhp: S.hp, poison: [], timer: 99, perT: 99, aware: 0, alt: 0, stagger: 1e4 }; m.dinos.push(dn); // frozen target
  const j = m.jeeps[0]; Object.assign(j, { x: x - 6, z, h: 0, v: 0 }); SIM.jeepPose(m.T, j); p.x = j.x; p.z = j.z; m.useJeep(1, 'enter');
  const hp0 = j.hp, cash0 = p.cash; const ev = []; m.drainEvents();
  for (let i = 0; i < 200; i++) { m.drive(1, { th: 1, st: 0 }); if (!ev.some(e => e.k === "ram")) j.v = kmh / 3.6; m.step(1 / 30); ev.push(...m.drainEvents()); if (ev.some(e => e.k === 'ram') || j.x > x + 25) break; }
  const ramV = (ev.find(e => e.k === 'ram') || {}).v; let vAfter = j.v; for (let i = 0; i < 20; i++) { m.drive(1, { th: 0, st: 0, b: 1 }); m.step(1 / 30); ev.push(...m.drainEvents()); }
  const r = ev.find(e => e.k === 'ram'), kill = ev.find(e => e.k === 'kill'); const row = { sp, kg: dn.kg, kmh, ram: !!r, v: ramV, dmg: r && r.dmg, dinoHpLeft: Math.max(0, dn.hp), killed: dn.st === 'dead', jeepDmg: hp0 - j.hp, jeepAfterV: +vAfter.toFixed(1), passed: j.x > dn.x, cash: p.cash - cash0, weak: kill ? kill.weak : null };
  out.push(row); return { row, m, dn, j, p, kill }; }
// small dino at speed: dies, pays, no weak bonus, jeep keeps going
let a = run('galli', 60); chk(a.row.killed && a.row.cash > 0 && a.kill && !a.kill.weak, 'galli @60 killed and paid without weak bonus'); chk(a.row.cash === SIM.killCash(a.dn, false), 'ram pays killCash(dn, false)'); chk(a.row.jeepDmg < 15, 'light hit barely dents the jeep');
a = run('galli', 15); chk(a.row.ram && !a.row.killed && a.row.dmg > 0 && a.dn.stagger > 0 && a.dn.stagger < 10, 'galli @15 hurt + knocked aside'); chk(Math.abs(a.dn.z - a.j.z) > 1.4 || a.row.passed, 'knocked out of the jeep path');
a = run('raptor', 40); chk(a.row.killed, 'raptor @40 killed');
a = run('trike', 100); chk(a.row.ram && !a.row.killed && a.row.dmg > 150 && a.row.jeepDmg > 30 && !a.row.passed && a.row.jeepAfterV <= 0.5, 'trike @100: hurt, jeep stopped + damaged');
a = run('trike', 20); chk(a.row.dmg < 80, 'trike @20 small damage');
const lo = run('stego', 30).row.dmg, hi = run('stego', 90).row.dmg; chk(hi > lo * 5, 'damage scales with speed ' + lo + ' -> ' + hi);
a = run('rex', 100); chk(!a.row.killed && a.row.jeepDmg > 30, 'rex @100 survives, jeep dented');
// ram kills count for objectives
{ const m = mk('f1'); const g = m.goals.find(g => !g.req); if (g) { const sp = D.SPECIES[g.sp] ? g.sp : Object.keys(D.SPECIES).find(k => D.goalMatch(g.sp, k)); const S = D.SPECIES[sp];
  const dn = { id: 901, sp, x: 0, z: 0, y: 0, h: 0, v: 0, st: 'graze', size: 1, kg: (S.kg[0] + S.kg[1]) / 2, hp: 5, maxhp: S.hp, poison: [], timer: 99, perT: 99, aware: 0, alt: 0 }; m.dinos.push(dn); const h0 = g.have;
  const j = m.jeeps[0]; j.drv = 1; m.ram(j, dn, 20); chk(dn.st === 'dead' && g.have === h0 + 1, 'ram kill counts for the hunt goal (' + sp + ')'); } }
// top speed + 0-100
{ const m = mk('f1'), [x, z] = flat(m), j = m.jeeps[0]; Object.assign(j, { x: x - 40, z, h: 0, v: 0 }); let t = 0, t100 = null, vmax = 0; const T = m.T; const long = [x - 40, z];
  for (let i = 0; i < 1200; i++) { SIM.driveJeep(T, j, { th: 1, st: 0 }, 1 / 60, null); t += 1 / 60; vmax = Math.max(vmax, j.v); if (t100 == null && j.v >= 99 / 3.6) t100 = t; if (j.x > x + 28) { j.x = long[0]; } }
  console.log('top speed', (vmax * 3.6).toFixed(1), 'km/h, 0-99 km/h in', t100 && t100.toFixed(1), 's'); chk(vmax * 3.6 > 99 && vmax * 3.6 <= 100.01, 'top speed 100 km/h'); chk(t100 && t100 < 12 && t100 > 5, '0-100 in 5-12 s'); }
console.table(out); console.log(fails ? 'RAM TEST FAIL ' + fails : 'RAM TEST PASS'); process.exitCode = fails ? 1 : 0;
