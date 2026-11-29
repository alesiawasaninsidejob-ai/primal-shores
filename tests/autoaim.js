// Injected by browser tests: a roaming hunter that drives the real client through its normal input paths
// (movement intent = the virtual stick, yaw/pitch = drag-look, fire button). Walks to targets, sneaks when close,
// detours around obstacles, climbs a stand on survival hunts, then aims and fires.
window.__autoAim = function (S) {
  const SIM = PS_SIM, D = PS_DATA, G = PS_GAME, lp = S.lp, B = window.__bot = window.__bot || { t: 0 }; B.t += 1 / 30;
  const W = S.loadout[S.cur].W, ENG = { sniper: 150, assault: 85, bow: 65, shotgun: 22, heavy: 75 }, R = Math.min(ENG[W.cls] || 90, W.range ? W.range * 1.1 : 999);
  const trace = (o, d, l) => S.match ? S.match.trace(o, d, l) : { t: Math.min(SIM.rayTerrain(S.T, o, d, l), SIM.rayObs(S.T, o, d, l)) };
  const walk = (a, o) => { S.yaw = a; S.pitch = 0; G.botMove = { f: 1, r: 0 }; S.sprint = !!(o && o.sprint) && (lp.sta || 0) > 30; S.crouch = !!(o && o.crouch); S.firing = false; };
  const still = (c) => { G.botMove = { f: 0, r: 0 }; S.sprint = false; S.crouch = !!c; };
  if (S.hunt.t === 'survival' && W.cls !== 'shotgun' && lp.stand < 0) { let si = 0, sd = 1e9; S.T.stands.forEach((s, i) => { const d = Math.hypot(s.x - lp.x, s.z - lp.z); if (d < sd) { sd = d; si = i; } });
    if (sd < 3.5) { still(); G.act('climb'); return; } walk(Math.atan2(S.T.stands[si].z - lp.z, S.T.stands[si].x - lp.x), { sprint: true }); return; }
  let best = null, bd = 1e9;
  for (const r of S.rows) { if (r[6] === 5) continue; const sp = SIM.SP_IDS[r[1]]; let pr = Math.hypot(r[2] - lp.x, r[4] - lp.z); if (r[6] === 3 || r[6] === 4 || r[6] === 7) pr -= 1000; if (r[8] & 3) pr -= 300;
    const goalOk = S.mode === 'versus' || S.hunt.goal.some((g, i) => D.goalMatch(g.sp, sp) && (S.goals[i] || 0) < g.n); if (!goalOk) pr += 400; if (pr < bd) { bd = pr; best = r; } }
  if (!best) { if (lp.stand < 0) walk(Math.atan2(-lp.z, -lp.x)); else still(); return; }
  const sp = SIM.SP_IDS[best[1]], b = SIM.body(sp, best[9]); const part = (sp === 'trike' || sp === 'styra' || sp === 'anky') ? 'heart' : 'head'; const hb = b.hits.find(h => h.p === part) || b.hits[0];
  const c = Math.cos(best[5]), s = Math.sin(best[5]); const ax = best[2] + hb.x * c - hb.z * s, ay = best[3] + hb.y, az = best[4] + hb.x * s + hb.z * c;
  const dx = ax - lp.x, dy = ay - lp.y, dz = az - lp.z, l = Math.hypot(dx, dy, dz), hd = Math.hypot(best[2] - lp.x, best[4] - lp.z);
  const threat = best[6] === 3 || best[6] === 4 || best[6] === 7;
  const tr = trace([lp.x, lp.y, lp.z], [dx / l, dy / l, dz / l], l + 3), los = tr.dn ? tr.dn.id === best[0] : tr.t >= l - 1.5;
  window.__aimInfo = { sp, dist: Math.round(l), los, pos: [Math.round(lp.x), Math.round(lp.z)] };
  if (lp.stand < 0 && !threat && (hd > R * .85 || !los)) { // approach / reposition
    let a = Math.atan2(dz, dx); if (hd <= R * .85 && !los) { B.side = B.side || 1; if (B.t - (B.sideT || 0) > 6) { B.side *= -1; B.sideT = B.t; } a += B.side * 1.2; }
    if (B.detT > 0) { B.detT -= 1 / 30; a = B.detA; }
    if (B.t - (B.ct || 0) > 1.5) { if (Math.hypot(lp.x - (B.cx || 0), lp.z - (B.cz || 0)) < 1 && !(B.detT > 0)) { B.detT = 2.5; B.detA = a + (Math.random() < .5 ? 1 : -1) * 1.5; } B.ct = B.t; B.cx = lp.x; B.cz = lp.z; }
    walk(a, { sprint: hd > 220, crouch: hd < R * 1.5 }); return; }
  still(hd < 90 && lp.stand < 0);
  let lead = W.spd ? l / W.spd : 0.03; const v = best[10];
  const tx = dx + Math.cos(best[5]) * v * lead, tz = dz + Math.sin(best[5]) * v * lead, ty = dy + (W.grav ? .5 * W.grav * lead * lead : 0);
  // compensate the client's sway so the shot goes where we want (a steady human hand)
  S.yaw = Math.atan2(tz, tx); S.pitch = Math.atan2(ty, Math.hypot(tx, tz)); S.recoil = 0;
  S.loadout.forEach(w => w.W.sway = 0);
  if (!S.scoped && W.zoom >= 2.2) { S.scoped = true; G.updScope(); }
  if (los) { S.firing = true; S.fireEdge = true; } else S.firing = false;
};
