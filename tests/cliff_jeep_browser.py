# Browser run at 844x390 (phone landscape): walk into a cliff and screenshot it; drive a jeep; look at a big herd.
# usage: python3 tests/cliff_jeep_browser.py <release.html> <out-prefix> [quality] [--cliff-only]
import sys, time, json
from playwright.sync_api import sync_playwright
html, pre = sys.argv[1], sys.argv[2]; q = sys.argv[3] if len(sys.argv) > 3 and not sys.argv[3].startswith('--') else 'low'; cliff_only = '--cliff-only' in sys.argv
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
FIND = """(() => { const S = PS_GAME.S, T = S.T, c = T.camp; let best = null;
  for (let r = 25; r < 220 && !best; r += 3) for (let a = 0; a < 64; a++) { const x = c.x + Math.cos(a / 64 * 6.283) * r, z = c.z + Math.sin(a / 64 * 6.283) * r; if (T.slope(x, z) < 1.5 || T.h(x, z) < PS_SIM.WATER + 3) continue;
    const gx = T.h(x + .5, z) - T.h(x - .5, z), gz = T.h(x, z + .5) - T.h(x, z - .5), gl = Math.hypot(gx, gz) || 1; const ux = -gx / gl, uz = -gz / gl; const sx = x + ux * 5, sz = z + uz * 5; if (T.h(sx, sz) < PS_SIM.WATER + .3 || T.slope(sx, sz) > .5) continue;
    best = { x, z, sx, sz, yaw: Math.atan2(z - sz, x - sx), rise: +(T.h(x, z) - T.h(sx, sz)).toFixed(1) }; break; }
  if (!best) return null; const p = S.lp; p.x = best.sx; p.z = best.sz; p.safe = null; S.match.placeEye(p); S.yaw = best.yaw; S.pitch = .05; S.eyeY = null; return best; })()"""
