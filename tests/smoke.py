import sys, time
from playwright.sync_api import sync_playwright
url = 'file:///workspace/dino-game/release/primal-shores.html'
w, h = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (390, 844)
out = sys.argv[3] if len(sys.argv) > 3 else '/tmp/smoke'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, is_mobile=True)
    errs = []
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.goto(url); time.sleep(3)
    pg.screenshot(path=out + '_title.png')
    pg.evaluate("document.querySelector('#modal').classList.add('hidden')")
    pg.evaluate("__ps.startSolo('f1')"); time.sleep(4)
    pg.screenshot(path=out + '_hunt.png')
    print('\n'.join(errs[:20]) or 'no errors')
    b.close()
