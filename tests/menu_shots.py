# Menu + armory screenshots at 390x844 and 844x390: python3 tests/menu_shots.py <release.html> <out-prefix> [--unlock]
import sys, time, json
from playwright.sync_api import sync_playwright
html, pre = sys.argv[1], sys.argv[2]; unlock = '--unlock' in sys.argv
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
out = {}
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    for w, h, tag in [(390, 844, 'portrait'), (844, 390, 'landscape')]:
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True, is_mobile=True)
        pg.goto('file://' + html); time.sleep(2.5)
        pg.evaluate("(() => { const s = __ps.save; s.settings.quality = 'low'; s.settings.qChosen = true; __ps.save = s; const m = document.querySelector('#modal'); m && m.classList.add('hidden'); })()")
        time.sleep(.5)
        if unlock and pg.locator('#unlockGuns').count():
            pg.tap('#unlockGuns'); time.sleep(.4); pg.screenshot(path=f'{pre}_{tag}_confirm.png'); pg.locator('#modal [data-i="0"]').tap(); time.sleep(.6)
        pg.screenshot(path=f'{pre}_{tag}_menu.png')
        # every menu button on screen and not overlapping
        out[tag + '_menu_fits'] = pg.evaluate("(() => { const bs = [...document.querySelectorAll('#s-title .menu .btn')].map(b => b.getBoundingClientRect()); return bs.every(r => r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth) && bs.every((r, i) => i === 0 || r.top >= bs[i - 1].bottom - .5); })()")
        out[tag + '_button'] = pg.evaluate("(() => { const b = document.querySelector('#unlockGuns'); return b ? { text: b.textContent, disabled: b.disabled } : null; })()")
        pg.tap('#s-title [data-go=armory]'); time.sleep(.8); pg.screenshot(path=f'{pre}_{tag}_armory.png')
        out[tag + '_owned'] = pg.evaluate("Object.keys(__ps.save.weapons).length + '/' + Object.keys(PS_DATA.WEAPONS).length")
        pg.close()
    b.close()
print(json.dumps(out, indent=1))
