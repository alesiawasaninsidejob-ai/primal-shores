// Hunt controller: input, weapons, HUD, local (offline) or networked match.
(function () {
  'use strict';
  const D = PS_DATA, SIM = PS_SIM, WR = PS_WORLD, AU = PS_AUDIO;
  const $ = (s) => document.querySelector(s);
  const G = { active: false };
  let S = null; // current hunt state
  const PCOL = [0x3a7ad0, 0xd05a3a, 0x4ab04a, 0xc0a030];
  function start(o) {
    // o: { hunt, mode:'solo'|'coop'|'versus', save, net?, seed?, players?, me?, onEnd }
    const hunt = SIM.huntById(o.hunt), save = o.save, region = D.REGIONS.findIndex(r => r.id === hunt.region);
    const seed = o.seed != null ? o.seed : SIM.strSeed(hunt.id + ':' + Math.floor(Math.random() * 1e6));
    const T = WR.load(seed, region);
    const me = o.me != null ? o.me : 1; const players = o.players || [{ id: 1, name: save.name || 'Hunter' }];
    const loadout = save.loadout.filter(id => id && save.weapons[id]).map(id => ({ id, lv: save.weapons[id].lv || {}, W: D.wStats(id, save.weapons[id].lv), ammo: 0, reloadT: 0 }));
    loadout.forEach(w => w.ammo = w.W.mag);
    S = { hunt, mode: o.mode || 'solo', save, net: o.net || null, seed, T, me, players, region, loadout, cur: 0, yaw: Math.PI * 1.5, pitch: -.08, stand: Math.max(0, players.findIndex(p => p.id === me)) % 3, hp: 100, down: false,
      scoped: false, zoomF: 0, firing: false, nextShot: 0, recoil: 0, adrenT: 0, xrayT: 0, t: 0, paused: false, rows: [], snaps: [], pl: [], goals: hunt.goal.map(() => 0), timeLeft: 0, tl: hunt.time || 180,
      lastAim: 0, onEnd: o.onEnd, ended: false, kills: 0, msgs: [], bossId: null, beatT: 0, shake: 0, stats: { shots: 0 } };
    S.yaw = Math.atan2(-T.stands[S.stand].z, -T.stands[S.stand].x) + Math.PI; // look outward
    if (!S.net) { S.match = new SIM.Match({ hunt: hunt.id, mode: 'solo', seed, players }); }
    G.active = true; G.S = S; buildHud(); selectWeapon(0); AU.setMode('hunt', hunt.region); AU.boss = hunt.t === 'boss'; AU.tension = 0;
    msg(hunt.name, 'big'); setTimeout(() => S && msg(hunt.brief || '', 'sub'), 600);
    last = performance.now(); if (!raf) raf = requestAnimationFrame(frame);
  }
  function stop() { G.active = false; S = null; G.S = null; WR.clearDinos(); WR.setXray(false); $('#hud').innerHTML = ''; $('#hud').classList.add('hidden'); $('#scope').classList.add('hidden'); document.body.classList.remove('xray', 'adren'); }
  // ---------- HUD ----------
  function buildHud() {
    const h = $('#hud'); h.classList.remove('hidden');
    const it = S.save.items;
    h.innerHTML = `
    <div id="aimpad"></div>
    <div class="hud-tl"><div id="hObj" class="panel obj"></div><div id="hBoard" class="panel board ${S.mode === 'solo' ? 'hidden' : ''}"></div></div>
    <div class="hud-tc"><div id="hTimer" class="timer">0:00</div><div id="hBoss" class="bossbar hidden"><div class="bn"></div><div class="bb"><i></i></div></div></div>
    <div class="hud-tr"><canvas id="radar" width="132" height="132"></canvas><button class="ibtn" data-act="pause" aria-label="Pause">❚❚</button></div>
    <div class="hud-left">
      <button class="ibtn item" data-act="medkit"><b>✚</b><span id="cMed">${it.medkit}</span></button>
      <button class="ibtn item" data-act="adren"><b>⚡</b><span id="cAdr">${it.adren}</span></button>
      <button class="ibtn item" data-act="xray"><b>◉</b><span id="cXr">${it.xray}</span></button>
      <div class="stands"><button class="ibtn sm" data-act="standL">◀</button><span id="hStand">1/3</span><button class="ibtn sm" data-act="standR">▶</button></div>
    </div>
    <div class="hud-right">
      <div id="zoomWrap" class="zoomwrap hidden"><input id="zoom" type="range" min="0" max="100" value="60" orient="vertical"><span id="zoomTxt">4x</span></div>
      <button class="ibtn wpn" data-act="switch"><span id="wName">Rifle</span><small id="wAmmo">5/5</small></button>
      <div class="rowb"><button class="ibtn" data-act="reload">⟳</button><button class="ibtn scope" data-act="scope">◎</button></div>
      <button id="fireBtn" class="fire" data-act="fire">FIRE</button>
    </div>
    <div class="hud-bc"><div class="hpbar"><i id="hpFill"></i><span id="hpTxt">100</span></div></div>
    <div id="cross" class="cross"></div><div id="hitm" class="hitm"></div>
    <div id="msgs" class="msgs"></div><div id="feed" class="feed"></div><div id="dmgLayer"></div><div id="hurtFx" class="hurtfx"></div><div id="reloadBar" class="reloadbar hidden"><i></i></div>
    <div id="pauseMenu" class="overlay hidden"><div class="card"><h2>Paused</h2><button class="btn" data-act="resume">Resume</button><button class="btn" data-act="restart">${S.net ? 'Leave match' : 'Restart'}</button><button class="btn ghost" data-act="quit">Quit hunt</button></div></div>`;
    h.querySelectorAll('[data-act]').forEach(b => { if (b.dataset.act === 'fire') return; b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); act(b.dataset.act); }); });
    const z = $('#zoom'); z.addEventListener('input', () => { S.zoomF = +z.value / 100; }); z.addEventListener('pointerdown', e => e.stopPropagation());
    setupTouch(); updObj();
  }
  function act(a) { if (!S) return; AU.init();
    if (a === 'pause') { S.paused = !S.net; $('#pauseMenu').classList.remove('hidden'); return; }
    if (a === 'resume') { S.paused = false; $('#pauseMenu').classList.add('hidden'); last = performance.now(); return; }
    if (a === 'quit' || a === 'restart') { const r = a; $('#pauseMenu').classList.add('hidden'); if (S.net) { S.net.send({ t: 'leaveMatch' }); } const cb = S.onEnd, hunt = S.hunt.id; stop(); cb && cb(null, r === 'restart' && !G.netMode ? { restart: hunt } : { quit: 1 }); return; }
    if (S.down || S.ended) return;
    if (a === 'scope') { S.scoped = !S.scoped; AU.ui(); updScope(); }
    else if (a === 'reload') reload();
    else if (a === 'switch') { selectWeapon((S.cur + 1) % S.loadout.length); AU.ui(); }
    else if (a === 'standL' || a === 'standR') { S.stand = (S.stand + (a === 'standL' ? 2 : 1)) % 3; if (S.match) S.match.setAim(S.me, { yaw: S.yaw, pitch: S.pitch, stand: S.stand }); sendAim(true); AU.ui(); $('#hStand').textContent = (S.stand + 1) + '/3'; }
    else if (a === 'medkit' || a === 'adren' || a === 'xray') useItem(a);
  }
  function useItem(k) { const it = S.save.items; if (!(it[k] > 0)) { msg('No ' + D.ITEMS[k].name + ' left', 'warn'); AU.dry(); return; }
    if (k === 'medkit' && S.hp >= 100) { msg('Health is full', 'warn'); return; }
    if (k === 'adren' && S.adrenT > 0) return; if (k === 'xray' && S.xrayT > 0) return;
    it[k]--; G.onSave && G.onSave();
    if (k === 'medkit') { if (S.match) S.match.useItem(S.me, 'medkit'); else S.net.send({ t: 'use', item: 'medkit' }); AU.heal(); }
    if (k === 'adren') { S.adrenT = 10; if (S.match) S.match.useItem(S.me, 'adren'); else S.net.send({ t: 'use', item: 'adren' }); AU.power(); document.body.classList.add('adren'); msg('ADRENALINE', 'gold'); }
    if (k === 'xray') { S.xrayT = 10; WR.setXray(true); document.body.classList.add('xray'); AU.power(); msg('HUNTER VISION', 'gold'); }
    $('#cMed').textContent = it.medkit; $('#cAdr').textContent = it.adren; $('#cXr').textContent = it.xray; }
  function selectWeapon(i) { S.cur = i; const w = S.loadout[i]; S.scoped = false; S.zoomF = .6; WR.setViewModel(w.W.cls); S.nextShot = S.t + .35; $('#zoom').value = 60; updScope(); updAmmo(); $('#wName').textContent = w.W.name; }
  function updAmmo() { const w = S.loadout[S.cur]; $('#wAmmo').textContent = w.reloadT > 0 ? 'reloading' : `${w.ammo}/${w.W.mag}`; }
  function zoomX() { const W = S.loadout[S.cur].W; return 1.5 + (W.zoom - 1.5) * S.zoomF; }
  function updScope() { const sc = S.scoped; $('#scope').classList.toggle('hidden', !sc || S.loadout[S.cur].W.zoom < 2.2); $('#zoomWrap').classList.toggle('hidden', !sc); document.body.classList.toggle('scoped', sc); }
  // ---------- input ----------
  const ptr = new Map();
  function setupTouch() {
    const pad = $('#aimpad'), fire = $('#fireBtn');
    const down = (e, isFire) => { e.preventDefault(); AU.init(); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, fire: isFire }); try { e.target.setPointerCapture(e.pointerId); } catch (er) {} if (isFire) { S.firing = true; S.fireEdge = true; S.fireEdgeT = S.t; fire.classList.add('on'); tryFire(); } };
    const move = (e) => { const p = ptr.get(e.pointerId); if (!p || !S) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; turn(dx, dy); };
    const up = (e) => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (p && p.fire && S) { S.firing = false; fire.classList.remove('on'); } };
    pad.addEventListener('pointerdown', e => down(e, false)); fire.addEventListener('pointerdown', e => down(e, true));
    [pad, fire].forEach(el => { el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
  }
  function turn(dx, dy) { if (!S) return; const sens = (S.save.settings.sens || 1) * .0042 * (curFov() / WR.baseFov()); S.yaw += dx * sens; S.pitch -= dy * sens * (S.save.settings.invert ? -1 : 1); S.pitch = Math.max(-1.2, Math.min(1.2, S.pitch)); }
  const keys = {};
  window.addEventListener('keydown', e => { if (!S || e.repeat) return; keys[e.code] = 1; const k = e.code;
    if (k === 'Space' || k === 'KeyF') { S.firing = true; S.fireEdge = true; S.fireEdgeT = S.t; tryFire(); } else if (k === 'KeyE') act('scope'); else if (k === 'KeyR') act('reload'); else if (k === 'KeyQ') act('switch');
    else if (k === 'Digit1') act('medkit'); else if (k === 'Digit2') act('adren'); else if (k === 'Digit3') act('xray'); else if (k === 'KeyA') act('standL'); else if (k === 'KeyD') act('standR'); else if (k === 'Escape') act('pause'); });
  window.addEventListener('keyup', e => { keys[e.code] = 0; if (S && (e.code === 'Space' || e.code === 'KeyF')) S.firing = false; });
  window.addEventListener('wheel', e => { if (!S || !S.scoped) return; S.zoomF = Math.max(0, Math.min(1, S.zoomF - e.deltaY * .001)); $('#zoom').value = S.zoomF * 100; }, { passive: true });
  window.addEventListener('contextmenu', e => { if (S) { e.preventDefault(); act('scope'); } });
  // ---------- weapons ----------
  function reload() { const w = S.loadout[S.cur]; if (w.reloadT > 0 || w.ammo >= w.W.mag) return; w.reloadT = w.W.rel * (S.adrenT > 0 ? .5 : 1); w.relTot = w.reloadT; AU.reload(w.W.cls); updAmmo(); }
  function swayOff() { const W = S.loadout[S.cur].W, t = S.t; let a = W.sway * (S.scoped ? .0055 : .0022) * (S.adrenT > 0 ? .12 : 1) * (S.hp < 30 ? 1.6 : 1);
    return [a * (Math.sin(t * .9) + .5 * Math.sin(t * 2.3 + 1)), a * .8 * (Math.cos(t * .7) + .4 * Math.sin(t * 1.9))]; }
  function aimDir() { const sw = swayOff(), y = S.yaw + sw[0], p = S.pitch + sw[1] + S.recoil, cp = Math.cos(p); return [cp * Math.cos(y), Math.sin(p), cp * Math.sin(y)]; }
  function tryFire() { const w = S.loadout[S.cur], W = w.W; if (S.down || S.ended) return;
    if (w.reloadT > 0) return; if (S.t < S.nextShot) return;
    if (w.ammo <= 0) { AU.dry(); reload(); return; }
    if (!W.auto && !S.fireEdge) return; S.fireEdge = false;
    w.ammo--; S.nextShot = S.t + 1 / W.rate; const d = aimDir(), seed = (Math.random() * 2147483647) | 0, st = S.T.stands[S.stand], o = [st.x, st.y, st.z];
    S.stats.shots++;
    if (S.match) S.match.shoot(S.me, { w: w.id, lv: w.lv, d, s: seed }); else S.net.send({ t: 'shot', w: w.id, lv: w.lv, d: d.map(v => +v.toFixed(5)), s: seed, vt: +(S.viewT || 0).toFixed(3) });
    // local feedback
    AU.shot(W.cls); WR.muzzle(); S.recoil += (W.cls === 'sniper' ? .03 : (W.cls === 'heavy' ? .05 : (W.cls === 'shotgun' ? .04 : .008))) * (S.adrenT > 0 ? .4 : 1);
    if (W.spd) { SIM.spreadDirs(d, W.pel || 1, W.spr || 0, seed).forEach(dd => WR.projectile(o, dd, W)); if (W.cls === 'heavy') AU.rocket(); }
    else SIM.spreadDirs(d, Math.min(W.pel || 1, 4), W.spr || 0, seed).forEach(dd => { const len = S.match ? (S.match.trace(o, dd, 600).t || 600) : Math.min(600, SIM.rayTerrain(S.T, o, dd, 600)); WR.tracer(o, dd, Math.min(len, 600)); });
    if (w.ammo <= 0) setTimeout(() => S && S.loadout[S.cur] === w && reload(), 250); updAmmo(); }
  function sendAim(force) { if (!S || !S.net) return; if (!force && S.t - S.lastAim < .1) return; S.lastAim = S.t; S.net.send({ t: 'aim', y: +S.yaw.toFixed(3), p: +S.pitch.toFixed(3), s: S.stand }); }
  function curFov() { const b = WR.baseFov(); return S && S.scoped ? b / zoomX() : b; }
  // ---------- events ----------
  function onEvent(e) { if (!S) return; const me = S.me, st = S.T.stands[S.stand];
    const dist = (pt) => pt ? Math.hypot(pt[0] - st.x, pt[2] - st.z) : 0;
    switch (e.k) {
      case 'shot': if (e.p !== me) { const W = D.WEAPONS[e.w]; if (!W) break; AU.shot(W.cls, dist(e.o) + 30); if (W.spd) SIM.spreadDirs(e.d, W.pel || 1, W.spr || 0, e.s).forEach(dd => WR.projectile(e.o, dd, Object.assign({}, W))); else WR.tracer(e.o, e.d, 250, 0xa0d0ff); } break;
      case 'hit': { if (e.pt) { if (e.part === 'armor') WR.burst(e.pt, 8, 0xffffaa, 5, .3, 5); else WR.blood(e.pt, e.part === 'head' || e.part === 'heart'); }
        if (e.p === me) { const weak = e.part === 'head' || e.part === 'heart'; AU.hit(weak); hitMarker(weak); if (e.pt) dmgNum(e.pt, e.dmg, e.part); } break; }
      case 'kill': { const S2 = D.SPECIES[e.sp]; if (e.p === me) { S.kills++; const tag = e.boss ? 'BOSS DOWN!' : (e.part === 'head' ? 'HEAD SHOT!' : (e.part === 'heart' ? 'HEART SHOT!' : 'KILL')); msg(`${tag}  +$${e.cash}`, e.weak || e.boss ? 'gold' : 'good'); AU.coin(); }
        else feed(`${pname(e.p)} took a ${S2.name}${e.weak ? ' (clean)' : ''}`); if (e.trophy) feed(`Trophy ${S2.name} ${e.kg.toLocaleString()} kg!`); break; }
      case 'imp': WR.dust(e.pt); break;
      case 'boom': WR.boom(e.pt, e.r); AU.boom(dist(e.pt)); break;
      case 'hurt': if (e.p === me) { S.hp = e.hp; AU.hurt(); S.shake = .4; const f = $('#hurtFx'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); } break;
      case 'heal': if (e.p === me) S.hp = e.hp; break;
      case 'down': if (e.p === me) { S.down = true; S.hp = 0; S.scoped = false; updScope(); if (S.mode !== 'solo') msg(`You are down! Back in ${Math.round(e.t)}s`, 'warn'); } else feed(`${pname(e.p)} is down!`); break;
      case 'up': if (e.p === me) { S.down = false; S.hp = e.hp; msg('Back in the fight', 'good'); } break;
      case 'roar': { const w = WR.views.get(e.id); if (w) { const p = w.root.position, dx = p.x - st.x, dz = p.z - st.z; const rel = Math.atan2(dz, dx) - S.yaw; AU.roar(D.SPECIES[w.sp].pitch * (w.flags & 2 ? .8 : 1), Math.hypot(dx, dz) * .6, Math.sin(rel)); } if (e.enrage) msg('The boss is ENRAGED!', 'warn'); break; }
      case 'boss': S.bossId = e.id; msg(`${e.name} has appeared!`, 'warn'); break;
      case 'stagger': { const w = WR.views.get(e.id); if (w && w.flags & 2) msg('STAGGERED!', 'gold'); break; }
      case 'wave': msg(`Wave ${e.n} / ${e.of}`, 'warn'); break;
      case 'goal': S.goals = e.goals; updObj(); break;
      case 'escape': if (e.trophy) msg(`The trophy ${D.SPECIES[e.sp].name} escaped! Another appears…`, 'warn'); else feed(`A ${D.SPECIES[e.sp].name} fled the area`); break;
      case 'end': finish(e.result); break;
    } }
  WR.onState = (w, st) => { if (!S) return; if (st === 3 && w.prevSt !== 4) { const p = w.root.position, s = S.T.stands[S.stand]; const d = Math.hypot(p.x - s.x, p.z - s.z); if (d < 260) { const rel = Math.atan2(p.z - s.z, p.x - s.x) - S.yaw; AU.roar(D.SPECIES[w.sp].pitch, d, Math.sin(rel)); } } };
  const pname = (id) => { const p = S.players.find(p => p.id === id); return p ? p.name : 'Hunter'; };
  function finish(result) { if (!S || S.ended) return; S.ended = true; S.firing = false; const cb = S.onEnd, me = S.me, sh = S.stats.shots; AU.sting(result.win || (result.mode === 'versus' && String(result.winner) === String(me))); AU.tension = 0;
    msg(result.mode === 'versus' ? 'TIME!' : (result.win ? 'HUNT COMPLETE' : 'HUNT FAILED'), result.win ? 'big' : 'warn');
    setTimeout(() => { stop(); cb && cb(result, null); }, 1800); }
  // ---------- HUD helpers ----------
  function msg(t, cls) { if (!t) return; const m = $('#msgs'); if (!m) return; const d = document.createElement('div'); d.className = 'msg ' + (cls || ''); d.textContent = t; m.appendChild(d); setTimeout(() => d.remove(), cls === 'sub' ? 4200 : 2400); while (m.children.length > 4) m.firstChild.remove(); }
  function feed(t) { const f = $('#feed'); if (!f) return; const d = document.createElement('div'); d.textContent = t; f.appendChild(d); setTimeout(() => d.remove(), 5000); while (f.children.length > 4) f.firstChild.remove(); }
  function hitMarker(weak) { const h = $('#hitm'); h.className = 'hitm on' + (weak ? ' weak' : ''); clearTimeout(h._t); h._t = setTimeout(() => h.className = 'hitm', 160); }
  function dmgNum(pt, dmg, part) { const p = WR.project(pt); if (!p) return; const d = document.createElement('div'); d.className = 'dmg ' + part; d.textContent = part === 'armor' ? 'ARMOR ' + dmg : dmg; d.style.left = p[0] + 'px'; d.style.top = p[1] + 'px'; $('#dmgLayer').appendChild(d); setTimeout(() => d.remove(), 900); }
  function goalText(g, i) { const sp = g.sp === '*any' ? 'any dinosaur' : g.sp === '*herb' ? 'herbivores' : g.sp === '*carn' ? 'predators' : D.SPECIES[g.sp].name;
    const req = g.req === 'weak' ? ' (head/heart kill)' : g.req === 'head' ? ' (headshot)' : ''; const pre = g.boss ? 'Defeat ' + (S.hunt.boss.name) + ' the ' : g.trophy ? 'Trophy ' : 'Kill ';
    return `${pre}${sp}${req}`; }
  function updObj() { const o = $('#hObj'); if (!o || !S) return; const h = S.hunt;
    if (S.mode === 'versus') { o.innerHTML = `<b>VERSUS</b><div>Score race — most points wins</div><div class="dim">Weak-spot kills ×1.5, trophies ×2</div>`; return; }
    if (h.t === 'survival') { o.innerHTML = `<b>${h.name}</b><div>Survive until the timer runs out</div>`; return; }
    o.innerHTML = `<b>${h.name}</b>` + h.goal.map((g, i) => `<div class="${S.goals[i] >= g.n ? 'done' : ''}">${goalText(g, i)} <span>${Math.min(S.goals[i] || 0, g.n)}/${g.n}</span></div>`).join(''); }
  function updBoard() { const b = $('#hBoard'); if (!b || S.mode === 'solo') return; const rows = S.pl.slice().sort((a, b) => b.score - a.score);
    b.innerHTML = rows.map(p => `<div class="${p.id === S.me ? 'me' : ''}"><i style="background:#${(PCOL[(S.players.findIndex(q => q.id === p.id)) % 4] || 0).toString(16).padStart(6, '0')}"></i>${esc(pname(p.id))}<span>${p.score}</span></div>`).join(''); }
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function drawRadar() { const c = $('#radar'); if (!c) return; const g = c.getContext('2d'), R = 64, cx = 66, cy = 66, range = 260, st = S.T.stands[S.stand];
    g.clearRect(0, 0, 132, 132); g.fillStyle = 'rgba(10,20,10,.55)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.strokeStyle = 'rgba(180,255,180,.35)'; g.lineWidth = 1; [R * .5, R].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); });
    const half = curFov() * Math.PI / 180 * (window.innerWidth / window.innerHeight) / 2; g.fillStyle = 'rgba(255,255,200,.15)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, -Math.PI / 2 - half, -Math.PI / 2 + half); g.fill();
    for (const r of S.rows) { if (r[6] === 5) continue; const dx = r[2] - st.x, dz = r[4] - st.z, d = Math.hypot(dx, dz); if (d > range) continue; const a = Math.atan2(dz, dx) - S.yaw - Math.PI / 2, rr = d / range * R;
      const sp = SIM.SP_IDS[r[1]]; g.fillStyle = r[8] & 2 ? '#ff3030' : (r[8] & 1 ? '#ffd040' : (D.HERB[sp] ? '#8aff8a' : '#ff8a5a')); g.beginPath(); g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, r[8] & 2 ? 4.5 : 3, 0, 7); g.fill(); }
    for (const p of S.pl) { if (p.id === S.me) continue; const s2 = S.T.stands[p.stand]; const dx = s2.x - st.x, dz = s2.z - st.z, d = Math.hypot(dx, dz), a = Math.atan2(dz, dx) - S.yaw - Math.PI / 2; g.fillStyle = '#6ab0ff'; g.fillRect(cx + Math.cos(a) * d / range * R - 2, cy + Math.sin(a) * d / range * R - 2, 4, 4); }
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - 5); g.lineTo(cx - 4, cy + 4); g.lineTo(cx + 4, cy + 4); g.fill(); }
  // ---------- network snapshots ----------
  G.netSnap = (s) => { if (!S) return; S.snaps.push({ at: performance.now(), s }); if (S.snaps.length > 6) S.snaps.shift(); };
  G.netEvents = (list) => { list.forEach(onEvent); };
  function interpRows() { const sn = S.snaps; if (!sn.length) return []; const rt = performance.now() - 110; let a = sn[0], b = sn[sn.length - 1];
    for (let i = sn.length - 1; i > 0; i--) if (sn[i - 1].at <= rt) { a = sn[i - 1]; b = sn[i]; break; }
    if (a === b) { S.viewT = b.s.t; return b.s.d; } const f = Math.max(0, Math.min(1.2, (rt - a.at) / Math.max(1, b.at - a.at))); S.viewT = a.s.t + (b.s.t - a.s.t) * f; const am = new Map(a.s.d.map(r => [r[0], r]));
    return b.s.d.map(r => { const p = am.get(r[0]); if (!p) return r; let dh = r[5] - p[5]; if (dh > Math.PI) dh -= 2 * Math.PI; if (dh < -Math.PI) dh += 2 * Math.PI; const o = r.slice(); o[2] = p[2] + (r[2] - p[2]) * f; o[3] = p[3] + (r[3] - p[3]) * f; o[4] = p[4] + (r[4] - p[4]) * f; o[5] = p[5] + dh * f; return o; }); }
  // ---------- main loop ----------
  let last = 0, raf = 0;
  function frame(now) { raf = requestAnimationFrame(frame); const rdt = Math.min(.05, (now - last) / 1000); last = now;
    if (G.menuFrame && !S) { G.menuFrame(rdt); return; } if (!S) return; if (S.paused) { WR.render(); return; }
    const ts = S.adrenT > 0 && !S.net ? .45 : 1, dt = rdt * ts; S.t += rdt;
    if (S.adrenT > 0) { S.adrenT -= rdt; if (S.adrenT <= 0) document.body.classList.remove('adren'); }
    if (S.xrayT > 0) { S.xrayT -= rdt; if (S.xrayT <= 0) { WR.setXray(false); document.body.classList.remove('xray'); } }
    if (G.autoAim) G.autoAim(S);
    // weapons
    for (const w of S.loadout) if (w.reloadT > 0) { w.reloadT -= rdt; if (w.reloadT <= 0) { w.reloadT = 0; w.ammo = w.W.mag; if (w === S.loadout[S.cur]) updAmmo(); } }
    if (S.fireEdge && !S.firing && S.t - (S.fireEdgeT || 0) > .3) S.fireEdge = false; if (S.firing || S.fireEdge) tryFire(); S.recoil *= Math.pow(.02, rdt);
    // simulation
    let tl = S.tl, tnow = 0;
    if (S.match) { S.match.setAim(S.me, { yaw: S.yaw, pitch: S.pitch, stand: S.stand }); S.match.step(dt); const ev = S.match.drainEvents(); ev.forEach(onEvent); if (!S) return; const sn = S.match.snapshot(); S.rows = sn.d; S.pl = sn.p.map(pp => ({ id: pp[0], yaw: pp[1], pitch: pp[2], stand: pp[3], hp: pp[4], score: pp[5], down: pp[6] })); tl = sn.tl; tnow = sn.t;
      const mp = S.match.players[S.me]; if (mp) S.hp = mp.hp; }
    else { sendAim(); S.rows = interpRows(); const ls = S.snaps[S.snaps.length - 1]; if (ls) { tl = ls.s.tl; tnow = ls.s.t + (performance.now() - ls.at) / 1000; S.pl = ls.s.p.map(pp => ({ id: pp[0], yaw: pp[1], pitch: pp[2], stand: pp[3], hp: pp[4], score: pp[5], down: pp[6] })); if (ls.s.g) { if (ls.s.g.join() !== S.goals.join()) { S.goals = ls.s.g; updObj(); } } const mine = S.pl.find(p => p.id === S.me); if (mine) { S.hp = mine.hp; } } }
    if (!S) return;
    WR.syncDinos(S.rows, dt, S.t); if (S.mode !== 'solo') WR.syncPlayers(S.pl.map(p => Object.assign({ name: pname(p.id), color: PCOL[S.players.findIndex(q => q.id === p.id) % 4] }, p)), S.me);
    // tension music
    let ten = 0; for (const r of S.rows) { if (r[6] === 3 || r[6] === 4 || r[6] === 7) ten = Math.max(ten, r[8] & 2 ? 1 : .8); if (r[8] & 2 && r[6] !== 5) ten = Math.max(ten, .6); } AU.tension += (ten - AU.tension) * Math.min(1, rdt * .8);
    // big footsteps
    S.stepT = (S.stepT || 0) - rdt; if (S.stepT <= 0) { S.stepT = .45; const st = S.T.stands[S.stand]; for (const r of S.rows) { const sp = D.SPECIES[SIM.SP_IDS[r[1]]]; if (sp.H * r[9] > 2.8 && r[10] > .5) { AU.thud(Math.hypot(r[2] - st.x, r[4] - st.z)); break; } } }
    // camera
    const st = S.T.stands[S.stand], sw = swayOff(); let shx = 0, shy = 0; if (S.shake > 0) { S.shake -= rdt; shx = (Math.random() - .5) * S.shake * .04; shy = (Math.random() - .5) * S.shake * .04; }
    const downY = S.down ? -1.2 : 0; WR.setStand(S.stand); WR.setView({ x: st.x, y: st.y + downY, z: st.z }, S.yaw + sw[0] + shx, S.pitch + sw[1] + S.recoil + shy, curFov());
    const w = S.loadout[S.cur]; WR.updateViewModel(rdt, S.t, !(S.scoped && w.W.zoom >= 2.2) && !S.down, w.reloadT > 0 ? 1 - w.reloadT / (w.relTot || 1) : 0); WR.updateFx(dt); WR.render();
    // HUD
    const left = Math.max(0, tl - tnow); S.timeLeft = left; const tEl = $('#hTimer'); tEl.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`; tEl.classList.toggle('low', left < 20);
    $('#hpFill').style.width = Math.max(0, S.hp) + '%'; $('#hpTxt').textContent = Math.max(0, Math.round(S.hp)); $('#hpFill').className = S.hp < 30 ? 'low' : '';
    if (S.hp > 0 && S.hp < 30) { S.beatT -= rdt; if (S.beatT <= 0) { S.beatT = 1; AU.heartbeat(); } }
    const rb = $('#reloadBar'); if (w.reloadT > 0) { rb.classList.remove('hidden'); rb.firstChild.style.width = (100 * (1 - w.reloadT / w.relTot)) + '%'; } else rb.classList.add('hidden');
    if (S.scoped) $('#zoomTxt').textContent = zoomX().toFixed(1) + 'x';
    const boss = S.rows.find(r => r[8] & 2 && r[6] !== 5), bb = $('#hBoss'); if (boss) { bb.classList.remove('hidden'); bb.querySelector('i').style.width = boss[7] + '%'; bb.querySelector('.bn').textContent = (S.hunt.boss ? S.hunt.boss.name : 'Boss') + (boss[8] & 4 ? ' — ENRAGED' : ''); bb.classList.toggle('rage', !!(boss[8] & 4)); } else bb.classList.add('hidden');
    if ((S.frameN = (S.frameN || 0) + 1) % 3 === 0) { drawRadar(); updBoard(); }
    if (S.scoped) { const sc = $('#scopeRange'); if (sc && S.frameN % 6 === 0) { const d = aimDir(); const r = S.match ? S.match.trace([st.x, st.y, st.z], d, 600) : { t: SIM.rayTerrain(S.T, [st.x, st.y, st.z], d, 600) }; sc.textContent = r.t < 600 ? Math.round(r.t) + ' m' : '---'; } }
  }
  G.start = start; G.stop = stop; G.act = act; G.turn = turn; G.fireOnce = () => { if (S) { S.fireEdge = true; S.fireEdgeT = S.t; tryFire(); } }; G.updScope = () => S && updScope();
  G.startLoop = () => { last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); };
  window.PS_GAME = G;
})();
