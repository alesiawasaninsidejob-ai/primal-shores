// Roaming bot movement shared by the headless tests: walks toward goal animals, sneaks (crouches) when close,
// sprints over long distances, detours when stuck, stands still to shoot, and climbs a stand for survival hunts.
const S = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const ENGAGE = { sniper: 150, assault: 85, bow: 65, shotgun: 22, heavy: 75 };
function engageR(W) { return Math.min(ENGAGE[W.cls] || 90, W.range ? W.range * 1.1 : 999); }
function pickTarget(m, p) { let best = null, bd = 1e9;
  for (const dn of m.dinos) { if (dn.st === 'dead') continue; let pr = Math.hypot(dn.x - p.x, dn.z - p.z);
    const goal = m.mode === 'versus' || m.hunt.t === 'survival' || m.goals.some(g => D.goalMatch(g.sp, dn.sp) && (!g.trophy || dn.trophy) && (!g.boss || dn.boss) && g.have < g.n);
    if (!goal) pr += 400; if (dn.boss) pr -= 300; if (dn.st === 'charge' || dn.st === 'attack' || dn.st === 'dive') pr -= 600; if (pr < bd) { bd = pr; best = dn; } }
  return best; }
function roamStep(m, pid, st, dt, W) {
  const p = m.players[pid]; if (!p || p.down || m.over) return;
  st.t = (st.t || 0) + dt; const R = engageR(W);
  if (m.hunt.t === 'survival' && W.cls !== 'shotgun') { // get up a stand and hold it
    if (p.stand >= 0) return; const sts = m.T.stands; let si = 0, sd = 1e9; sts.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < sd) { sd = d; si = i; } });
    if (sd < 3.5) { m.climb(pid); return; } const a = Math.atan2(sts[si].z - p.z, sts[si].x - p.x); m.movePlayer(pid, Math.cos(a), Math.sin(a), dt, { sprint: true }); return; }
  const threat = m.dinos.find(d => d.st !== 'dead' && (d.st === 'charge' || d.st === 'attack' || d.st === 'dive') && Math.hypot(d.x - p.x, d.z - p.z) < 80);
  if (threat) { m.movePlayer(pid, 0, 0, dt, {}); return; }
  const tg = pickTarget(m, p); let ax, az, crouch = false, sprint = false;
  if (tg) { const d = Math.hypot(tg.x - p.x, tg.z - p.z); st.tgt = tg;
    if (d < R * .85 && st.losOk) { m.movePlayer(pid, 0, 0, dt, { crouch: d < 90 }); return; }
    if (d < R * .85 && !st.losOk) { st.side = st.side || (Math.random() < .5 ? 1 : -1); if (st.t - (st.sideT || 0) > 6) { st.side *= -1; st.sideT = st.t; } const a2 = Math.atan2(tg.z - p.z, tg.x - p.x) + st.side * 1.2; m.movePlayer(pid, Math.cos(a2), Math.sin(a2), dt, { crouch: true }); return; }
    ax = tg.x - p.x; az = tg.z - p.z; crouch = d < R * 1.5 && d > R * .5 && (tg.aware || 0) > .25; sprint = d > 220 && p.sta > 30; }
  else { ax = -p.x; az = -p.z; }
  let a = Math.atan2(az, ax); if (st.detT > 0) { st.detT -= dt; a = st.detA; }
  m.movePlayer(pid, Math.cos(a), Math.sin(a), dt, { crouch, sprint });
  if (st.t - (st.ct || 0) > 1.5) { const moved = Math.hypot(p.x - (st.cx || 0), p.z - (st.cz || 0)); if (moved < 1 && !(st.detT > 0)) { st.detT = 2.5; st.detA = a + (Math.random() < .5 ? 1 : -1) * (1.2 + Math.random()); } st.ct = st.t; st.cx = p.x; st.cz = p.z; }
}
// is the aim point visible from the hunter (first thing the ray meets is that animal)?
function canHit(m, p, dn, ap) { const d = [ap[0] - p.x, ap[1] - p.y, ap[2] - p.z], l = Math.hypot(...d); const r = m.trace([p.x, p.y, p.z], d.map(v => v / l), l + 5); return !!(r.dn && r.dn === dn); }
module.exports = { roamStep, engageR, canHit, pickTarget };
