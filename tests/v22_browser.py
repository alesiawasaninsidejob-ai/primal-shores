# v2.2 browser run at 844x390: 3rd-person chase cam at speed, a ram hit, wound decals + health bar, gunner aiming in both views.
# usage: python3 tests/v22_browser.py <release.html> <out-prefix> [quality]
import sys, time, json
from playwright.sync_api import sync_playwright
html, pre = sys.argv[1], sys.argv[2]; q = sys.argv[3] if len(sys.argv) > 3 else 'low'
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
CAMCHK = """(() => { const S = PS_GAME.S, T = S.T, c = PS_WORLD.camera.position; let hit = null; for (const o of T.near(c.x, c.z) || []) if ((o.t === 0 || o.t === 1) && Math.hypot(c.x - o.x, c.z - o.z) < o.r && c.y < o.y + (o.t === 1 ? PS_SIM.rockTop(o) : o.ht)) hit = o.t;
  const st = PS_WORLD.QP[PS_WORLD.quality()].tStep[0], HF = 512, vis = (x, z) => { const fx = (x + HF) / st, fz = (z + HF) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = (a, b) => T.h(-HF + a * st, -HF + b * st), A = H(i, j), B = H(i + 1, j), C = H(i, j + 1), D = H(i + 1, j + 1); return u + v < 1 ? A + (B - A) * u + (C - A) * v : D + (C - D) * (1 - u) + (B - D) * (1 - v); };
  const J = S.myJ; return { above_drawn: +(c.y - vis(c.x, c.z)).toFixed(2), in_obstacle: hit, chase: !!S.cam3, dist: S.cam3 ? +S.cam3.dist.toFixed(2) : 0, kmh: J ? Math.round(Math.abs(J[7]) * 3.6) : 0 }; })()"""
