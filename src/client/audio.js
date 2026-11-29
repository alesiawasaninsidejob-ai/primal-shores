// Procedural music & SFX with the Web Audio API (no samples).
(function () {
  'use strict';
  let ctx = null, master, music, sfx, noiseBuf, verb, verbIn;
  const A = { musicVol: .55, sfxVol: .85, on: false, mode: 'off', tension: 0, boss: false, region: 'fern' };
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination); music = ctx.createGain(); music.gain.value = A.musicVol; sfx = ctx.createGain(); sfx.gain.value = A.sfxVol;
    // simple feedback-delay "reverb"
    verbIn = ctx.createGain(); verbIn.gain.value = .25; const d1 = ctx.createDelay(1), d2 = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(); d1.delayTime.value = .113; d2.delayTime.value = .171; fb.gain.value = .45; lp.type = 'lowpass'; lp.frequency.value = 2400;
    verbIn.connect(d1); d1.connect(lp); lp.connect(d2); d2.connect(fb); fb.connect(d1); d2.connect(master);
    music.connect(master); sfx.connect(master); music.connect(verbIn);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    A.on = true; setInterval(sched, 25); setInterval(ambience, 200);
  }
  const now = () => ctx.currentTime;
  function env(g, t, a, peak, dcy, sus, rel, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * sus), t + a + dcy); g.gain.setValueAtTime(Math.max(.0001, peak * sus), t + dur); g.gain.exponentialRampToValueAtTime(.0001, t + dur + rel); }
  function osc(type, f, t, dur, peak, dest, o) { o = o || {}; const s = ctx.createOscillator(), g = ctx.createGain(); s.type = type; s.frequency.setValueAtTime(f, t); if (o.det) s.detune.value = o.det; if (o.slide) s.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    let node = s; if (o.lp) { const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.setValueAtTime(o.lp, t); if (o.lpEnv) f2.frequency.exponentialRampToValueAtTime(o.lpEnv, t + dur); f2.Q.value = o.q || .7; s.connect(f2); node = f2; }
    node.connect(g); g.connect(dest); env(g, t, o.a || .005, peak, o.d || .1, o.s == null ? .5 : o.s, o.r || .2, dur); s.start(t); s.stop(t + dur + (o.r || .2) + .05); return s; }
  function noise(t, dur, peak, dest, o) { o = o || {}; const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = o.rate || 1; const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f || 1000, t); if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, t + dur); f.Q.value = o.q || .8;
    const g = ctx.createGain(); s.connect(f); f.connect(g); let out = g; if (o.pan != null && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; } out.connect(dest); env(g, t, o.a || .002, peak, o.d || .05, o.s == null ? .3 : o.s, o.r || .2, dur); s.start(t, Math.random()); s.stop(t + dur + (o.r || .2) + .05); return s; }
  // ---------- MUSIC ----------
  const N = (n) => 440 * Math.pow(2, (n - 69) / 12);
  // D minor adventure: i - VI - III - VII  /  i - iv - VI - V
  const PROG = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55], [50, 53, 57], [55, 58, 62], [46, 50, 53], [45, 49, 52]];
  const MEL = [[74, 2], [76, 1], [77, 1], [76, 2], [74, 2], [70, 3], [69, 1], [72, 4], [77, 2], [76, 1], [74, 1], [72, 2], [69, 2], [70, 2], [74, 2], [73, 4], [74, 1], [77, 1], [81, 2], [79, 2], [77, 1], [76, 1], [74, 4], [72, 2], [74, 2], [70, 4], [69, 2], [67, 1], [69, 1], [73, 4], [74, 4]];
  let nextT = 0, step = 0, melI = 0, melT = 0;
  function sched() {
    if (!ctx || A.mode === 'off') return; const bpm = A.mode === 'menu' ? 84 : (A.boss ? 112 : 96); const sp = 60 / bpm / 2; // 8th notes
    if (nextT < now()) nextT = now() + .05;
    while (nextT < now() + .15) { play8(step, nextT, sp); nextT += sp; step++; }
  }
  function play8(s, t, sp) {
    const bar = Math.floor(s / 8) % PROG.length, b8 = s % 8, ch = PROG[bar];
    if (A.mode === 'menu') {
      if (b8 === 0) ch.forEach((n, i) => { osc('sawtooth', N(n), t, sp * 7.6, .045, music, { det: -7 + i * 5, lp: 900, a: .4, d: .5, s: .8, r: .6 }); osc('sawtooth', N(n + 12), t, sp * 7.6, .02, music, { det: 6, lp: 1400, a: .6, s: .8, r: .6 }); });
      osc('square', N(ch[0] - 12), t, sp * .8, b8 % 2 ? .03 : .05, music, { lp: 600, lpEnv: 200, a: .005, d: .1, s: .3, r: .08 });
      if (b8 === 0 || b8 === 4) { osc('sine', 82, t, .35, .35, music, { slide: 48, a: .002, d: .2, s: .2, r: .3 }); noise(t, .08, .06, music, { f: 300 }); }
      if (b8 === 6 && bar % 2) osc('sine', 82, t, .2, .2, music, { slide: 50, a: .002, d: .1, s: .2, r: .2 });
      if (s >= 16) { if (melT <= 0) { const [n, len] = MEL[melI % MEL.length]; melI++; melT = len; osc('triangle', N(n), t, sp * len * .95, .11, music, { a: .03, d: .2, s: .7, r: .25 }); osc('sawtooth', N(n), t, sp * len * .95, .025, music, { lp: 1800, a: .08, s: .7, r: .3 }); } melT--; }
      if (bar % 4 === 3 && b8 === 4) ch.forEach(n => osc('sawtooth', N(n + 12), t, sp * 1.5, .04, music, { lp: 2400, lpEnv: 700, a: .01, d: .15, s: .4, r: .2 }));
    } else if (A.mode === 'hunt') {
      const ten = A.tension;
      if (b8 === 0) ch.forEach((n, i) => osc('sawtooth', N(n - 12 + (i ? 12 : 0)), t, sp * 7.8, .018 + ten * .02, music, { det: -5 + i * 4, lp: 500 + ten * 700, a: 1, s: .9, r: 1 }));
      if (ten > .3) { if (b8 % 2 === 0 || A.boss) osc('sine', b8 % 4 === 0 ? 70 : 95, t, .25, .25 * ten, music, { slide: 45, a: .002, d: .12, s: .2, r: .2 });
        if (b8 % 2 === 1) osc('sawtooth', N(ch[0]), t, sp * .5, .03 * ten, music, { lp: 1200, lpEnv: 300, a: .003, d: .06, s: .2, r: .05 });
        if (A.boss && b8 === 0) ch.forEach(n => osc('sawtooth', N(n), t, sp * 3, .035, music, { lp: 2000, lpEnv: 600, a: .02, s: .5, r: .3 })); }
      if (b8 === 0 && bar % 2 === 0) osc('triangle', N(ch[2] + 12), t, sp * 6, .02, music, { a: .8, s: .8, r: 1 });
    }
  }
  function setMode(m, region) { A.mode = m; if (region) A.region = region; melI = 0; melT = 0; step = 0; }
  function setVol(mv, sv) { if (mv != null) A.musicVol = mv; if (sv != null) A.sfxVol = sv; if (music) { music.gain.value = A.musicVol; sfx.gain.value = A.sfxVol; } }
  // ---------- AMBIENCE ----------
  let windNode = null;
  function ambience() {
    if (!ctx || A.mode !== 'hunt') { if (windNode) { windNode.g.gain.setTargetAtTime(0, now(), .5); } return; }
    const t = now(), reg = A.region;
    if (!windNode) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(sfx); s.start(); windNode = { s, f, g }; }
    const wv = reg === 'frost' ? .14 : (reg === 'titan' || reg === 'ash' ? .09 : .05); windNode.g.gain.setTargetAtTime(wv * (.7 + .3 * Math.sin(t * .3)), t, 1); windNode.f.frequency.setTargetAtTime(300 + 250 * Math.sin(t * .17), t, 1);
    if ((reg === 'fern' || reg === 'marsh') && Math.random() < .12) { const f0 = 2200 + Math.random() * 2200, n = 2 + (Math.random() * 4 | 0), pan = Math.random() * 2 - 1; for (let i = 0; i < n; i++) { const tt = t + i * .09; const o = osc('sine', f0, tt, .05, .025, sfx, { slide: f0 * (1.2 + Math.random() * .3), a: .005, d: .03, s: .5, r: .03 }); } }
    if (reg === 'marsh' && Math.random() < .08) osc('square', 180 + Math.random() * 60, t, .12, .012, sfx, { lp: 500, a: .01, s: .5, r: .05 });
    if ((reg === 'fern' || reg === 'marsh') && Math.random() < .05) noise(t, 1.2, .012, sfx, { type: 'bandpass', f: 5200, q: 8, a: .3, s: .8, r: .4 });
    if (reg === 'titan' && Math.random() < .04) noise(t, 2, .05, sfx, { f: 90, a: .5, s: .8, r: 1 });
  }
  // ---------- SFX ----------
  function shot(cls, dist) { if (!ctx) return; const t = now(); const v = dist ? Math.max(.05, 1 - dist / 260) * .5 : 1;
    if (cls === 'bow') { osc('triangle', 180, t, .08, .2 * v, sfx, { slide: 90, a: .001, d: .05, s: .2, r: .1 }); noise(t, .25, .08 * v, sfx, { type: 'bandpass', f: 900, fEnd: 400, q: 1, a: .01, s: .5, r: .1 }); return; }
    const big = cls === 'sniper' ? 1 : (cls === 'shotgun' ? 1.1 : (cls === 'heavy' ? 1.2 : .6));
    noise(t, .05 * big, .9 * v, sfx, { f: 6000, fEnd: 800, a: .001, d: .04, s: .3, r: .25 * big }); osc('sine', 150, t, .1, .7 * v * big, sfx, { slide: 40, a: .001, d: .08, s: .2, r: .2 });
    noise(t + .03, .3 * big, .12 * v, verbIn, { f: 1500, a: .01, s: .4, r: .6 }); }
  function boom(dist) { if (!ctx) return; const t = now(), v = Math.max(.1, 1 - (dist || 0) / 400); noise(t, .6, .9 * v, sfx, { f: 900, fEnd: 120, a: .002, d: .3, s: .4, r: 1 }); osc('sine', 70, t, .6, .8 * v, sfx, { slide: 30, a: .002, d: .3, s: .4, r: .6 }); }
  function rocket() { if (!ctx) return; const t = now(); noise(t, .7, .35, sfx, { type: 'bandpass', f: 1200, fEnd: 400, q: 1.5, a: .02, s: .7, r: .3 }); }
  function reload(cls) { if (!ctx) return; const t = now(); [0, .25, .5].forEach((d, i) => { noise(t + d, .02, .25, sfx, { type: 'highpass', f: 2500 + i * 500, a: .001, s: .2, r: .04 }); osc('square', 900 - i * 200, t + d, .015, .05, sfx, { a: .001, s: .2, r: .02 }); }); }
  function dry() { if (!ctx) return; noise(now(), .02, .2, sfx, { type: 'highpass', f: 3000, r: .03 }); }
  function hit(weak) { if (!ctx) return; const t = now(); osc('sine', weak ? 900 : 500, t, .05, .15, sfx, { slide: weak ? 1400 : 300, a: .001, s: .3, r: .05 }); }
  function thud(dist) { if (!ctx) return; const t = now(), v = Math.max(0, 1 - dist / 120); if (v <= 0) return; osc('sine', 55, t, .12, .35 * v, sfx, { slide: 35, a: .005, s: .3, r: .2 }); }
  function roar(pitch, dist, pan) { if (!ctx) return; const t = now(), v = Math.max(.04, 1 - (dist || 0) / 300), p = pitch || 1, dur = 1.1 + .6 / p;
    const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(90 * p, t); s.frequency.linearRampToValueAtTime(150 * p, t + dur * .3); s.frequency.linearRampToValueAtTime(70 * p, t + dur);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 22 + 10 * p; lg.gain.value = 25 * p; lfo.connect(lg); lg.connect(s.frequency);
    const g = ctx.createGain(), f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 450 * Math.sqrt(p); f1.Q.value = 2; f2.type = 'bandpass'; f2.frequency.value = 1100 * Math.sqrt(p); f2.Q.value = 3;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000 * v + 400;
    s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g); g.connect(lp); let out = lp; if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan || 0)); lp.connect(pn); out = pn; } out.connect(sfx); out.connect(verbIn);
    env(g, t, .15, .9 * v, .3, .7, .4, dur); s.start(t); lfo.start(t); s.stop(t + dur + .5); lfo.stop(t + dur + .5);
    noise(t, dur, .25 * v, sfx, { type: 'bandpass', f: 600 * p, q: 1.2, a: .1, s: .6, r: .4, pan }); }
  function hurt() { if (!ctx) return; const t = now(); osc('sine', 120, t, .2, .5, sfx, { slide: 60, a: .002, s: .3, r: .2 }); noise(t, .1, .3, sfx, { f: 800, r: .1 }); }
  function heal() { if (!ctx) return; const t = now(); [0, .08, .16].forEach((d, i) => osc('sine', 600 + i * 200, t + d, .1, .12, sfx, { a: .01, s: .5, r: .15 })); }
  function power() { if (!ctx) return; const t = now(); osc('sawtooth', 200, t, .5, .1, sfx, { slide: 900, lp: 2000, a: .05, s: .5, r: .3 }); noise(t, .5, .08, sfx, { type: 'bandpass', f: 2000, fEnd: 600, q: 2, a: .05, r: .3 }); }
  function ui() { if (!ctx) return; osc('sine', 880, now(), .03, .06, sfx, { a: .001, s: .3, r: .04 }); }
  function coin() { if (!ctx) return; const t = now(); osc('square', 1318, t, .05, .04, sfx, { a: .001, s: .3, r: .05 }); osc('square', 1760, t + .06, .1, .04, sfx, { a: .001, s: .3, r: .1 }); }
  function sting(win) { if (!ctx) return; const t = now(); const seq = win ? [62, 66, 69, 74] : [62, 61, 58, 57]; seq.forEach((n, i) => { osc('sawtooth', N(n), t + i * .16, win && i === 3 ? 1.2 : .3, .07, sfx, { lp: 2400, a: .01, s: .6, r: .4 }); osc('triangle', N(n - 12), t + i * .16, .3, .08, sfx, { a: .01, r: .3 }); }); }
  function heartbeat() { if (!ctx) return; const t = now(); osc('sine', 60, t, .08, .3, sfx, { slide: 40, a: .005, s: .2, r: .1 }); osc('sine', 55, t + .2, .08, .22, sfx, { slide: 38, a: .005, s: .2, r: .1 }); }
  function footstep(k, wet) { if (!ctx) return; noise(now(), .07, .045 * (k || 1), sfx, { type: wet ? 'bandpass' : 'lowpass', f: wet ? 900 : 520, r: .06 }); }
  // jeep engine: two detuned saws through a lowpass; pitch follows speed / throttle. engine(null) switches it off
  let eng = null;
  function engine(rpm) { if (!ctx) return; const t = now();
    if (rpm == null) { if (eng) { eng.g.gain.setTargetAtTime(0, t, .15); const e = eng; setTimeout(() => { try { e.a.stop(); e.b.stop(); } catch (er) {} }, 600); eng = null; } return; }
    if (!eng) { const a = ctx.createOscillator(), b = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); a.type = 'sawtooth'; b.type = 'square'; b.detune.value = -1200; f.type = 'lowpass'; f.Q.value = 2; g.gain.value = 0;
      a.connect(f); b.connect(f); f.connect(g); g.connect(sfx); a.start(); b.start(); eng = { a, b, f, g }; }
    const hz = 38 + rpm * 70; eng.a.frequency.setTargetAtTime(hz, t, .08); eng.b.frequency.setTargetAtTime(hz, t, .08); eng.f.frequency.setTargetAtTime(260 + rpm * 900, t, .1); eng.g.gain.setTargetAtTime(.05 + rpm * .07, t, .1); }
  Object.assign(A, { engine, step: footstep, init, setMode, setVol, shot, boom, rocket, reload, dry, hit, thud, roar, hurt, heal, power, ui, coin, sting, heartbeat, ctx: () => ctx });
  window.PS_AUDIO = A;
})();
