# quick screenshot helper: python3 tests/shot.py <hunt> <w>x<h> <out.png> [quality] [js-after-start]
import sys, time, json
from playwright.sync_api import sync_playwright
hunt, size, out = sys.argv[1], sys.argv[2], sys.argv[3]; q = sys.argv[4] if len(sys.argv) > 4 else 'med'; js = sys.argv[5] if len(sys.argv) > 5 else ''
w, h = map(int, size.split('x'))
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True, is_mobile=True)
    errs = []; pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.add_init_script("localStorage.setItem('primalShores.save.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('primalShores.save.v1')||'{}'), {})))")
    pg.goto('file:///workspace/dino-game/release/primal-shores.html'); time.sleep(2.5)
    if not pg.evaluate('!!window.__ps'): print('BOOT FAIL', errs[:5]); sys.exit(1)
    pg.evaluate(f"(() => {{ const s = __ps.save; s.settings.quality = '{q}'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('{q}'); document.querySelector('#modal').classList.add('hidden'); }})()")
    if hunt != 'menu':
        pg.evaluate(f"__ps.startSolo('{hunt}')"); time.sleep(4)
        if js: pg.evaluate(js); time.sleep(3)
    pg.screenshot(path=out)
    print(pg.evaluate('window.__dbg || null'))
    print(json.dumps({'errs': errs[:8], 'perf': pg.evaluate("PS_GAME.perf && PS_GAME.perf()"), 'info': pg.evaluate("(() => { const i = PS_WORLD.renderer.info.render; return { calls: i.calls, tris: i.triangles }; })()")}))
    b.close()
