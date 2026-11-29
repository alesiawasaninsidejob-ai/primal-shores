// Injected by browser tests: aims the real client at the best target and pulls the trigger through the normal input path.
window.__autoAim = function (S) {
  const SIM = PS_SIM, D = PS_DATA; const st = S.T.stands[S.stand]; let best = null, bd = 1e9;
  for (const r of S.rows) { if (r[6] === 5) continue; const sp = SIM.SP_IDS[r[1]]; let pr = Math.hypot(r[2] - st.x, r[4] - st.z); if (r[6] === 3 || r[6] === 4 || r[6] === 7) pr -= 1000; if (r[8] & 3) pr -= 300;
    const goalOk = S.hunt.goal.some((g, i) => D.goalMatch(g.sp, sp) && (S.goals[i] || 0) < g.n); if (goalOk) pr -= 200; if (pr < bd) { bd = pr; best = r; } }
  if (!best) { S.firing = false; return; }
  const sp = SIM.SP_IDS[best[1]], b = SIM.body(sp, best[9]); const part = (sp === 'trike' || sp === 'styra' || sp === 'anky') ? 'heart' : 'head'; const hb = b.hits.find(h => h.p === part) || b.hits[0];
  const c = Math.cos(best[5]), s = Math.sin(best[5]); const ax = best[2] + hb.x * c - hb.z * s, ay = best[3] + hb.y, az = best[4] + hb.x * s + hb.z * c;
  const dx = ax - st.x, dy = ay - st.y, dz = az - st.z, l = Math.hypot(dx, dy, dz);
  const W = S.loadout[S.cur].W; let lead = W.spd ? l / W.spd : 0.03; const v = best[10];
  const tx = dx + Math.cos(best[5]) * v * lead, tz = dz + Math.sin(best[5]) * v * lead, ty = dy + (W.grav ? .5 * W.grav * lead * lead : 0);
  // compensate the client's sway so the shot goes where we want (a steady human hand)
  S.yaw = Math.atan2(tz, tx); S.pitch = Math.atan2(ty, Math.hypot(tx, tz)); S.recoil = 0;
  S.loadout.forEach(w => w.W.sway = 0);
  if (!S.scoped && W.zoom >= 2.2) { S.scoped = true; PS_GAME.updScope(); }
  window.__aimInfo = { sp, dist: Math.round(l) };
  S.firing = true; S.fireEdge = true;
};
