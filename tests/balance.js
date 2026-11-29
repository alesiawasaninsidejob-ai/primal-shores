// Career playtest: a human-like bot (reaction time, aim error, imperfect weak-spot aim) plays the campaign in order,
// buying weapons/upgrades with what it earns. Reports attempts per hunt and the economy curve.
const S = require('../src/shared/sim.js'), D = require('../src/shared/data.js');
const rnd = Math.random; const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const SKILL = +(process.env.SKILL || 1); const RB = require('./roambot.js'); const bst = {}; // 1 = average mobile player, <1 better
function play(hid, save) {
  const m = new S.Match({ hunt: hid, mode: 'solo', seed: (rnd() * 1e9) >>> 0, players: [{ id: 1, name: 'P' }] }); const p = m.players[1];
  const owned = save.loadout.map(id => ({ id, lv: save.weapons[id].lv, W: D.wStats(id, save.weapons[id].lv), ammo: 0, rel: 0 })); owned.forEach(w => w.ammo = w.W.mag);
  let cur = 0, target = null, react = 0, cool = 0, med = save.items.medkit, adr = save.items.adren, adrT = 0; const dt = .05;
  while (!m.over && m.t < 900) {
    const ts = adrT > 0 ? .45 : 1; m.step(dt * ts); m.drainEvents(); adrT -= dt; cool -= dt; react -= dt;
    if (!p.down) RB.roamStep(m, 1, bst[hid] = bst[hid] && bst[hid].m === m ? bst[hid] : { m }, dt * ts, owned[cur].W);
    if (p.down) continue; if (p.hp < 35 && med > 0) { med--; save.items.medkit--; m.useItem(1, 'medkit'); }
    const threats = m.dinos.filter(d => d.st === 'charge' || d.st === 'attack' || d.st === 'dive');
    if (threats.length >= 2 && adr > 0 && adrT <= 0) { adr--; save.items.adren--; adrT = 10; }
    if (!target || target.st === 'dead' || !m.dinos.includes(target) || (threats.length && !threats.includes(target) && rnd() < .05)) {
      let best = null, bd = 1e9; for (const dn of m.dinos) { if (dn.st === 'dead') continue; let pr = Math.hypot(dn.x - p.x, dn.z - p.z); if (pr > RB.engageR(owned[cur].W) * 1.3) continue; { const b0 = S.body(dn.sp, dn.size), hb0 = b0.hits.find(h => h.p === 'body') || b0.hits[0]; if (!RB.canHit(m, p, dn, [dn.x, dn.y + (dn.alt || 0) + hb0.y, dn.z])) continue; } if (threats.includes(dn)) pr -= 800; if (dn.boss || dn.trophy) pr -= 250;
        if (m.goals.some(g => D.goalMatch(g.sp, dn.sp) && (!g.trophy || dn.trophy) && g.have < g.n)) pr -= 150; if (pr < bd) { bd = pr; best = dn; } }
      if (best !== target) { target = best; react = (.7 + rnd() * .8) * SKILL; } if (!target) continue; }
    if (react > 0 || cool > 0) continue;
    const dist = Math.hypot(target.x - p.x, target.z - p.z);
    // weapon choice
    let bi = cur, bs = -1; owned.forEach((w, i) => { const W = w.W; let sc = W.dmg * (W.pel || 1) * Math.min(W.rate, 3) * (W.cls === 'shotgun' && dist > W.range ? .01 : 1) * (W.cls === 'assault' && dist > 140 ? .4 : 1) * (W.spd && dist > 150 ? .6 : 1) * (W.splash && dist < 15 ? .1 : 1); if (w.rel > 0) sc *= .3; if (sc > bs) { bs = sc; bi = i; } });
    if (bi !== cur) { cur = bi; cool = .4; continue; } const w = owned[cur], W = w.W;
    if (w.rel > 0) { w.rel -= dt; if (w.rel <= 0) w.ammo = W.mag; continue; }
    if (w.ammo <= 0) { w.rel = W.rel * (adrT > 0 ? .5 : 1); continue; }
    // aim: humans go for head on small/fast things, heart/body otherwise; error grows with distance, sway, target speed and panic
    const roll = rnd(), part = roll < .45 ? 'head' : (roll < .75 ? 'heart' : 'body');
    const b = S.body(target.sp, target.size), hb = b.hits.find(h => h.p === part) || b.hits[0], c = Math.cos(target.h), s = Math.sin(target.h);
    const ax = target.x + hb.x * c - hb.z * s, ay = target.y + (target.alt || 0) + hb.y, az = target.z + hb.x * s + hb.z * c;
    let d = [ax - p.x, ay - p.y, az - p.z]; const l = Math.hypot(...d); const lead = W.spd ? l / W.spd : 0; d[0] += Math.cos(target.h) * target.v * lead * (.6 + rnd() * .6); d[2] += Math.sin(target.h) * target.v * lead * (.6 + rnd() * .6); if (W.grav) d[1] += .5 * W.grav * lead * lead * (.85 + rnd() * .3);
    const errAng = SKILL * (.0016 * W.sway * (adrT > 0 ? .3 : 1) + .0012 * target.v / 10 + (threats.length && dist < 30 ? .01 : 0) + .4 / Math.max(5, l) * .02);
    const L = Math.hypot(...d); d = d.map(v => v / L + gauss() * errAng);
    m.shoot(1, { w: w.id, lv: w.lv, d, s: (rnd() * 1e9) | 0 }); w.ammo--; cool = Math.max(1 / W.rate, W.auto ? 1 / W.rate : .55) * SKILL; if (!W.auto) react = .2 * SKILL;
  }
  return m.result || { win: false, reason: 'stuck', time: 900, players: { 1: { kills: [], cash: 0, xp: 0, shots: 0, hits: 0, weak: 0 } } };
}
function reward(save, res, hid) { const h = S.huntById(hid), p = res.players[1]; let cash = p.cash, xp = p.xp, amber = 0; const prev = save.hunts[hid];
  if (res.win) { cash += h.reward.cash; xp += h.reward.xp; amber += h.reward.amber * (prev ? 1 : 2); } else xp += Math.round(h.reward.xp * .15);
  const l0 = D.levelFor(save.xp); save.cash += cash; save.xp += xp; save.amber += amber; const l1 = D.levelFor(save.xp); save.amber += 5 * (l1 - l0); if (res.win) save.hunts[hid] = 1; return cash; }
