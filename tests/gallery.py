# Renders every species up close inside a real hunt scene (for visual review of the procedural models).
import time, os
from playwright.sync_api import sync_playwright
OUT = '/workspace/dino-game/screenshots/gallery'; os.makedirs(OUT, exist_ok=True)
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': 844, 'height': 390}, device_scale_factor=1)
    pg.goto('file:///workspace/dino-game/release/primal-shores.html'); time.sleep(2)
    pg.evaluate("document.querySelector('#modal').classList.add('hidden')")
    sp = pg.evaluate("Object.keys(PS_DATA.SPECIES)")
    groups = [sp[i:i + 3] for i in range(0, len(sp), 3)]
    for gi, g in enumerate(groups):
        pg.evaluate("__ps.startSolo('f1')"); time.sleep(1.2)
        pg.evaluate("""(list) => { const S = __ps.G.S, m = S.match, st = S.T.stands[0]; m.dinos = []; S.stand = 0;
          const big = Math.max(...list.map(s => PS_DATA.SPECIES[s].H)); const dist = 14 + big * 5; S.yaw = 0.6; S.pitch = -0.12;
          list.forEach((s, i) => { const a = S.yaw + (i - (list.length - 1) / 2) * (0.32 + 0.02 * big / 3), x = st.x + Math.cos(a) * dist, z = st.z + Math.sin(a) * dist; const d = m.spawn(s, { at: [x, z], size: 1 }); d.h = a + Math.PI / 2 + 0.5; d.timer = 999; d.mode = 'walk'; d.beh = 'x'; if (d.alt) d.alt = 6; });
          m.players[1].hp = 1e9; m.think = function (dn, dt) { dn.v = 0; dn.st = 'walk'; }; S.loadout.forEach(w => w.W.sway = 0); }""", g)
        time.sleep(1.2); pg.evaluate("(() => { __ps.G.S.paused = true; })()"); time.sleep(.3)
        pg.screenshot(path=f'{OUT}/g{gi}_{"_".join(g)}.png')
        pg.evaluate("(() => { __ps.G.S.paused = false; __ps.G.act('quit'); })()"); time.sleep(.8)
    b.close()
print('ok')