CAM = """(() => { const S = PS_GAME.S, T = S.T, p = S.lp, c = PS_WORLD.camera.position, st = PS_WORLD.QP[PS_WORLD.quality()].tStep[0], HF = 512;
  const vis = (x, z) => { const fx = (x + HF) / st, fz = (z + HF) / st, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = (a, b) => T.h(-HF + a * st, -HF + b * st), A = H(i, j), B = H(i + 1, j), C = H(i, j + 1), D = H(i + 1, j + 1); return u + v < 1 ? A + (B - A) * u + (C - A) * v : D + (C - D) * (1 - u) + (B - D) * (1 - v); };
  let ring = 1e9; for (let k = 0; k < 12; k++) ring = Math.min(ring, c.y - vis(c.x + Math.cos(k * .52) * .22, c.z + Math.sin(k * .52) * .22));
  return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), cam_y: +c.y.toFixed(2), collision_ground: +T.h(c.x, c.z).toFixed(2), drawn_ground: +vis(c.x, c.z).toFixed(2), cam_above_drawn: +(c.y - vis(c.x, c.z)).toFixed(2), near_plane_clear: +ring.toFixed(2), lod_step: st }; })()"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=1, has_touch=True, is_mobile=True)
    errs = []; pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + html); time.sleep(2.5)
    pg.evaluate(f"(() => {{ const s = __ps.save; s.settings.quality = '{q}'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('{q}'); document.querySelector('#modal') && document.querySelector('#modal').classList.add('hidden'); }})()")
    pg.evaluate("(() => { document.querySelectorAll('.screen').forEach(e => e.classList.add('hidden')); const tb = document.querySelector('#topbar'); if (tb) tb.style.display = 'none'; __ps.G.start({ hunt: 'f1', mode: 'solo', save: __ps.save, seed: 777001, onEnd: () => {} }); })()"); time.sleep(4)
    out = {'quality': q}
    out['cliff'] = pg.evaluate(FIND); time.sleep(1.5)
    pg.evaluate("PS_GAME.botMove = { f: 1, r: 0 }"); samples = []
    for i in range(10): time.sleep(.5); samples.append(pg.evaluate(CAM))
    pg.evaluate("PS_GAME.botMove = { f: 1, r: .15 }"); time.sleep(1.5)
    pg.screenshot(path=pre + '_cliff.png'); pg.evaluate("PS_GAME.botMove = null")
    out['walk_into_cliff'] = samples[-3:]; out['cam_min_above_drawn_terrain'] = min(s['cam_above_drawn'] for s in samples); out['near_plane_min'] = min(s['near_plane_clear'] for s in samples)
    if not cliff_only:
        # jeep: walk up to the nearest camp jeep, get in, drive
        out['jeep'] = pg.evaluate("""(() => { const S = PS_GAME.S, m = S.match, p = S.lp; const j = m.jeeps.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
          p.x = m.T.camp.x; p.z = m.T.camp.z; const k = m.jeeps.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; p.x = k.x + Math.cos(k.h + 1.57) * 2.5; p.z = k.z + Math.sin(k.h + 1.57) * 2.5; m.placeEye(p); S.yaw = Math.atan2(k.z - p.z, k.x - p.x); S.pitch = -.2; S.eyeY = null; return { id: k.id, x: k.x, z: k.z }; })()""")
        time.sleep(1.2); out['jeep_button'] = pg.evaluate("!document.querySelector('#bJeep').classList.contains('hidden') && document.querySelector('#bJeep').textContent")
        pg.screenshot(path=pre + '_jeep_parked.png')
        pg.tap('#bJeep'); time.sleep(.8); out['in_jeep'] = pg.evaluate("(() => { const p = PS_GAME.S.lp; return { veh: p.veh, seat: p.seat, drive_ui: !document.querySelector('#drive').classList.contains('hidden') }; })()")
        pg.evaluate("PS_GAME.botDrive = { th: 1, st: .25 }"); time.sleep(3.5); pg.screenshot(path=pre + '_jeep_driving.png')
        pg.evaluate("PS_GAME.botDrive = { th: 1, st: -.1 }"); time.sleep(2.5); out['driving'] = pg.evaluate("(() => { const S = PS_GAME.S, j = S.match.jeepOf(S.lp); return { v: +j.v.toFixed(1), x: +j.x.toFixed(1), z: +j.z.toFixed(1), hp: Math.round(j.hp), stance: document.querySelector('#hStance').textContent }; })()")
        pg.evaluate("PS_GAME.botDrive = { th: -1, st: 0 }"); time.sleep(2.0); pg.evaluate("PS_GAME.botDrive = null")
        pg.tap('#bJeep'); time.sleep(.6)
        pg.evaluate("""(() => { const S = PS_GAME.S, m = S.match, p = S.lp; const j = m.jeeps.find(q => q.id === %d); const a = j.h + 2.2; p.x = j.x + Math.cos(a) * 7; p.z = j.z + Math.sin(a) * 7; m.placeEye(p); S.yaw = Math.atan2(j.z - p.z, j.x - p.x); S.pitch = -.12; S.eyeY = null; })()""" % out['jeep']['id'])
        time.sleep(1.2); pg.screenshot(path=pre + '_jeep_outside.png')
        # big herd
        out['herd'] = pg.evaluate("""(() => { const S = PS_GAME.S, m = S.match, p = S.lp; const H = m.herds.slice().sort((a, b) => b.n - a.n)[0]; let best = null;
          for (let a = 0; a < 32; a++) { const x = H.x + Math.cos(a * .196) * (H.spread + 26), z = H.z + Math.sin(a * .196) * (H.spread + 26); if (m.T.h(x, z) < PS_SIM.WATER + .3 || m.T.slope(x, z) > .6) continue;
            let blk = 0; for (let k = 1; k < 20; k++) { const f = k / 20, qx = x + (H.x - x) * f, qz = z + (H.z - z) * f; for (const o of m.T.near(qx, qz) || []) if (Math.hypot(o.x - qx, o.z - qz) < o.r + 1.5) blk++; if (m.T.h(qx, qz) > m.T.h(x, z) + 1.2 + (m.T.h(H.x, H.z) - m.T.h(x, z)) * f) blk += 3; }
            const sc = blk - m.T.h(x, z) * .05; if (!best || sc < best[2]) best = [x, z, sc]; }
          p.x = best[0]; p.z = best[1]; m.placeEye(p); S.yaw = Math.atan2(H.z - p.z, H.x - p.x); S.pitch = -.1; S.eyeY = null; return { sp: H.sp, n: H.n, spread: +H.spread.toFixed(1) }; })()""")
        time.sleep(2.0); pg.screenshot(path=pre + '_herd.png'); out['herd_stats'] = pg.evaluate("PS_WORLD.herdStats")
        pg.evaluate("(() => { const S = PS_GAME.S, m = S.match, H = m.herds.slice().sort((a, b) => b.n - a.n)[0]; m.alarm(H.x, H.z, 60, S.me); })()"); time.sleep(2.0); pg.screenshot(path=pre + '_stampede.png')
    out['perf'] = pg.evaluate("PS_GAME.perf && PS_GAME.perf()"); out['info'] = pg.evaluate("(() => { const i = PS_WORLD.renderer.info.render; return { calls: i.calls, tris: i.triangles }; })()")
    out['errors'] = errs[:8]; print(json.dumps(out, indent=1)); b.close()