# freeze a dino of species sp at distance d straight ahead of (x,z,h)
PLACE = """((a) => { const S = PS_GAME.S, m = S.match, T = S.T; let dn = m.dinos.find(d => d.sp === a.sp && d.st !== 'dead' && d.herd == null) || m.dinos.find(d => d.sp === a.sp && d.st !== 'dead');
  if (!dn) { const D = PS_DATA.SPECIES[a.sp]; dn = { id: 7000 + m.dinos.length, sp: a.sp, x: 0, z: 0, y: 0, h: 0, v: 0, st: 'graze', size: 1, kg: (D.kg[0] + D.kg[1]) / 2, hp: D.hp, maxhp: D.hp, poison: [], timer: 99, perT: 99, aware: 0, alt: 0 }; m.dinos.push(dn); }
  dn.x = a.x + Math.cos(a.h) * a.d; dn.z = a.z + Math.sin(a.h) * a.d; dn.y = T.h(dn.x, dn.z); dn.h = a.h + 1.57; dn.v = 0; dn.stagger = 1e4; dn.hp = dn.maxhp; dn.size = 1; return { id: dn.id, sp: dn.sp, kg: dn.kg, hp: dn.hp }; })"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True, is_mobile=True)
    errs = []; pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + html); time.sleep(2.5)
    pg.evaluate(f"(() => {{ const s = __ps.save; s.settings.quality = '{q}'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('{q}'); document.querySelector('#modal') && document.querySelector('#modal').classList.add('hidden'); }})()")
    pg.evaluate("(() => { document.querySelectorAll('.screen').forEach(e => e.classList.add('hidden')); const tb = document.querySelector('#topbar'); if (tb) tb.style.display = 'none'; __ps.G.start({ hunt: 'f1', mode: 'solo', save: __ps.save, seed: 777001, onEnd: () => {} }); })()"); time.sleep(4)
    out = {}
    # find a long clear straight run for the jeep, put the camp jeep at its start
    out['run'] = pg.evaluate("""(() => { const S = PS_GAME.S, m = S.match, T = S.T, c = T.camp, J = PS_SIM.JEEP; let best = null;
      for (let r = 20; r < 300 && !best; r += 6) for (let a = 0; a < 48 && !best; a++) { const x = c.x + Math.cos(a * .1309) * r, z = c.z + Math.sin(a * .1309) * r; for (let hh = 0; hh < 8 && !best; hh++) { const h = hh * .785; let ok = true;
        for (let t = 0; t <= 230 && ok; t += 2) { const px = x + Math.cos(h) * t, pz = z + Math.sin(h) * t; if (PS_SIM.jeepFree(T, px, pz, h, px, pz) !== true || T.slope(px, pz) > .35 || T.h(px, pz) < PS_SIM.WATER + .6) ok = false; } if (ok) best = { x, z, h }; } }
      if (!best) return null; m.dinos.forEach(d => { if (d.herd == null && Math.hypot(d.x - best.x, d.z - best.z) < 260) { } }); const j = m.jeeps[0]; Object.assign(j, { x: best.x, z: best.z, h: best.h, v: 0 }); PS_SIM.jeepPose(T, j);
      const p = S.lp; p.x = j.x + Math.cos(j.h + 1.57) * 2.4; p.z = j.z + Math.sin(j.h + 1.57) * 2.4; m.placeEye(p); S.eyeY = null; window.__run = best; return best; })()""")
    time.sleep(1); pg.tap('#bJeep'); time.sleep(.8)
    out['cam_button'] = pg.evaluate("(() => { const b = document.querySelector('#bCam'), r = b.getBoundingClientRect(); return { visible: !b.classList.contains('hidden'), text: b.textContent, inView: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth }; })()")
    pg.tap('#bCam'); time.sleep(.5); pg.screenshot(path=pre + '_chase_parked.png')
    # floor it along the run with a little weave, hold the view on the heading
    pg.evaluate("PS_GAME.botDrive = { th: 1, st: 0 }"); cams = []; vmax = 0
    for i in range(36):
        time.sleep(.25); c = pg.evaluate(CAMCHK); cams.append(c); vmax = max(vmax, c['kmh'])
        if c['kmh'] >= 95: break
    pg.evaluate("(() => { const j = PS_GAME.S.match.jeepOf(PS_GAME.S.lp); j.v = PS_SIM.JEEP.maxV; })()"); pg.evaluate("PS_GAME.botDrive = { th: 1, st: .12 }"); time.sleep(.6); pg.screenshot(path=pre + '_chase_speed.png'); c = pg.evaluate(CAMCHK); cams.append(c); vmax = max(vmax, c['kmh'])
    out['chase_speed'] = c; out['top_kmh_seen'] = vmax; out['chase_min_above_ground'] = min(x['above_drawn'] for x in cams); out['chase_in_obstacle'] = any(x['in_obstacle'] is not None for x in cams)
    # ram: freeze a small dino straight ahead, hit it at ~60 km/h
    pg.evaluate("PS_GAME.botDrive = { th: 0, st: 0 }"); pg.evaluate("(() => { const j = PS_GAME.S.match.jeepOf(PS_GAME.S.lp); j.v = 0; const r = window.__run; Object.assign(j, { x: r.x, z: r.z, h: r.h }); PS_SIM.jeepPose(PS_GAME.S.T, j); })()"); time.sleep(.6)
    out['ram_target'] = pg.evaluate("(" + PLACE + ")({ sp: 'galli', x: window.__run.x, z: window.__run.z, h: window.__run.h, d: 14 })")
    pg.evaluate("PS_GAME.botDrive = { th: 1, st: 0 }; (() => { const j = PS_GAME.S.match.jeepOf(PS_GAME.S.lp); j.v = 16.7; })()")
    shot = False
    for i in range(120):
        r = pg.evaluate("(() => { const m = PS_GAME.S.match, dn = m.dinos.find(d => d.id === %d), j = m.jeepOf(PS_GAME.S.lp); if (!dn.ramT) j.v = Math.max(j.v, 16.7); return { rammed: !!dn.ramT, st: dn.st, hp: Math.round(dn.hp), jv: +(j.v * 3.6).toFixed(0), jhp: Math.round(j.hp), d: +Math.hypot(dn.x - j.x, dn.z - j.z).toFixed(1) }; })()" % out['ram_target']['id'])
        if r['rammed'] and not shot: time.sleep(.12); pg.screenshot(path=pre + '_ram_hit.png'); shot = True; out['ram'] = r; break
        time.sleep(.04)
    time.sleep(.6); out['ram_after'] = pg.evaluate("(() => { const m = PS_GAME.S.match, dn = m.dinos.find(d => d.id === %d); return { st: dn.st, hp: Math.round(dn.hp), cash: PS_GAME.S.lp.cash, msgs: [...document.querySelectorAll('#msgs div, .msg')].map(e => e.textContent).slice(-3) }; })()" % out['ram_target']['id'])
    pg.screenshot(path=pre + '_ram_after.png')
    # big one: ram a trike at speed, the jeep stops and takes damage
    pg.evaluate("PS_GAME.botDrive = { th: 0, st: 0 }; (() => { const S = PS_GAME.S, j = S.match.jeepOf(S.lp); j.v = 0; const r = window.__run; Object.assign(j, { x: r.x, z: r.z, h: r.h }); PS_SIM.jeepPose(S.T, j); })()"); time.sleep(.5)
    tr = pg.evaluate("(" + PLACE + ")({ sp: 'trike', x: window.__run.x, z: window.__run.z, h: window.__run.h, d: 16 })")
    pg.evaluate("PS_GAME.botDrive = { th: 1, st: 0 }")
    for i in range(150):
        r = pg.evaluate("(() => { const m = PS_GAME.S.match, dn = m.dinos.find(d => d.id === %d), j = m.jeepOf(PS_GAME.S.lp); if (!dn.ramT) j.v = Math.max(j.v, 24); return { rammed: !!dn.ramT, hp: Math.round(dn.hp), maxhp: dn.maxhp, jv: +(j.v * 3.6).toFixed(0), jhp: Math.round(j.hp) }; })()" % tr['id'])
        if r['rammed']: time.sleep(.15); pg.screenshot(path=pre + '_ram_trike.png'); out['ram_trike'] = r; break
        time.sleep(.04)
    pg.evaluate("PS_GAME.botDrive = null")
    # gunner seat, chase view: aim the chase camera at a frozen stego and fire; then the same from the cockpit view
    pg.evaluate("(() => { const S = PS_GAME.S, j = S.match.jeepOf(S.lp); j.v = 0; })()"); time.sleep(.4); pg.tap('#bSeat'); time.sleep(.5)
    st = pg.evaluate("(" + PLACE + ")({ sp: 'stego', x: window.__run.x + Math.cos(window.__run.h + 1.2) * 0, z: window.__run.z, h: window.__run.h + .9, d: 26 })")
    pg.evaluate("(() => { const S = PS_GAME.S, j = S.match.jeepOf(S.lp); Object.assign(j, { x: window.__run.x, z: window.__run.z, h: window.__run.h, v: 0 }); PS_SIM.jeepPose(S.T, j); })()"); time.sleep(.4)
    AIM = """((id) => { const S = PS_GAME.S, dn = S.match.dinos.find(d => d.id === id), b = PS_SIM.body(dn.sp, dn.size); for (let k = 0; k < 6; k++) { const c = S.cam3 || S.lp; const cy = S.cam3 ? c.y : c.y; const tx = dn.x, ty = dn.y + b.H * 1.05, tz = dn.z; const dx = tx - c.x, dz = tz - c.z, dy = ty - cy; S.yaw = Math.atan2(dz, dx); const lp = Math.atan2(dy, Math.hypot(dx, dz)); S.pitch = S.cam3 ? (lp + .16) / .6 : lp; S.recoil = 0; } return { seat: S.seat, chase: !!S.cam3 }; })"""
    def fire_at(tag):
        for k in range(4): pg.evaluate("(" + AIM + ")(%d)" % st['id']); time.sleep(.25)
        h0 = pg.evaluate("PS_GAME.S.match.dinos.find(d => d.id === %d).hp" % st['id'])
        pg.locator('#fireBtn').tap(); time.sleep(.5)
        h1 = pg.evaluate("PS_GAME.S.match.dinos.find(d => d.id === %d).hp" % st['id']); return { 'view': tag, 'hp_before': round(h0), 'hp_after': round(h1), 'hit': h1 < h0, 'state': pg.evaluate("(" + AIM + ")(%d)" % st['id']) }
    time.sleep(1.5); g1 = fire_at('chase'); pg.screenshot(path=pre + '_gunner_chase.png'); time.sleep(1.4)
    pg.tap('#bCam'); time.sleep(.6); g2 = fire_at('cockpit'); time.sleep(1.4)
    out['gunner'] = [g1, g2]
    # wound decals + health bar: on foot, side-on to a fresh frozen trike, five body shots at different spots, then look at it
    pg.tap('#bJeep'); time.sleep(.8)
    wid = pg.evaluate("""(() => { const S = PS_GAME.S, m = S.match, T = S.T, D = PS_DATA.SPECIES.trike, r = window.__run; const dn = { id: 8000, sp: 'trike', x: 0, z: 0, y: 0, h: 0, v: 0, st: 'graze', size: 1, kg: 7500, hp: D.hp, maxhp: D.hp, poison: [], timer: 99, perT: 99, aware: 0, alt: 0, stagger: 1e4 };
      dn.x = r.x + Math.cos(r.h) * 120; dn.z = r.z + Math.sin(r.h) * 120; dn.y = T.h(dn.x, dn.z); dn.h = r.h + 1.57; m.dinos.push(dn); const p = S.lp; p.x = dn.x + Math.cos(dn.h + 1.57) * 12; p.z = dn.z + Math.sin(dn.h + 1.57) * 12; m.placeEye(p); S.eyeY = null; return dn.id; })()""")
    time.sleep(1)
    for k, (oy, op) in enumerate([(0, 0), (.07, .02), (-.08, -.01), (.13, .04), (-.03, .05)]):
        pg.evaluate("((id) => { const S = PS_GAME.S, dn = S.match.dinos.find(d => d.id === id), b = PS_SIM.body(dn.sp, dn.size), p = S.lp; const dx = dn.x - p.x, dz = dn.z - p.z; S.yaw = Math.atan2(dz, dx) + %f; S.pitch = Math.atan2(dn.y + b.H * .95 - p.y, Math.hypot(dx, dz)) + %f; S.recoil = 0; })(%d)" % (oy, op, wid)); time.sleep(.4)
        pg.locator('#fireBtn').tap(); time.sleep(1.4)
    pg.evaluate("((id) => { const S = PS_GAME.S, dn = S.match.dinos.find(d => d.id === id), b = PS_SIM.body(dn.sp, dn.size), p = S.lp; S.yaw = Math.atan2(dn.z - p.z, dn.x - p.x); S.pitch = Math.atan2(dn.y + b.H * 1.2 - p.y, 12); })(%d)" % wid); time.sleep(1.2)
    pg.screenshot(path=pre + '_wounds.png')
    out['wounds'] = pg.evaluate("((id) => { const w = PS_WORLD.views.get(id), dn = PS_GAME.S.match.dinos.find(d => d.id === id); return { sp: dn.sp, decals: (w.wounds || []).length, bar: !!(w.bar && w.bar.visible), hp_pct: Math.round(dn.hp / dn.maxhp * 100) }; })(%d)" % wid)
    pg.locator('#fireBtn').tap(); time.sleep(.08); pg.screenshot(path=pre + '_flinch.png'); out['flinch'] = pg.evaluate("((id) => { const w = PS_WORLD.views.get(id); return { peak: +(w.flinchK || 0).toFixed(2), now: +(w.flinchT || 0).toFixed(2) }; })(%d)" % wid)
    out['errors'] = errs[:5]
    b.close()
print(json.dumps(out, indent=1))
