# Renders every species up close inside a real hunt scene (visual review of the procedural skinned models).
# usage: python3 tests/gallery.py [quality] [outdir]
import time, os, sys
from playwright.sync_api import sync_playwright
Q = sys.argv[1] if len(sys.argv) > 1 else 'high'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/workspace/dino-game/screenshots/gallery'; os.makedirs(OUT, exist_ok=True)
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=1)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file:///workspace/dino-game/release/primal-shores.html'); time.sleep(2)
    pg.evaluate(f"(() => {{ const s = __ps.save; s.settings.quality = '{Q}'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('{Q}'); document.querySelector('#modal').classList.add('hidden'); }})()")
    sp = pg.evaluate("Object.keys(PS_DATA.SPECIES)")
    groups = [sp[i:i + 3] for i in range(0, len(sp), 3)]
    for gi, g in enumerate(groups):
        pg.evaluate("__ps.startSolo('f1')"); time.sleep(1.5)
        pg.evaluate("""(list) => { const S = __ps.G.S, m = S.match, lp = S.lp, T = m.T; m.dinos = [];
          const big = Math.max(...list.map(s => PS_DATA.SPECIES[s].H)); const dist = 9 + big * 4.2;
          // find a dry open spot with room for the line-up
          let best = null; for (let k = 0; k < 400 && !best; k++) { const a = k * 2.4, r = 30 + k * .8, x = Math.cos(a) * r, z = Math.sin(a) * r, yaw = a + 1.7; let ok = T.h(x, z) > SIM_W + 1;
            for (let i = -1; i <= 1 && ok; i++) for (let j = 1; j <= 4; j++) { const aa = yaw + i * .35, px = x + Math.cos(aa) * dist * j / 3, pz = z + Math.sin(aa) * dist * j / 3; if (T.h(px, pz) < SIM_W + .8 || Math.abs(T.h(px, pz) - T.h(x, z)) > 4 + big) { ok = false; break; } }
            if (ok) best = { x, z, yaw }; }
          best = best || { x: 20, z: 20, yaw: .6 }; lp.x = best.x; lp.z = best.z; m.placeEye(lp); S.yaw = best.yaw; S.pitch = -0.06; S.eyeY = null;
          list.forEach((s, i) => { const a = S.yaw + (i - (list.length - 1) / 2) * (0.36 + 0.02 * big / 3), x = lp.x + Math.cos(a) * dist, z = lp.z + Math.sin(a) * dist; const d = m.spawn(s, { at: [x, z], size: 1 }); d.h = a + Math.PI / 2 + 0.5; if (d.alt) d.alt = 6; });
          lp.hp = 1e9; m.think = function (dn, dt) { dn.v = 0; dn.st = 'walk'; }; m.perceive = function () {}; S.loadout.forEach(w => w.W.sway = 0); }""".replace('SIM_W', 'PS_SIM.WATER'), g)
        time.sleep(3); pg.screenshot(path=f'{OUT}/g{gi}_{"_".join(g)}.png')
        pg.evaluate("(() => { __ps.G.act('quit'); })()"); time.sleep(.8)
    print('errors', errs[:5]); b.close()
print('ok')
