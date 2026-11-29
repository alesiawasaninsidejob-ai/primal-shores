# Frame time per quality level (swiftshader CPU rendering in the box: far slower than a phone GPU; use for relative comparison)
import time, json, sys
from playwright.sync_api import sync_playwright
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
size = sys.argv[1] if len(sys.argv) > 1 else '844x390'; w, h = map(int, size.split('x'))
out = {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    for q in ['low', 'med', 'high']:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True, is_mobile=True)
        pg.goto('file:///workspace/dino-game/release/primal-shores.html'); time.sleep(2)
        pg.evaluate(f"(() => {{ const s = __ps.save; s.settings.quality = '{q}'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('{q}'); document.querySelector('#modal').classList.add('hidden'); __ps.startSolo('f3'); }})()")
        time.sleep(4); pg.evaluate("(() => { const S = __ps.G.S; S.perf.n = 0; S.perf.sum = 0; S.perf.wall = 2; })()"); time.sleep(15)
        perf = pg.evaluate("PS_GAME.perf()")
        info = pg.evaluate("""new Promise(res => { const r = PS_WORLD.renderer; r.info.autoReset = false; r.info.reset(); requestAnimationFrame(() => { r.info.reset(); requestAnimationFrame(() => { const i = r.info.render; res({ calls: i.calls, tris: i.triangles, pr: r.getPixelRatio(), shadows: r.shadowMap.enabled }); r.info.autoReset = true; }); }); })""")
        out[q] = dict(perf or {}, **info); print(q, json.dumps(out[q]), flush=True); pg.close()
    b.close()
print(json.dumps(out))
