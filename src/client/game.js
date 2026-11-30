// Hunt controller: free-roam movement (virtual joystick + drag-to-look), weapons, HUD, local (offline) or networked match.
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
    S = { hunt, mode: o.mode || 'solo', save, net: o.net || null, seed, T, me, players, region, loadout, cur: 0, yaw: 0, pitch: -.04, hp: 100, down: false,
      scoped: false, zoomF: 0, firing: false, nextShot: 0, recoil: 0, adrenT: 0, xrayT: 0, t: 0, paused: false, rows: [], snaps: [], pl: [], goals: hunt.goal.map(() => 0), timeLeft: 0, tl: 0,
      lastAim: 0, onEnd: o.onEnd, ended: false, kills: 0, msgs: [], bossId: null, beatT: 0, shake: 0, stats: { shots: 0 }, joy: { x: 0, y: 0, id: null }, crouch: false, sprint: false, eyeOff: 0, stepT: 0, perf: { n: 0, sum: 0, t0: 0 } };
    if (!S.net) { S.match = new SIM.Match({ hunt: hunt.id, mode: 'solo', seed, players, herdScale: (WR.QP[WR.quality()] || {}).herd || .75 }); S.lp = S.match.players[me]; }
    else { // local predicted hunter, moved with the same shared code the server validates with
      const tmp = new SIM.Match({ hunt: hunt.id, mode: 'coop', seed, herdScale: 0, players: players.map(p => ({ id: p.id, name: p.name })) }); S.lp = tmp.players[me]; S.mover = { T, players: { [me]: S.lp }, over: false, placeEye: SIM.Match.prototype.placeEye };
      S.mover.movePlayer = SIM.Match.prototype.movePlayer; }
    S.yaw = S.lp.yaw + Math.PI; // face out of camp
    S.chase = !!(save.settings && save.settings.chaseCam);
    G.active = true; G.S = S; buildHud(); selectWeapon(0); AU.setMode('hunt', hunt.region); AU.boss = hunt.t === 'boss'; AU.tension = 0;
    msg(hunt.name, 'big'); setTimeout(() => S && msg(hunt.brief || '', 'sub'), 600); setTimeout(() => S && S.t < 12 && msg(isTouch() ? 'Left side: move  ·  Right side: look' : 'WASD move · Shift sprint · C crouch · E climb', 'sub'), 4200);
    last = performance.now(); if (!raf) raf = requestAnimationFrame(frame);
  }
  const isTouch = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  function stop() { try { AU.engine(null); } catch (e) {} WR.clearJeeps && WR.clearJeeps(); G.active = false; S = null; G.S = null; WR.clearDinos(); WR.setXray(false); $('#hud').innerHTML = ''; $('#hud').classList.add('hidden'); $('#scope').classList.add('hidden'); document.body.classList.remove('xray', 'adren', 'scoped'); }
  // ---------- HUD ----------
  function buildHud() {
    const h = $('#hud'); h.classList.remove('hidden');
    const it = S.save.items, fsOk = G.fullscreenOk && G.fullscreenOk();
    h.innerHTML = `
    <div id="aimpad"></div>
    <div id="joy" class="joy idle"><i id="joyK"></i></div>
    <div class="hud-tl"><div id="hObj" class="panel obj"></div><div id="hBoard" class="panel board ${S.mode === 'solo' ? 'hidden' : ''}"></div></div>
    <div class="hud-tc"><div id="hTimer" class="timer">0:00</div><div id="hBoss" class="bossbar hidden"><div class="bn"></div><div class="bb"><i></i></div></div></div>
    <div class="hud-tr"><canvas id="radar" width="132" height="132"></canvas><div class="trcol"><button class="ibtn" data-act="pause" aria-label="Pause">❚❚</button>${fsOk ? '<button class="ibtn sm" data-act="fullscreen" aria-label="Fullscreen">⛶</button>' : ''}</div></div>
    <div class="hud-left">
      <button class="ibtn item" data-act="medkit"><b>✚</b><span id="cMed">${it.medkit}</span></button>
      <button class="ibtn item" data-act="adren"><b>⚡</b><span id="cAdr">${it.adren}</span></button>
      <button class="ibtn item" data-act="xray"><b>◉</b><span id="cXr">${it.xray}</span></button>
    </div>
    <div id="drive" class="drive hidden"><button id="bBrake" class="pedal brake">BRAKE<small>reverse</small></button><button id="bGas" class="pedal gas">GAS</button></div>
    <div class="hud-move"><button id="bJeep" class="ibtn wide hidden" data-act="jeep">Enter jeep</button><div class="jrow"><button id="bSeat" class="ibtn wide hidden" data-act="seat">Swap seat</button><button id="bCam" class="ibtn wide hidden" data-act="cam" aria-label="Toggle camera">🎥 3rd person</button></div><button id="bClimb" class="ibtn wide hidden" data-act="climb">Climb</button><div class="mrow"><button id="bCrouch" class="ibtn" data-act="crouch" aria-label="Crouch">⤓</button><button id="bSprint" class="ibtn" data-act="sprint" aria-label="Sprint">»</button></div><div class="sta"><i id="staFill"></i></div></div>
    <div class="hud-right">
      <div id="zoomWrap" class="zoomwrap hidden"><input id="zoom" type="range" min="0" max="100" value="60" orient="vertical"><span id="zoomTxt">4x</span></div>
      <button class="ibtn wpn" data-act="switch"><span id="wName">Rifle</span><small id="wAmmo">5/5</small></button>
      <div class="rowb"><button class="ibtn" data-act="reload">⟳</button><button class="ibtn scope" data-act="scope">◎</button></div>
      <button id="fireBtn" class="fire" data-act="fire">FIRE</button>
    </div>
    <div class="hud-bc"><div class="hpbar"><i id="hpFill"></i><span id="hpTxt">100</span></div><div id="hStance" class="stance"></div></div>
    <div id="cross" class="cross"></div><div id="hitm" class="hitm"></div>
    <div id="msgs" class="msgs"></div><div id="feed" class="feed"></div><div id="dmgLayer"></div><div id="hurtFx" class="hurtfx"></div><div id="reloadBar" class="reloadbar hidden"><i></i></div>
    <div id="pauseMenu" class="overlay hidden"><div class="card"><h2>Paused</h2><button class="btn" data-act="resume">Resume</button>${fsOk ? '<button class="btn ghost" data-act="fullscreen">Fullscreen / landscape</button>' : ''}<button class="btn" data-act="restart">${S.net ? 'Leave match' : 'Restart'}</button><button class="btn ghost" data-act="quit">Quit hunt</button></div></div>`;
    h.querySelectorAll('[data-act]').forEach(b => { if (b.dataset.act === 'fire') return; b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); act(b.dataset.act); }); });
    const z = $('#zoom'); z.addEventListener('input', () => { S.zoomF = +z.value / 100; }); z.addEventListener('pointerdown', e => e.stopPropagation());
    setupTouch(); updObj();
    for (const [id, k] of [['bGas', 'gas'], ['bBrake', 'brake']]) { const b = $('#' + id); const on = (v) => (e) => { e.preventDefault(); e.stopPropagation(); S[k] = v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', on(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, on(false)); }
  }
  function act(a) { if (!S) return; AU.init();
    if (a === 'fullscreen') { G.toggleFullscreen && G.toggleFullscreen(); return; }
    if (a === 'pause') { S.paused = !S.net; $('#pauseMenu').classList.remove('hidden'); return; }
    if (a === 'resume') { S.paused = false; $('#pauseMenu').classList.add('hidden'); last = performance.now(); return; }
    if (a === 'quit' || a === 'restart') { const r = a; $('#pauseMenu').classList.add('hidden'); if (S.net) { S.net.send({ t: 'leaveMatch' }); } const cb = S.onEnd, hunt = S.hunt.id; stop(); cb && cb(null, r === 'restart' && !G.netMode ? { restart: hunt } : { quit: 1 }); return; }
    if (S.down || S.ended) return;
    if (a === 'scope') { S.scoped = !S.scoped; if (S.scoped) S.sprint = false; AU.ui(); updScope(); }
    else if (a === 'reload') reload();
    else if (a === 'switch') { selectWeapon((S.cur + 1) % S.loadout.length); AU.ui(); }
    else if (a === 'crouch') { S.crouch = !S.crouch; if (S.crouch) S.sprint = false; AU.ui(); }
    else if (a === 'sprint') { S.sprint = !S.sprint; S.sprintMoved = false; if (S.sprint) { S.crouch = false; S.scoped = false; updScope(); } AU.ui(); }
    else if (a === 'climb') climb();
    else if (a === 'jeep') { if (S.match) { if (S.match.useJeep(S.me)) AU.ui(); } else { S.net.send({ t: 'jeep' }); AU.ui(); } }
    else if (a === 'cam') { S.chase = !S.chase; S.chD = 1.5; if (S.chase) { S.scoped = false; updScope(); } S.save.settings.chaseCam = S.chase; AU.ui(); }
    else if (a === 'seat') { if (S.match) S.match.swapSeat(S.me); else S.net.send({ t: 'jeep', a: 'seat' }); AU.ui(); }
    else if (a === 'medkit' || a === 'adren' || a === 'xray') useItem(a);
  }
  function climb() { if (S.match) { if (S.match.climb(S.me)) AU.ui(); } else { S.net.send({ t: 'climb' }); AU.ui(); } }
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
    const pad = $('#aimpad'), fire = $('#fireBtn'), joy = $('#joy'), knob = $('#joyK'), JR = 52;
    const joyStart = (e) => { S.joy.id = e.pointerId; S.joy.cx = e.clientX; S.joy.cy = e.clientY; joy.classList.remove('idle'); joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; knob.style.transform = 'translate(-50%,-50%)'; };
    const joyMove = (e) => { let dx = e.clientX - S.joy.cx, dy = e.clientY - S.joy.cy; const l = Math.hypot(dx, dy); if (l > JR) { dx *= JR / l; dy *= JR / l; } S.joy.x = dx / JR; S.joy.y = dy / JR; knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; };
    const joyEnd = () => { S.joy.id = null; S.joy.x = S.joy.y = 0; joy.classList.add('idle'); joy.style.left = ''; joy.style.top = ''; knob.style.transform = 'translate(-50%,-50%)'; };
    const down = (e, isFire) => { e.preventDefault(); AU.init(); try { e.target.setPointerCapture(e.pointerId); } catch (er) {}
      if (!isFire && S.joy.id == null && e.clientX < window.innerWidth * .42 && e.pointerType !== 'mouse') { ptr.set(e.pointerId, { joy: true }); joyStart(e); return; }
      ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, fire: isFire }); if (isFire) { S.firing = true; S.fireEdge = true; S.fireEdgeT = S.t; fire.classList.add('on'); tryFire(); } };
    const move = (e) => { const p = ptr.get(e.pointerId); if (!p || !S) return; if (p.joy) { joyMove(e); return; } const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; turn(dx, dy); };
    const up = (e) => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (!p || !S) return; if (p.joy) { joyEnd(); return; } if (p.fire) { S.firing = false; fire.classList.remove('on'); } };
    pad.addEventListener('pointerdown', e => down(e, false)); fire.addEventListener('pointerdown', e => down(e, true));
    [pad, fire].forEach(el => { el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
  }
  function turn(dx, dy) { if (!S) return; const sens = (S.save.settings.sens || 1) * .0042 * (curFov() / WR.baseFov()); S.yaw += dx * sens; S.pitch -= dy * sens * (S.save.settings.invert ? -1 : 1); S.pitch = Math.max(-1.25, Math.min(1.25, S.pitch)); }
  const keys = {};
  window.addEventListener('keydown', e => { if (!S || e.repeat) return; keys[e.code] = 1; const k = e.code;
    if (k === 'Space' || k === 'KeyF') { S.firing = true; S.fireEdge = true; S.fireEdgeT = S.t; tryFire(); } else if (k === 'KeyZ') act('scope'); else if (k === 'KeyR') act('reload'); else if (k === 'KeyQ') act('switch');
    else if (k === 'KeyE') act('climb'); else if (k === 'KeyG') act('jeep'); else if (k === 'KeyH') act('seat'); else if (k === 'KeyV') act('cam'); else if (k === 'KeyC' || k === 'ControlLeft') act('crouch'); else if (k === 'ShiftLeft' || k === 'ShiftRight') { S.sprint = true; S.crouch = false; }
    else if (k === 'Digit1') act('medkit'); else if (k === 'Digit2') act('adren'); else if (k === 'Digit3') act('xray'); else if (k === 'Escape') act('pause'); else if (k === 'ArrowLeft') S.yaw -= .1; else if (k === 'ArrowRight') S.yaw += .1; });
  window.addEventListener('keyup', e => { keys[e.code] = 0; if (!S) return; if (e.code === 'Space' || e.code === 'KeyF') S.firing = false; if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') S.sprint = false; });
  window.addEventListener('wheel', e => { if (!S || !S.scoped) return; S.zoomF = Math.max(0, Math.min(1, S.zoomF - e.deltaY * .001)); $('#zoom').value = S.zoomF * 100; }, { passive: true });
  window.addEventListener('contextmenu', e => { if (S) { e.preventDefault(); act('scope'); } });
  function moveIntent() { let f = -S.joy.y, r = S.joy.x; if (keys.KeyW) f += 1; if (keys.KeyS) f -= 1; if (keys.KeyD) r += 1; if (keys.KeyA) r -= 1; if (G.botMove) { f = G.botMove.f; r = G.botMove.r; }
    let l = Math.hypot(f, r); if (l < .12) return [0, 0, 0]; if (l > 1) { f /= l; r /= l; l = 1; } const c = Math.cos(S.yaw), s = Math.sin(S.yaw); return [c * f - s * r, s * f + c * r, l]; }
  // ---------- weapons ----------
  function reload() { const w = S.loadout[S.cur]; if (w.reloadT > 0 || w.ammo >= w.W.mag) return; w.reloadT = w.W.rel * (S.adrenT > 0 ? .5 : 1); w.relTot = w.reloadT; AU.reload(w.W.cls); updAmmo(); }
  function swayOff() { const W = S.loadout[S.cur].W, t = S.t, lp = S.lp; const mvK = 1 + Math.min(2, (lp.mv || 0) * .35), st = lp.stand >= 0 ? .75 : (S.crouch ? .7 : 1);
    let a = W.sway * (S.scoped ? .0055 : .0022) * (S.adrenT > 0 ? .12 : 1) * (S.hp < 30 ? 1.6 : 1) * mvK * st;
    return [a * (Math.sin(t * .9) + .5 * Math.sin(t * 2.3 + 1)), a * .8 * (Math.cos(t * .7) + .4 * Math.sin(t * 1.9))]; }
  function aimDir() { const sw = swayOff(), y = S.yaw + sw[0], p = S.pitch + sw[1] + S.recoil, cp = Math.cos(p); return [cp * Math.cos(y), Math.sin(p), cp * Math.sin(y)]; }
  const eye = () => [S.lp.x, S.lp.y, S.lp.z];
  function camDir() { const p = S.pitch * .6 - .16 + S.recoil, cp = Math.cos(p); return [cp * Math.cos(S.yaw), Math.sin(p), cp * Math.sin(S.yaw)]; } // chase view: where the camera looks
  const chaseOn = () => !!(S && S.myJ && S.chase && S.cam3);
  // chase view aiming: find what the crosshair (camera centre ray) is on - nearest dinosaur, rock / trunk or ground - and fire
  // from the gunner's seat straight at that point, so the shot lands where the reticle is even though the eye is offset
  function chaseAim(d, o) { const c = [S.cam3.x, S.cam3.y, S.cam3.z]; let L = Math.min(500, SIM.rayTerrain(S.T, c, d, 500), SIM.rayObs(S.T, c, d, 500));
    for (const r of S.rows || []) { if (r[6] === 5) continue; const dn = { sp: SIM.SP_IDS[r[1]], x: r[2], y: r[3], z: r[4], h: r[5], size: r[9], alt: 0 }; const h = SIM.rayDino(c, d, dn, L); if (h && h.t < L) L = h.t; }
    const P = [c[0] + d[0] * L, c[1] + d[1] * L, c[2] + d[2] * L], v = [P[0] - o[0], P[1] - o[1], P[2] - o[2]], l = Math.hypot(v[0], v[1], v[2]) || 1; if (l < 1.5) return d; return [v[0] / l, v[1] / l, v[2] / l]; }
  function tryFire() { if (S && S.myJ && S.seat === 0) return; const w = S.loadout[S.cur], W = w.W; if (S.down || S.ended) return;
    if (w.reloadT > 0) return; if (S.t < S.nextShot) return;
    if (w.ammo <= 0) { AU.dry(); reload(); return; }
    if (!W.auto && !S.fireEdge) return; S.fireEdge = false; if (S.sprint) { S.sprint = false; S.nextShot = S.t + .2; return; }
    w.ammo--; S.nextShot = S.t + 1 / W.rate; const o = eye(), d = chaseOn() ? chaseAim(camDir(), o) : aimDir(), seed = (Math.random() * 2147483647) | 0;
    S.stats.shots++;
    if (S.match) S.match.shoot(S.me, { w: w.id, lv: w.lv, d, s: seed }); else S.net.send({ t: 'shot', w: w.id, lv: w.lv, d: d.map(v => +v.toFixed(5)), o: o.map(v => +v.toFixed(2)), s: seed, vt: +(S.viewT || 0).toFixed(3) });
    AU.shot(W.cls); WR.muzzle(o, d); S.recoil += (W.cls === 'sniper' ? .03 : (W.cls === 'heavy' ? .05 : (W.cls === 'shotgun' ? .04 : .008))) * (S.adrenT > 0 ? .4 : 1) * (S.crouch ? .75 : 1);
    if (W.spd) { SIM.spreadDirs(d, W.pel || 1, W.spr || 0, seed).forEach(dd => WR.projectile(o, dd, W)); if (W.cls === 'heavy') AU.rocket(); }
    else SIM.spreadDirs(d, Math.min(W.pel || 1, 4), W.spr || 0, seed).forEach(dd => { const len = Math.min(600, SIM.rayTerrain(S.T, o, dd, 600), SIM.rayObs(S.T, o, dd, 600)); WR.tracer(o, dd, len); });
    if (w.ammo <= 0) setTimeout(() => S && S.loadout[S.cur] === w && reload(), 250); updAmmo(); }
  function sendMove(force) { if (!S || !S.net) return; if (!force && S.t - S.lastAim < .066) return; S.lastAim = S.t; const lp = S.lp;
    S.net.send({ t: 'mv', x: +lp.x.toFixed(2), z: +lp.z.toFixed(2), c: S.crouch ? 1 : 0, r: lp.sprint ? 1 : 0, y: +S.yaw.toFixed(3), p: +S.pitch.toFixed(3) });
    if (S.myJ && S.seat === 0 && S.drvIn) S.net.send({ t: 'drv', th: S.drvIn.th, st: +S.drvIn.st.toFixed(2), b: S.drvIn.b }); }
  // the jeep I'm in (row from the snapshot) and its driver input
  function jeepInput() { let st = S.joy.x + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), th = (S.gas || keys.KeyW ? 1 : 0) - (S.brake || keys.KeyS ? 1 : 0); if (!th && Math.abs(S.joy.y) > .35) th = -Math.sign(S.joy.y);
    if (G.botDrive) ({ th, st } = G.botDrive); return { th, st: Math.max(-1, Math.min(1, st)), b: 0 }; }
  function curFov() { const b = WR.baseFov(); return S && S.scoped ? b / zoomX() : b * (S && S.lp && S.lp.sprint ? 1.06 : 1); }
  // ---------- events ----------
  function onEvent(e) { if (!S) return; const me = S.me, lp = S.lp;
    const dist = (pt) => pt ? Math.hypot(pt[0] - lp.x, pt[2] - lp.z) : 0;
    switch (e.k) {
      case 'shot': if (e.p !== me) { const W = D.WEAPONS[e.w]; if (!W) break; AU.shot(W.cls, dist(e.o) + 30); if (W.spd) SIM.spreadDirs(e.d, W.pel || 1, W.spr || 0, e.s).forEach(dd => WR.projectile(e.o, dd, Object.assign({}, W))); else WR.tracer(e.o, e.d, 250, 0xa0d0ff); } break;
      case 'hit': { { const w = WR.views.get(e.id); if (w && e.pt) { WR.wound(w, e.pt, e.part, e.dmg); WR.flinch(w, e.part === 'ram' ? 1.6 : Math.min(1.2, .35 + e.dmg / 120)); } } if (e.pt) { if (e.part === 'armor') WR.burst(e.pt, 10, 0xffffaa, 5, .3, 5, .08); else WR.blood(e.pt, e.part === 'head' || e.part === 'heart', e.p === me ? aimDir() : null); }
        if (e.p === me) { const weak = e.part === 'head' || e.part === 'heart'; AU.hit(weak); hitMarker(weak); if (e.pt) dmgNum(e.pt, e.dmg, e.part); } break; }
      case 'kill': { const S2 = D.SPECIES[e.sp]; if (e.p === me) { S.kills++; const tag = e.boss ? 'BOSS DOWN!' : (e.part === 'head' ? 'HEAD SHOT!' : (e.part === 'heart' ? 'HEART SHOT!' : (e.part === 'ram' ? 'ROADKILL!' : 'KILL'))); msg(`${tag}  +$${e.cash}`, e.weak || e.boss ? 'gold' : 'good'); cashPop(e.cash, e.weak); AU.coin(); }
        else if (e.p == null) feed(`A predator brought down a ${S2.name}`); else feed(`${pname(e.p)} took a ${S2.name}${e.weak ? ' (clean)' : ''}`); if (e.trophy) feed(`Trophy ${S2.name} ${e.kg.toLocaleString()} kg!`); break; }
      case 'imp': WR.dust(e.pt); break;
      case 'boom': WR.boom(e.pt, e.r); AU.boom(dist(e.pt)); break;
      case 'hurt': if (e.p === me) { S.hp = e.hp; AU.hurt(); S.shake = .4; const f = $('#hurtFx'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); } break;
      case 'heal': if (e.p === me) S.hp = e.hp; break;
      case 'down': if (e.p === me) { S.down = true; S.hp = 0; S.scoped = false; updScope(); if (S.mode !== 'solo') msg(`You are down! Back in ${Math.round(e.t)}s`, 'warn'); } else feed(`${pname(e.p)} is down!`); break;
      case 'up': if (e.p === me) { S.down = false; S.hp = e.hp; msg('Back in the fight', 'good'); } break;
      case 'jeep': if (e.p === me) { if (e.a === 'exit') { if (S.net) { lp.x = e.x; lp.z = e.z; lp.stand = -1; S.mover.placeEye(lp); } S.eyeY = null; msg('Out of the jeep', 'sub'); }
          else if (e.a === 'enter') msg(e.seat === 0 ? (isTouch() ? 'Driving — stick steers, GAS / BRAKE pedals' : 'Driving — W/S gas & brake, A/D steer, G to get out') : 'Gunner seat — shoot while your partner drives', 'sub'); else msg(e.seat === 0 ? 'Driver seat' : 'Gunner seat', 'sub'); } break;
      case 'jeephit': if (S.myJ && S.myJ[0] === e.j) { S.shake = Math.max(S.shake, .9); msg('The jeep is hit! ' + e.hp + ' HP', 'warn'); AU.hurt && AU.hurt(); } break;
      case 'ram': { const w = WR.views.get(e.id); if (w) WR.flinch(w, 1.6); if (S.myJ && S.myJ[0] === e.j) { S.shake = Math.max(S.shake, Math.min(1, .25 + e.jd / 25)); AU.thud && AU.thud(e.kill ? 3 : 2); if (e.p === me && !e.kill) msg('RAMMED ' + D.SPECIES[e.sp].name + ' · ' + Math.round(e.v * 3.6) + ' km/h · ' + e.dmg + ' dmg', 'warn'); } break; }
      case 'crash': if (S.myJ && S.myJ[0] === e.j) { S.shake = Math.max(S.shake, Math.min(1, e.v / 12)); AU.thud && AU.thud(2); } break;
      case 'wreck': if (S.myJ && S.myJ[0] === e.j) msg('The jeep is wrecked!', 'warn'); else feed('A jeep was wrecked'); break;
      case 'stampede': { const sp = D.SPECIES[e.sp]; if (Math.hypot(e.x - lp.x, e.z - lp.z) < 260) feed(`${sp ? sp.name : 'Herd'} herd stampede!`); } break;
      case 'climb': if (e.p === me) { if (S.net) { lp.stand = e.s; if (e.x != null) { lp.x = e.x; lp.z = e.z; } S.mover.placeEye(lp); } if (e.s >= 0) { S.crouch = false; msg('In the stand — small predators can\'t reach you', 'sub'); } } break;
      case 'roar': { const w = WR.views.get(e.id); if (w) { const p = w.root.position, dx = p.x - lp.x, dz = p.z - lp.z; const rel = Math.atan2(dz, dx) - S.yaw; AU.roar(D.SPECIES[w.sp].pitch * (w.flags & 2 ? .8 : 1), Math.hypot(dx, dz) * .6, Math.sin(rel)); w.roarT = 1.4; } if (e.enrage) msg('The boss is ENRAGED!', 'warn'); break; }
      case 'boss': S.bossId = e.id; msg(`${e.name} has appeared!`, 'warn'); break;
      case 'stagger': { const w = WR.views.get(e.id); if (w && w.flags & 2) msg('STAGGERED!', 'gold'); break; }
      case 'wave': msg(`Wave ${e.n} / ${e.of}`, 'warn'); break;
      case 'goal': S.goals = e.goals; updObj(); break;
      case 'escape': if (e.trophy) msg(`The trophy ${D.SPECIES[e.sp].name} escaped! Another appears…`, 'warn'); else feed(`A ${D.SPECIES[e.sp].name} fled the area`); break;
      case 'end': finish(e.result); break;
    } }
  WR.onState = (w, st) => { if (!S) return; if (st === 3 && w.prevSt !== 4) { const p = w.root.position, lp = S.lp; const d = Math.hypot(p.x - lp.x, p.z - lp.z); if (d < 260) { const rel = Math.atan2(p.z - lp.z, p.x - lp.x) - S.yaw; AU.roar(D.SPECIES[w.sp].pitch, d, Math.sin(rel)); } } };
  const pname = (id) => { const p = S.players.find(p => p.id === id); return p ? p.name : 'Hunter'; };
  function finish(result) { if (!S || S.ended) return; S.ended = true; S.firing = false; const cb = S.onEnd, me = S.me; AU.sting(result.win || (result.mode === 'versus' && String(result.winner) === String(me))); AU.tension = 0;
    msg(result.mode === 'versus' ? 'TIME!' : (result.win ? 'HUNT COMPLETE' : 'HUNT FAILED'), result.win ? 'big' : 'warn');
    setTimeout(() => { stop(); cb && cb(result, null); }, 1800); }
  // ---------- HUD helpers ----------
  function cashPop(v, weak) { const h = $('#hud'); if (!h) return; const d = document.createElement('div'); d.className = 'cashpop' + (weak ? ' weak' : ''); d.textContent = '+$' + Number(v).toLocaleString(); h.appendChild(d); setTimeout(() => d.remove(), 1500); }
  function msg(t, cls) { if (!t) return; const m = $('#msgs'); if (!m) return; const d = document.createElement('div'); d.className = 'msg ' + (cls || ''); d.textContent = t; m.appendChild(d); setTimeout(() => d.remove(), cls === 'sub' ? 4200 : 2400); while (m.children.length > 4) m.firstChild.remove(); }
  function feed(t) { const f = $('#feed'); if (!f) return; const d = document.createElement('div'); d.textContent = t; f.appendChild(d); setTimeout(() => d.remove(), 5000); while (f.children.length > 4) f.firstChild.remove(); }
  function hitMarker(weak) { const h = $('#hitm'); h.className = 'hitm on' + (weak ? ' weak' : ''); clearTimeout(h._t); h._t = setTimeout(() => h.className = 'hitm', 160); }
  function dmgNum(pt, dmg, part) { const p = WR.project(pt); if (!p) return; const d = document.createElement('div'); d.className = 'dmg ' + part; d.textContent = part === 'armor' ? 'ARMOR ' + dmg : dmg; d.style.left = p[0] + 'px'; d.style.top = p[1] + 'px'; $('#dmgLayer').appendChild(d); setTimeout(() => d.remove(), 900); }
  function goalText(g) { const sp = g.sp === '*any' ? 'any dinosaur' : g.sp === '*herb' ? 'herbivores' : g.sp === '*carn' ? 'predators' : D.SPECIES[g.sp].name;
    const req = g.req === 'weak' ? ' (head/heart kill)' : g.req === 'head' ? ' (headshot)' : ''; const pre = g.boss ? 'Defeat ' + (S.hunt.boss.name) + ' the ' : g.trophy ? 'Trophy ' : 'Kill ';
    return `${pre}${sp}${req}`; }
  function updObj() { const o = $('#hObj'); if (!o || !S) return; const h = S.hunt;
    if (S.mode === 'versus') { o.innerHTML = `<b>VERSUS</b><div>Score race — most points wins</div><div class="dim">Weak-spot kills ×1.5, trophies ×2</div>`; return; }
    if (h.t === 'survival') { o.innerHTML = `<b>${h.name}</b><div>Survive until the timer runs out</div>`; return; }
    o.innerHTML = `<b>${h.name}</b>` + h.goal.map((g, i) => `<div class="${S.goals[i] >= g.n ? 'done' : ''}">${goalText(g)} <span>${Math.min(S.goals[i] || 0, g.n)}/${g.n}</span></div>`).join(''); }
  function updBoard() { const b = $('#hBoard'); if (!b || S.mode === 'solo') return; const rows = S.pl.slice().sort((a, b) => b.score - a.score);
    b.innerHTML = rows.map(p => `<div class="${p.id === S.me ? 'me' : ''}"><i style="background:#${(PCOL[(S.players.findIndex(q => q.id === p.id)) % 4] || 0).toString(16).padStart(6, '0')}"></i>${esc(pname(p.id))}<span>${p.score}</span></div>`).join(''); }
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function isGoal(sp, flags) { if (S.mode === 'versus' || S.hunt.t === 'survival') return true; return S.hunt.goal.some((g, i) => (S.goals[i] || 0) < g.n && D.goalMatch(g.sp, sp) && (!g.trophy || flags & 1) && (!g.boss || flags & 2)); }
  function drawRadar() { const c = $('#radar'); if (!c) return; const g = c.getContext('2d'), R = 64, cx = 66, cy = 66, range = 220, lp = S.lp;
    g.clearRect(0, 0, 132, 132); g.fillStyle = 'rgba(10,20,10,.55)'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.strokeStyle = 'rgba(180,255,180,.35)'; g.lineWidth = 1; [R * .5, R].forEach(r => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); });
    const half = curFov() * Math.PI / 180 * (window.innerWidth / window.innerHeight) / 2; g.fillStyle = 'rgba(255,255,200,.15)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, -Math.PI / 2 - half, -Math.PI / 2 + half); g.fill();
    const P = (x, z, clampEdge) => { const dx = x - lp.x, dz = z - lp.z, d = Math.hypot(dx, dz); if (d > range && !clampEdge) return null; const a = Math.atan2(dz, dx) - S.yaw - Math.PI / 2, rr = Math.min(d, range) / range * R * (d > range ? .97 : 1); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, d > range]; };
    g.fillStyle = 'rgba(200,160,90,.8)'; for (const st of S.T.stands) { const q = P(st.x, st.z); if (q) g.fillRect(q[0] - 2.5, q[1] - 2.5, 5, 5); } { const q = P(S.T.camp.x, S.T.camp.z); if (q) { g.strokeStyle = '#ffd27a'; g.strokeRect(q[0] - 3, q[1] - 3, 6, 6); } }
    for (const r of S.rows) { if (r[6] === 5) continue; const sp = SIM.SP_IDS[r[1]], goal = isGoal(sp, r[8]); const q = P(r[2], r[4], goal); if (!q) continue;
      g.globalAlpha = q[2] ? .55 : 1; g.fillStyle = r[8] & 2 ? '#ff3030' : (r[8] & 1 ? '#ffd040' : (D.HERB[sp] ? '#8aff8a' : '#ff8a5a')); g.beginPath(); g.arc(q[0], q[1], r[8] & 2 ? 4.5 : (q[2] ? 2.2 : 3), 0, 7); g.fill(); g.globalAlpha = 1; }
    for (const p of S.pl) { if (p.id === S.me) continue; const q = P(p.x, p.z, true); if (!q) continue; g.fillStyle = '#6ab0ff'; g.fillRect(q[0] - 2, q[1] - 2, 4, 4); }
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - 5); g.lineTo(cx - 4, cy + 4); g.lineTo(cx + 4, cy + 4); g.fill(); }
  // ---------- network snapshots ----------
  G.netSnap = (s) => { if (!S) return; S.snaps.push({ at: performance.now(), s }); if (S.snaps.length > 6) S.snaps.shift(); };
  G.netEvents = (list) => { list.forEach(onEvent); };
  G.netPos = (m) => { if (!S || !S.lp) return; S.lp.x = m.x; S.lp.z = m.z; if (m.s != null) S.lp.stand = m.s; S.mover.placeEye(S.lp); S.corrections = (S.corrections || 0) + 1; };
  const lerpA = (a, b, f) => { let d = b - a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * f; };
  function interp() { const sn = S.snaps; if (!sn.length) return { rows: [], pl: [] }; const rt = performance.now() - 110; let a = sn[0], b = sn[sn.length - 1];
    for (let i = sn.length - 1; i > 0; i--) if (sn[i - 1].at <= rt) { a = sn[i - 1]; b = sn[i]; break; }
    const pmap = (p) => ({ id: p[0], yaw: p[1], pitch: p[2], stand: p[3], hp: p[4], score: p[5], down: p[6], x: p[8], y: p[9], z: p[10], flags: p[11], mv: p[12] });
    if (a === b) { S.viewT = b.s.t; return { rows: b.s.d, pl: b.s.p.map(pmap), jr: b.s.j || [] }; } const f = Math.max(0, Math.min(1.2, (rt - a.at) / Math.max(1, b.at - a.at))); S.viewT = a.s.t + (b.s.t - a.s.t) * f;
    const am = new Map(a.s.d.map(r => [r[0], r])), apm = new Map(a.s.p.map(p => [p[0], p]));
    const rows = b.s.d.map(r => { const p = am.get(r[0]); if (!p) return r; const o = r.slice(); o[2] = p[2] + (r[2] - p[2]) * f; o[3] = p[3] + (r[3] - p[3]) * f; o[4] = p[4] + (r[4] - p[4]) * f; o[5] = lerpA(p[5], r[5], f); return o; });
    const pl = b.s.p.map(q => { const o = pmap(q), p = apm.get(q[0]); if (p && Math.hypot(q[8] - p[8], q[10] - p[10]) < 10) { o.x = p[8] + (q[8] - p[8]) * f; o.y = p[9] + (q[9] - p[9]) * f; o.z = p[10] + (q[10] - p[10]) * f; o.yaw = lerpA(p[1], q[1], f); } return o; });
    const ajm = new Map((a.s.j || []).map(r => [r[0], r])); const jr = (b.s.j || []).map(r => { const p = ajm.get(r[0]); if (!p) return r; const o = r.slice(); for (const k of [1, 2, 3, 5, 6]) o[k] = p[k] + (r[k] - p[k]) * f; o[4] = lerpA(p[4], r[4], f); return o; });
    return { rows, pl, jr }; }
  // ---------- main loop ----------
  let last = 0, raf = 0;
  function frame(now) { raf = requestAnimationFrame(frame); const raw = Math.max(0, (now - last) / 1000), rdt = Math.min(.05, raw); last = now;
    if (G.menuFrame && !S) { G.menuFrame(rdt); return; } if (!S) return; if (S.paused) { WR.render(); return; }
    const pf = S.perf; pf.wall = (pf.wall || 0) + raw; if (pf.wall > 1.5) { pf.n++; pf.sum += raw; }
    // Auto graphics: if the device can't hold ~24 fps, step the quality down (high -> med -> low) and keep measuring
    if (S.save.settings.quality === 'auto' && pf.wall > 1.5) { pf.an = (pf.an || 0) + 1; pf.as = (pf.as || 0) + raw; if (pf.an >= 120) { const avg = pf.as / pf.an; pf.an = 0; pf.as = 0; const q = WR.quality(), nq = q === 'high' ? 'med' : (q === 'med' ? 'low' : null);
        if (avg > .042 && nq) { WR.setQuality(nq); WR.detected = nq; { const d = document.createElement('div'); d.className = 'toast'; d.textContent = 'Graphics lowered to ' + (nq === 'med' ? 'Medium' : 'Low') + ' for a smoother frame rate'; const tc = document.querySelector('#toasts'); if (tc) { tc.appendChild(d); setTimeout(() => d.remove(), 2600); } } } } }
    const ts = S.adrenT > 0 && !S.net ? .45 : 1, dt = rdt * ts; S.t += rdt;
    if (S.adrenT > 0) { S.adrenT -= rdt; if (S.adrenT <= 0) document.body.classList.remove('adren'); }
    if (S.xrayT > 0) { S.xrayT -= rdt; if (S.xrayT <= 0) { WR.setXray(false); document.body.classList.remove('xray'); } }
    if (G.autoAim) G.autoAim(S);
    // weapons
    for (const w of S.loadout) if (w.reloadT > 0) { w.reloadT -= rdt; if (w.reloadT <= 0) { w.reloadT = 0; w.ammo = w.W.mag; if (w === S.loadout[S.cur]) updAmmo(); } }
    if (S.fireEdge && !S.firing && S.t - (S.fireEdgeT || 0) > .3) S.fireEdge = false; if (S.firing || S.fireEdge) tryFire(); S.recoil *= Math.pow(.02, rdt);
    // movement (same shared code offline and as client prediction online)
    const lp = S.lp; const [mx, mz, ml] = S.down || S.ended ? [0, 0, 0] : moveIntent(); if (ml >= .1 && S.sprint) S.sprintMoved = true; if (ml < .1 && S.sprint && S.sprintMoved && !keys.ShiftLeft && !keys.ShiftRight && !G.botMove) { S.sprint = false; S.sprintMoved = false; }
    const fl = { sprint: S.sprint && !S.scoped, crouch: S.crouch }, scopeSlow = S.scoped ? .5 : 1;
    if (S.myJ) { S.drvIn = S.seat === 0 && !S.down && !S.ended ? jeepInput() : null; if (S.match && S.drvIn) S.match.drive(S.me, S.drvIn); }
    else if (S.match) S.match.movePlayer(S.me, mx * scopeSlow, mz * scopeSlow, dt, fl); else S.mover.movePlayer(S.me, mx * scopeSlow, mz * scopeSlow, dt, fl);
    if (lp.sprint === false && S.sprint && lp.sta < 5) S.sprint = false;
    // simulation
    let tl = S.tl, tnow = 0;
    if (S.match) { S.match.setAim(S.me, { yaw: S.yaw, pitch: S.pitch }); S.match.step(dt); const ev = S.match.drainEvents(); ev.forEach(onEvent); if (!S) return; const sn = S.match.snapshot(); S.rows = sn.d; S.jr = sn.j || [];
      S.pl = sn.p.map(pp => ({ id: pp[0], yaw: pp[1], pitch: pp[2], stand: pp[3], hp: pp[4], score: pp[5], down: pp[6], x: pp[8], y: pp[9], z: pp[10], flags: pp[11], mv: pp[12] })); tl = sn.tl; tnow = sn.t; S.hp = lp.hp; }
    else { sendMove(); const ip = interp(); S.rows = ip.rows; S.pl = ip.pl; S.jr = ip.jr || [];
      { const now = performance.now(), ids = new Set(); S.herdKeep = S.herdKeep || new Map(); // far herd animals arrive only in every 4th snapshot: hold their last row
        for (const r of S.rows) { ids.add(r[0]); if (r[8] & 8) S.herdKeep.set(r[0], [r, now]); } for (const [id, [r, at]] of S.herdKeep) { if (ids.has(id)) continue; if (now - at > 2600) S.herdKeep.delete(id); else S.rows.push(r); } } const ls = S.snaps[S.snaps.length - 1]; if (ls) { tl = ls.s.tl; tnow = ls.s.t + (performance.now() - ls.at) / 1000; if (ls.s.g) { if (ls.s.g.join() !== S.goals.join()) { S.goals = ls.s.g; updObj(); } } const mine = ls.s.p.find(p => p[0] === S.me); if (mine) { S.hp = mine[4]; } } }
    if (!S) return;
    { const J = (S.jr || []).find(r => r[8] === S.me || r[9] === S.me) || null; const was = S.myJ; S.myJ = J; S.seat = J ? (J[8] === S.me ? 0 : 1) : null;
      if (J) { const jo = { x: J[1], z: J[3], h: J[4] }; if (!was || was[0] !== J[0]) { S.yaw = J[4]; S.jh = J[4]; S.scoped = false; S.crouch = false; S.sprint = false; updScope(); } S.yaw += SIM.angDiff(J[4], S.jh); S.jh = J[4];
        if (S.net) { const [x, z] = SIM.seatPos(jo, S.seat); lp.x = x; lp.z = z; lp.y = Math.max(J[2] + SIM.JEEP.seatY, SIM.camFloor(S.T, x, z)); lp.mv = Math.abs(J[7]); lp.stand = -1; } }
      document.body.classList.toggle('driving', !!J && S.seat === 0); $('#drive').classList.toggle('hidden', !(J && S.seat === 0)); if (!J) { S.gas = S.brake = false; } }
    if (S.myJ) AU.engine(Math.min(1, Math.abs(S.myJ[7]) / SIM.JEEP.maxV * .8 + (S.drvIn && S.drvIn.th ? .2 : 0))); else if (S.engOn) AU.engine(null); S.engOn = !!S.myJ;
    WR.syncJeeps(S.jr, dt, S.myJ && S.seat === 0 && S.drvIn ? { id: S.myJ[0], st: S.drvIn.st } : null);
    WR.syncDinos(S.rows, dt, S.t); if (S.mode !== 'solo' || S.cam3 || S.wasCam3) WR.syncPlayers(S.pl.map(p => Object.assign({ name: p.id === S.me ? '' : pname(p.id), color: PCOL[Math.max(0, S.players.findIndex(q => q.id === p.id)) % 4] }, p)), S.cam3 ? null : S.me, rdt); S.wasCam3 = !!S.cam3;
    // tension music + footsteps
    let ten = 0; for (const r of S.rows) { if (r[6] === 3 || r[6] === 4 || r[6] === 7) ten = Math.max(ten, r[8] & 2 ? 1 : .8); if (r[8] & 2 && r[6] !== 5) ten = Math.max(ten, .6); if (r[6] === 9) ten = Math.max(ten, .45); } AU.tension += (ten - AU.tension) * Math.min(1, rdt * .8);
    S.stepT -= rdt * Math.max(.3, (lp.mv || 0) / 2.2); if (lp.mv > .5 && S.stepT <= 0) { S.stepT = .42; AU.step(lp.crouch ? .35 : (lp.sprint ? 1.4 : .8), S.T.h(lp.x, lp.z) < SIM.WATER); }
    S.dstepT = (S.dstepT || 0) - rdt; if (S.dstepT <= 0) { S.dstepT = .45; for (const r of S.rows) { const sp = D.SPECIES[SIM.SP_IDS[r[1]]]; if (sp.H * r[9] > 2.8 && r[10] > .5) { const d = Math.hypot(r[2] - lp.x, r[4] - lp.z); AU.thud(d); if (d < 60) WR.dust([r[2], r[3] + .1, r[4]]); break; } } }
    // camera
    const sw = swayOff(); let shx = 0, shy = 0; if (S.shake > 0) { S.shake -= rdt; shx = (Math.random() - .5) * S.shake * .04; shy = (Math.random() - .5) * S.shake * .04; }
    const bob = lp.mv > .3 && !S.scoped ? Math.sin(S.t * (lp.sprint ? 13 : 9)) * Math.min(.05, lp.mv * .008) : 0; S.eyeOff += ((S.down ? -1.2 : 0) - S.eyeOff) * Math.min(1, rdt * 6);
    S.eyeY = S.eyeY == null || lp.y > S.eyeY ? lp.y : S.eyeY + (lp.y - S.eyeY) * Math.min(1, rdt * 12); // rise at once, ease only when dropping
    const camY = lp.stand >= 0 ? S.eyeY + S.eyeOff + bob : Math.max(S.eyeY + S.eyeOff + bob, SIM.camFloor(S.T, lp.x, lp.z)); // never inside / under the ground or water
    if (S.myJ && S.chase && !S.scoped) { // third-person chase cam: pulled in instantly when something is in the way, eases back out
      const J = S.myJ, want = Math.min(7.5, (S.chD == null ? 7.5 : S.chD) + rdt * 5); const c = SIM.chaseCam(S.T, { x: J[1], y: J[2], z: J[3] }, S.yaw, S.pitch, want); S.chD = Math.max(1, c.dist); S.cam3 = c;
      WR.setView(c, S.yaw + shx, S.pitch * .6 - .16 + S.recoil + shy, Math.min(80, curFov() + 8)); }
    else { S.cam3 = null; WR.setView({ x: lp.x, y: camY, z: lp.z }, S.yaw + sw[0] + shx, S.pitch + sw[1] + S.recoil + shy, curFov()); }
    const w = S.loadout[S.cur]; WR.updateViewModel(rdt, S.t, !(S.scoped && w.W.zoom >= 2.2) && !S.down && !(S.myJ && S.seat === 0) && !S.cam3, w.reloadT > 0 ? 1 - w.reloadT / (w.relTot || 1) : 0, { speed: lp.mv, sprint: lp.sprint, crouch: lp.crouch }, S.scoped && w.W.zoom < 2.2); WR.updateFx(dt); WR.render();
    // HUD
    const left = tl > 0 ? Math.max(0, tl - tnow) : 0; S.timeLeft = left; const tEl = $('#hTimer'); tEl.classList.toggle('hidden', !(tl > 0)); // only versus races show a clock
    if (tl > 0) tEl.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`; tEl.classList.toggle('low', tl > 0 && left < 20);
    $('#hpFill').style.width = Math.max(0, S.hp) + '%'; $('#hpTxt').textContent = Math.max(0, Math.round(S.hp)); $('#hpFill').className = S.hp < 30 ? 'low' : '';
    $('#staFill').style.width = lp.sta + '%'; $('#bSprint').classList.toggle('on', !!S.sprint); $('#bCrouch').classList.toggle('on', !!S.crouch);
    S.cbT = (S.cbT || 0) - raw; if (S.cbT <= 0) { S.cbT = .25; const ns = S.match ? S.match.nearStand(S.me) : nearStandLocal(); const cb = $('#bClimb'); const inSt = lp.stand >= 0; cb.classList.toggle('hidden', (!inSt && ns < 0) || !!S.myJ);
      { const bj = $('#bJeep'), bs = $('#bSeat'); let near = false; if (!S.myJ && !inSt) for (const r of S.jr || []) if (r[10] > 0 && (r[8] < 0 || r[9] < 0) && Math.hypot(r[1] - lp.x, r[3] - lp.z) < SIM.JEEP.enterR) near = true;
        bj.classList.toggle('hidden', !S.myJ && !near); bj.textContent = S.myJ ? 'Exit jeep' : 'Enter jeep'; bs.classList.toggle('hidden', !(S.myJ && (S.seat === 0 ? S.myJ[9] < 0 : S.myJ[8] < 0))); const bc = $('#bCam'); bc.classList.toggle('hidden', !S.myJ); bc.textContent = S.chase ? '👁 Cockpit' : '🎥 3rd person'; bs.textContent = S.seat === 0 ? 'Gunner seat' : 'Drive';
        if (S.myJ) $('#hStance').textContent = (S.seat === 0 ? 'DRIVING' : 'GUNNER SEAT') + ` · ${Math.round(Math.abs(S.myJ[7]) * 3.6)} km/h · jeep ${Math.max(0, Math.round(S.myJ[10] / SIM.JEEP.hp * 100))}%`; } cb.textContent = inSt ? 'Climb down' : 'Climb stand';
      if (!S.myJ) $('#hStance').textContent = inSt ? 'IN STAND' : (lp.hide ? 'IN HIDE · concealed' : (S.crouch ? 'CROUCHED · quiet' : (lp.sprint ? 'SPRINTING · loud' : ''))); }
    if (S.hp > 0 && S.hp < 30) { S.beatT -= rdt; if (S.beatT <= 0) { S.beatT = 1; AU.heartbeat(); } }
    const rb = $('#reloadBar'); if (w.reloadT > 0) { rb.classList.remove('hidden'); rb.firstChild.style.width = (100 * (1 - w.reloadT / w.relTot)) + '%'; } else rb.classList.add('hidden');
    if (S.scoped) $('#zoomTxt').textContent = zoomX().toFixed(1) + 'x';
    const boss = S.rows.find(r => r[8] & 2 && r[6] !== 5), bb = $('#hBoss'); if (boss) { bb.classList.remove('hidden'); bb.querySelector('i').style.width = boss[7] + '%'; bb.querySelector('.bn').textContent = (S.hunt.boss ? S.hunt.boss.name : 'Boss') + (boss[8] & 4 ? ' — ENRAGED' : ''); bb.classList.toggle('rage', !!(boss[8] & 4)); } else bb.classList.add('hidden');
    if ((S.frameN = (S.frameN || 0) + 1) % 3 === 0) { drawRadar(); updBoard(); }
    if (S.scoped) { const sc = $('#scopeRange'); if (sc && S.frameN % 6 === 0) { const d = aimDir(), o = eye(); const r = S.match ? S.match.trace(o, d, 600) : { t: Math.min(SIM.rayTerrain(S.T, o, d, 600), SIM.rayObs(S.T, o, d, 600)) }; sc.textContent = r.t < 600 ? Math.round(r.t) + ' m' : '---'; } }
  }
  function nearStandLocal() { const lp = S.lp; let bi = -1, bd = 4.2; S.T.stands.forEach((st, i) => { const d = Math.hypot(st.x - lp.x, st.z - lp.z); if (d < bd) { bd = d; bi = i; } }); return bi; }
  G.start = start; G.stop = stop; G.act = act; G.turn = turn; G.fireOnce = () => { if (S) { S.fireEdge = true; S.fireEdgeT = S.t; tryFire(); } }; G.updScope = () => S && updScope();
  G.perf = () => S && S.perf.n ? { frames: S.perf.n, avgMs: +(S.perf.sum / S.perf.n * 1000).toFixed(1) } : null;
  G.startLoop = () => { last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); };
  window.PS_GAME = G;
})();
