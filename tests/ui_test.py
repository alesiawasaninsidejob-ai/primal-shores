# Playwright UI test at phone sizes (portrait 390x844 and landscape 844x390): every menu, the hunt HUD, scope, x-ray, lodge viewer.
import sys, time, os
from playwright.sync_api import sync_playwright
url = 'file:///workspace/dino-game/release/primal-shores.html'
ROOT = '/workspace/dino-game/screenshots'
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
sizes = [(390, 844, 'portrait'), (844, 390, 'landscape')]
fails = []
def check(cond, what):
    if not cond: fails.append(what); print('  FAIL', what)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    for w, h, name in sizes:
        d = f'{ROOT}/{name}'; os.makedirs(d, exist_ok=True)
        pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True, is_mobile=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(url); time.sleep(2.5)
        shot = lambda n: pg.screenshot(path=f'{d}/{n}.png')
        shot('01_title_daily'); check(pg.is_visible('#modal'), f'{name}: daily reward modal')
        pg.tap('#modal .btn'); time.sleep(.5); shot('02_title')
        # no element overflows horizontally on title
        ov = pg.evaluate("Array.from(document.querySelectorAll('#s-title .btn')).some(b => b.getBoundingClientRect().right > innerWidth + 1)"); check(not ov, f'{name}: title buttons fit')
        pg.tap('[data-go=map]'); time.sleep(1); shot('03_map'); check(pg.locator('.hunt').count() == 8, f'{name}: 8 hunts listed')
        pg.locator('.hunt').nth(0).tap(); time.sleep(.6); shot('04_briefing'); check(pg.is_visible('#goHunt'), f'{name}: start button')
        pg.tap('#s-brief .back'); time.sleep(.3)
        pg.locator('.tab').nth(1).tap(); time.sleep(.6); shot('05_map_locked_region')
        pg.tap('#s-map .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=armory]'); time.sleep(.6); shot('06_armory')
        pg.locator('.wcard[data-w=longreach]').tap(); time.sleep(.3); shot('07_armory_locked_weapon')
        pg.locator('.wcard[data-w=ranger]').tap(); time.sleep(.3)
        cash0 = pg.evaluate('__ps.save.cash'); pg.locator('[data-up=dmg]').tap(); time.sleep(.3); cash1 = pg.evaluate('__ps.save.cash')
        check(cash1 < cash0 and pg.evaluate('__ps.save.weapons.ranger.lv.dmg') == 1, f'{name}: upgrade bought'); shot('08_armory_upgraded')
        pg.tap('#s-armory .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=store]'); time.sleep(.5); shot('09_store')
        m0 = pg.evaluate('__ps.save.items.medkit'); pg.locator('[data-b=medkit][data-n="1"]').tap(); time.sleep(.2); check(pg.evaluate('__ps.save.items.medkit') == m0 + 1, f'{name}: bought medkit')
        pg.tap('#s-store .back'); time.sleep(.3)
        # give trophies for lodge
        pg.evaluate("(() => { const s = __ps.save; for (const k of Object.keys(PS_DATA.SPECIES)) if (Math.random() < .6 || k==='rex' || k==='trike' || k==='stego') s.trophies[k] = { count: 2, kg: PS_DATA.SPECIES[k].kg[1], clean: 1, trophy: 1, bosses: k==='rex' ? ['Ashmaw'] : [], first: Date.now() }; __ps.persist(); })()")
        pg.tap('#s-title [data-go=lodge]'); time.sleep(2); shot('10_lodge')
        pg.locator('.trophy[data-sp=rex]').tap(); time.sleep(2.5); shot('11_lodge_viewer_rex')
        pg.tap('#lvClose'); time.sleep(.3)
        pg.locator('.trophy[data-sp=trike]').tap(); time.sleep(2); shot('12_lodge_viewer_trike'); pg.tap('#lvClose'); time.sleep(.3)
        pg.locator('.trophy[data-sp=stego]').tap(); time.sleep(2); shot('13_lodge_viewer_stego'); pg.tap('#lvClose'); time.sleep(.3)
        pg.tap('#s-lodge .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=settings]'); time.sleep(.4); shot('14_settings'); pg.tap('#s-settings .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=mp]'); time.sleep(.4); shot('15_multiplayer'); pg.tap('#s-mp .seg button[data-m=versus]'); time.sleep(.2); shot('16_multiplayer_versus')
        pg.tap('#mpCreate'); time.sleep(.8); shot('17_mp_no_server')  # file:// with no server -> friendly message
        pg.tap('#s-mp .back'); time.sleep(.3)
        # hunt HUD via real UI
        pg.tap('[data-go=map]'); time.sleep(.5); pg.locator('.tab').nth(0).tap(); time.sleep(.5); pg.locator('.hunt').nth(2).tap(); time.sleep(.4); pg.tap('#goHunt'); time.sleep(3); shot('18_hunt_hud')
        check(pg.is_visible('#fireBtn') and pg.is_visible('#radar'), f'{name}: HUD visible')
        # HUD buttons inside viewport and not overlapping each other
        rects = pg.evaluate("Array.from(document.querySelectorAll('#hud button')).filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return [b.dataset.act, r.left, r.top, r.right, r.bottom]; })")
        for a in rects: check(a[1] >= -1 and a[2] >= -1 and a[3] <= w + 1 and a[4] <= h + 1, f'{name}: {a[0]} in viewport')
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                A, B = rects[i], rects[j]
                if A[1] < B[3] - 2 and B[1] < A[3] - 2 and A[2] < B[4] - 2 and B[2] < A[4] - 2: check(False, f'{name}: overlap {A[0]} / {B[0]}')
        # aim with a touch drag on the aim pad
        y0 = pg.evaluate('__ps.G.S.yaw'); pg.evaluate("""(() => { const pad = document.querySelector('#aimpad'); const mk = (t, x) => new PointerEvent(t, { pointerId: 7, clientX: x, clientY: 200, bubbles: true, pointerType: 'touch' }); pad.dispatchEvent(mk('pointerdown', 100)); pad.dispatchEvent(mk('pointermove', 180)); pad.dispatchEvent(mk('pointerup', 180)); })()""")
        check(abs(pg.evaluate('__ps.G.S.yaw') - y0) > .05, f'{name}: drag turns view')
        # frame the nearest dino through the scope (no firing)
        pg.add_script_tag(path='/workspace/dino-game/tests/autoaim.js')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); S.firing = false; S.zoomF = .45; }; })()"); time.sleep(1.5); shot('19_scope_on_dino')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); S.firing = false; S.zoomF = .3; }; })()"); time.sleep(.6)
        pg.locator('[data-act=xray]').tap(); time.sleep(1.2); shot('20_hunter_vision_scoped')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); S.firing = false; if (S.scoped) PS_GAME.act('scope'); }; })()"); time.sleep(.8); shot('20b_hunter_vision_wide')
        pg.evaluate("(() => { __ps.G.autoAim = null; })()")
        fired0 = pg.evaluate('__ps.G.S.stats.shots'); pg.locator('#fireBtn').tap(); time.sleep(.3); check(pg.evaluate('__ps.G.S.stats.shots') == fired0 + 1, f'{name}: fire button shoots')
        pg.locator('[data-act=switch]').tap(); pg.locator('[data-act=pause]').tap(); time.sleep(.4); shot('21_pause'); check(pg.is_visible('#pauseMenu'), f'{name}: pause menu')
        pg.locator('#pauseMenu [data-act=quit]').tap(); time.sleep(1.5); print('  after quit:', pg.evaluate('({active: __ps.G.active, map: !document.querySelector("#s-map").classList.contains("hidden"), ui: !document.querySelector("#ui").classList.contains("hidden")})')); check(pg.is_visible('#s-map'), f'{name}: quit returns to map')
        check(not errs, f'{name}: no JS errors {errs[:3]}')
        pg.close()
    b.close()
print('FAILS:', fails if fails else 'none'); sys.exit(1 if fails else 0)
