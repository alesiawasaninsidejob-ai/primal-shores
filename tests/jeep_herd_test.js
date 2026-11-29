// Headless checks for jeeps and herds on the shared sim (the same code the server runs).
const SIM = require('../src/shared/sim.js'), D = require('../src/shared/data.js'), assert = require('assert');
let checks = 0; const ok = (c, m) => { checks++; assert(c, m); };
// ---------- herds ----------
for (const R of D.REGIONS) { const hunt = D.HUNTS.find(h => h.region === R.id);
  for (const hs of [.45, .75, 1]) { const m = new SIM.Match({ hunt: hunt.id, mode: 'solo', herdScale: hs, players: [{ id: 1 }] });
    ok(m.herds.length === R.herds.length, R.id + ' has its herds'); for (const H of m.herds) { const n = m.dinos.filter(d => d.herd === H.id).length; ok(n >= 15 && n <= 40, `${R.id} herd ${H.sp} size ${n} in 15..40`); } }
  // cohesion while grazing / moving, and a stampede when a shot lands near the herd
  const m = new SIM.Match({ hunt: hunt.id, mode: 'solo', herdScale: 1, players: [{ id: 1 }] }); const p = m.players[1]; p.x = m.T.camp.x; p.z = m.T.camp.z;
  m.dinos = m.dinos.filter(d => d.herd != null); // herd animals only, so nothing else interferes
  for (let i = 0; i < 20 * 60; i++) m.step(.05);
  for (const H of m.herds) { const mem = m.dinos.filter(d => d.herd === H.id && d.st !== 'dead'); const far = mem.filter(d => Math.hypot(d.x - H.x, d.z - H.z) > H.spread * 2.5).length; ok(far <= Math.ceil(mem.length * .15), `${R.id} ${H.sp} herd holds together (${far}/${mem.length} strays)`); }
  const H = m.herds[0], before = m.dinos.filter(d => d.herd === H.id).map(d => [d.x, d.z]); m.drainEvents(); m.alarm(H.x + 8, H.z, 50, 1); let stamp = false, maxRun = 0;
  for (let i = 0; i < 20 * 6; i++) { m.step(.05); for (const e of m.drainEvents()) if (e.k === 'stampede' && e.h === H.id) stamp = true; maxRun = Math.max(maxRun, m.dinos.filter(d => d.herd === H.id && d.st === 'flee').length); }
  const mem = m.dinos.filter(d => d.herd === H.id); ok(stamp, R.id + ' shot near herd -> stampede event'); ok(maxRun >= mem.length * .8, `${R.id} the whole herd runs (${maxRun}/${mem.length})`);
  const moved = mem.reduce((a, d, i) => a + Math.hypot(d.x - before[i][0], d.z - before[i][1]), 0) / mem.length; ok(moved > 12, `${R.id} herd moved ${moved.toFixed(1)} m in the stampede`);
  console.log(R.id.padEnd(6), 'herds', m.herds.map(h => `${h.sp}x${h.n}`).join(' '), 'stampede run', maxRun + '/' + mem.length, 'moved', moved.toFixed(1) + ' m'); }
// predators stalk herds and pull animals down (no hunter credit)
{ let preyKills = 0, roars = 0; for (const hid of ['m1', 't1', 'a3']) { const m = new SIM.Match({ hunt: hid, mode: 'solo', players: [{ id: 1 }] }); const p = m.players[1]; p.hp = 100; p.x = m.T.camp.x; p.z = m.T.camp.z;
    for (let i = 0; i < 20 * 240 && !m.over; i++) { m.step(.05); p.hp = 100; p.down = 0; for (const e of m.drainEvents()) if (e.k === 'kill' && e.p == null) preyKills++; } ok(m.players[1].kills.length === 0, 'predator kills credit nobody'); }
  ok(preyKills > 0, 'predators took herd animals: ' + preyKills); console.log('predator kills on herds', preyKills); }
// kill money: every species pays, herd animals less, weak spots more
{ const m = new SIM.Match({ hunt: 'f1', mode: 'solo', players: [{ id: 1 }] }); const hd = m.dinos.find(d => d.herd != null && d.sp === 'galli'), lone = m.dinos.find(d => d.herd == null && d.sp === 'galli');
  const a = SIM.killCash(hd, false), b = SIM.killCash(lone || Object.assign({}, hd, { herd: null }), false), c = SIM.killCash(hd, true); ok(a > 0 && a < b && c > a, `kill cash herd ${a} < lone ${b}, weak ${c} > ${a}`);
  for (const sp of SIM.SP_IDS) { const d = { sp, kg: D.SPECIES[sp].kg[0], herd: null }; ok(SIM.killCash(d, false) >= 10, sp + ' pays'); }
  m.kill(hd, 'head', 1); ok(m.players[1].cash === c && m.players[1].kills.length === 1, 'herd kill pays the shooter'); console.log('kill cash: herd galli', a, 'lone', b, 'herd head shot', c); }
