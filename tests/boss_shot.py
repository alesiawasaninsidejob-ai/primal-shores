import time
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for (w, h, n) in [(844, 390, 'landscape'), (390, 844, 'portrait')]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg.goto('file:///workspace/dino-game/release/primal-shores.html'); time.sleep(2)
        pg.evaluate("document.querySelector('#modal').classList.add('hidden')")
        pg.add_script_tag(path='/workspace/dino-game/tests/autoaim.js')
        pg.evaluate("__ps.startSolo('a8')"); time.sleep(1)
        pg.evaluate("""(() => { const m = __ps.G.S.match; m.dinos.forEach(d => { if (!d.boss) { d.st = 'dead'; d.hp = 0; } }); m.bossT = .1; m.players[1].hp = 1e6; })()""")
        time.sleep(2.5)
        pg.evaluate("""(() => { __ps.G.autoAim = (S) => { const bd = S.rows.find(r => r[8] & 2); if (!bd) return; S.rows = [bd]; window.__autoAim(S); S.firing = false; S.zoomF = .25; S.pitch -= 0.004; }; })()""")
        time.sleep(1.5); pg.screenshot(path=f'/workspace/dino-game/screenshots/boss_scope_{n}.png')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { const bd = S.rows.find(r => r[8] & 2); if (!bd) return; S.rows = [bd]; window.__autoAim(S); S.firing = false; S.zoomF = .25; }; })()")
        pg.locator('[data-act=xray]').tap(); time.sleep(1.2); pg.screenshot(path=f'/workspace/dino-game/screenshots/boss_xray_{n}.png')
        pg.close()
    b.close()