function shop(save) { const lvl = D.levelFor(save.xp);
  // supplies
  for (const k of ['medkit', 'adren']) while (save.items[k] < 3 && save.cash > D.ITEMS[k].price * 3) { save.cash -= D.ITEMS[k].price; save.items[k]++; }
  const order = ['brush', 'carbine', 'longreach', 'storm', 'rhino', 'compound'], am = ['twinfang', 'grizzly', 'thunder', 'venom'];
  for (const id of order) { const W = D.WEAPONS[id]; if (!save.weapons[id] && lvl >= W.lvl && save.cash >= W.price + 1500) { save.cash -= W.price; save.weapons[id] = { lv: {} }; save.log.push(`L${lvl} buy ${id}`); } }
  for (const id of am) { const W = D.WEAPONS[id]; if (!save.weapons[id] && lvl >= W.lvl && save.amber >= W.price) { save.amber -= W.price; save.weapons[id] = { lv: {} }; save.log.push(`L${lvl} buy ${id} (amber)`); } }
  // loadout: best 3 by raw power, keep one fast weapon
  const ids = Object.keys(save.weapons).sort((a, b) => { const A = D.wStats(a, save.weapons[a].lv), B = D.wStats(b, save.weapons[b].lv); return B.dmg * (B.pel || 1) * Math.min(B.rate, 3) - A.dmg * (A.pel || 1) * Math.min(A.rate, 3); });
  const snip = ids.filter(i => D.WEAPONS[i].cls === 'sniper').sort((a, b) => D.wStats(b, save.weapons[b].lv).dmg - D.wStats(a, save.weapons[a].lv).dmg)[0];
  save.loadout = [...new Set([snip, ...ids])].filter(Boolean).slice(0, 3);
  // upgrades: damage first on loadout, then stability/reload/capacity
  for (let guard = 0; guard < 30; guard++) { let bestC = 1e12, bw = null, bk = null; for (const id of save.loadout) for (const k of ['dmg', 'stab', 'rel', 'cap', 'zoom']) { const l = save.weapons[id].lv[k] | 0; if (l >= 5) continue; const c = D.upCost(D.WEAPONS[id], k, l) * (k === 'dmg' ? .7 : 1.3); if (c < bestC) { bestC = c; bw = id; bk = k; } }
    if (!bw) break; const real = D.upCost(D.WEAPONS[bw], bk, save.weapons[bw].lv[bk] | 0); if (save.cash < real + 800) break; save.cash -= real; save.weapons[bw].lv[bk] = (save.weapons[bw].lv[bk] | 0) + 1; }
}
const save = { cash: 3000 + 750, amber: 18, xp: 0, weapons: { ranger: { lv: {} } }, loadout: ['ranger'], items: { medkit: 3, adren: 2, xray: 3 }, hunts: {}, log: [] };
const order = D.HUNTS.map(h => h.id); let played = 0, rows = [], fails = 0;
const regionOpen = (ri) => ri === 0 || (D.levelFor(save.xp) >= D.REGIONS[ri].lvl && save.hunts[D.HUNTS.filter(h => h.region === D.REGIONS[ri - 1].id && h.t === 'boss')[0].id]);
for (const hid of order) { const h = S.huntById(hid), ri = D.REGIONS.findIndex(r => r.id === h.region); let tries = 0, grind = 0;
  while (!regionOpen(ri) && grind < 40) { // grind earlier hunts for XP
    const pool = order.filter(x => save.hunts[x]); const g = pool[pool.length - 1 - Math.floor(rnd() * Math.min(4, pool.length))]; const r = play(g, save); reward(save, r, g); shop(save); played++; grind++; }
  while (tries < 12) { tries++; played++; const r = play(hid, save); const cash = reward(save, r, hid); shop(save);
    if (r.win) { rows.push(`${hid.padEnd(3)} ${h.t.padEnd(8)} tries=${tries} grind=${grind} t=${String(r.time).padStart(3)}s kills=${r.players[1].kills.length} acc=${Math.round(100 * r.players[1].hits / Math.max(1, r.players[1].shots))}% +$${cash} | L${D.levelFor(save.xp)} $${save.cash} amber=${save.amber} [${save.loadout.join(',')}]`); break; }
    if (process.env.DBG === hid) { const ks = {}; r.players[1].kills.forEach(x => ks[x.sp + (x.trophy ? "*" : "")] = (ks[x.sp + (x.trophy ? "*" : "")] || 0) + 1); console.log("  try", tries, r.reason, r.time, JSON.stringify(ks), r.players[1].hits + "/" + r.players[1].shots, JSON.stringify(save.weapons)); }
    if (tries === 12) { rows.push(`${hid} FAILED 12x (${r.reason})`); fails++; } }
}
console.log(rows.join('\n')); console.log('purchases:', save.log.join('; ')); console.log(`total hunts played ${played}, failed hunts ${fails}, final level ${D.levelFor(save.xp)}`);