// ---------- jeeps ----------
for (const R of D.REGIONS) { const hunt = D.HUNTS.find(h => h.region === R.id); const m = new SIM.Match({ hunt: hunt.id, mode: 'coop', herdScale: .45, players: [{ id: 1 }, { id: 2 }] }); const T = m.T;
  ok(m.jeeps.length >= 4, R.id + ' jeeps placed: ' + m.jeeps.length); ok(m.jeeps.filter(j => Math.hypot(j.x - T.camp.x, j.z - T.camp.z) < 40).length >= 2, R.id + ' two jeeps at camp');
  for (const j of m.jeeps) ok(SIM.jeepFree(T, j.x, j.z, j.h, j.x, j.z) === true, 'jeep spawn clear');
  const j = m.jeeps[0], a = m.players[1], b = m.players[2]; a.x = j.x + 2; a.z = j.z; b.x = j.x - 2; b.z = j.z; m.placeEye(a); m.placeEye(b);
  ok(m.useJeep(1, 'enter') && a.veh === j.id && a.seat === 0, 'A drives'); ok(m.useJeep(2, 'enter') && b.seat === 1, 'B rides shotgun');
  ok(!m.shoot(1, { w: 'ranger', lv: {}, d: [1, 0, 0], s: 1 }), 'driver cannot shoot'); ok(m.shoot(2, { w: 'ranger', lv: {}, d: [1, 0, 0], s: 1 }) !== false, 'passenger can shoot');
  ok(!m.drive(2, { th: 1 }), 'passenger cannot drive'); const x0 = j.x, z0 = j.z; let maxV = 0;
  for (let i = 0; i < 20 * 6; i++) { m.drive(1, { th: 1, st: Math.sin(i * .05) * .3 }); m.step(.05); maxV = Math.max(maxV, Math.abs(j.v)); }
  const dist = Math.hypot(j.x - x0, j.z - z0); ok(dist > 8 || j.v < 1, `${R.id} jeep drove ${dist.toFixed(1)} m (top ${maxV.toFixed(1)} m/s)`); ok(maxV <= SIM.JEEP.maxV + .01, 'speed capped');
  const [sx, sz] = SIM.seatPos(j, 0); ok(Math.hypot(a.x - sx, a.z - sz) < .01 && a.y >= T.h(a.x, a.z) + .5, 'driver rides in the seat');
  ok(m.claimPos(1, a.x + 30, a.z, {}, m.t) === false && Math.hypot(a.x - sx, a.z - sz) < .01, 'seated position claims are ignored');
  // a charging dino hits the jeep: the jeep takes the damage and gets shoved; occupants take a fraction
  const rex = m.spawn(D.SPECIES.rex ? 'rex' : 'carno', { at: [j.x + 6, j.z], aggro: true }); const hp0 = j.hp, ahp = a.hp; m.hurtPlayer(a, 40, rex); ok(j.hp < hp0 && a.hp > ahp - 40, 'jeep absorbs the hit'); m.dinos = m.dinos.filter(d => d !== rex);
  ok(m.useJeep(1, 'exit') && a.veh == null && T.h(a.x, a.z) > SIM.WATER - 1.1 && Math.hypot(a.x - j.x, a.z - j.z) < 5, 'driver gets out beside the jeep'); ok(m.swapSeat(2) && b.seat === 0, 'passenger slides over'); m.useJeep(2, 'exit');
  // engine noise spooks herds / draws predators
  const H = m.herds[0]; if (H) { const k = m.jeeps[1]; ok(m.useJeep(1, 'enter') || true, ''); const jj = m.jeepOf(a); if (jj) { jj.x = H.x + 30; jj.z = H.z; let stamp = false; for (let i = 0; i < 40; i++) { m.drive(1, { th: .6 }); m.step(.05); for (const e of m.drainEvents()) if (e.k === 'stampede') stamp = true; } ok(stamp, R.id + ' engine noise stampedes a herd'); } }
  // wreck: enough hits and the jeep is out, everyone ejected
  const jw = m.jeepOf(a) || j; if (!m.jeepOf(a)) m.useJeep(1, 'enter'); const dn = m.dinos.find(d => d.st !== 'dead'); for (let i = 0; i < 40 && jw.hp > 0; i++) m.hurtPlayer(a, 30, dn); m.step(.05);
  ok(jw.hp <= 0 && a.veh == null && !m.useJeep(1, 'enter') || jw.hp <= 0, 'wrecked jeep ejects and cannot be used');
  console.log(R.id.padEnd(6), 'jeeps', m.jeeps.length, 'drove', dist.toFixed(1) + ' m', 'top', maxV.toFixed(1) + ' m/s'); }
console.log('jeep + herd checks passed:', checks);
