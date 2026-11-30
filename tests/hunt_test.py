# Headless browser test: plays real single-player hunts to completion in the client (offline file://), checks results + save.
import sys, time, json
from playwright.sync_api import sync_playwright
url = 'file:///workspace/dino-game/release/primal-shores.html'
SHOTS = '/workspace/dino-game/screenshots'
hunts = sys.argv[1].split(',') if len(sys.argv) > 1 else ['f1', 'f3', 'f8']
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
ok = True
LIMIT = int(sys.argv[2]) if len(sys.argv) > 2 else 420
SEED = sys.argv[3] if len(sys.argv) > 3 else 'undefined'  # fixed map seed for a repeatable run (default: random like the game)
VW, VH = (480, 222) if '--small' in sys.argv else (640, 296)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
    pg = b.new_page(viewport={'width': VW, 'height': VH}, device_scale_factor=1, has_touch=True, is_mobile=True)
    errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR: ' + str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url); time.sleep(2)
    pg.add_script_tag(path='/workspace/dino-game/tests/autoaim.js')
    pg.evaluate("(() => { const s = __ps.save; s.settings.quality = 'low'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('low'); document.querySelector('#modal').classList.add('hidden'); })()")
    for hid in hunts:
        before = pg.evaluate("JSON.stringify({cash:__ps.save.cash, xp:__ps.save.xp})")
        pg.evaluate(f"__ps.startSolo('{hid}', {SEED})"); time.sleep(1.5)
        pg.evaluate("(() => { window.__bot = null; __ps.G.autoAim = window.__autoAim; })()")
        t0 = time.time(); shot_taken = False
        while time.time() - t0 < LIMIT:
            time.sleep(1)
            # like a player: tap the med kit button when health is low, adrenaline when a boss is close
            hp = pg.evaluate("(() => __ps.G.active && __ps.G.S ? __ps.G.S.hp : 100)()")
            if hp < 40 and pg.locator('[data-act=medkit]').is_visible(): pg.locator('[data-act=medkit]').tap()
            elif hp < 70 and pg.locator('[data-act=adren]').is_visible(): pg.locator('[data-act=adren]').tap()
            st = pg.evaluate("(() => { const r = __ps.results(); return { active: __ps.G.active, res: r && r.res.hunt, win: r && r.r && r.r.win, aim: window.__aimInfo || null, kills: __ps.G.S ? __ps.G.S.kills : -1 } })()")
            if not shot_taken and st['active'] and st['kills'] >= 1 and hid == hunts[0]:
                pg.screenshot(path=f'{SHOTS}/hunt_scoped_{hid}.png'); shot_taken = True
            if not st['active'] and st['res'] == hid: break
        r = pg.evaluate("(() => { const r = __ps.results(); return r ? { hunt: r.res.hunt, win: r.r.win, reason: r.res.reason, time: r.res.time, kills: r.r.kills, stars: r.r.stars, cash: r.r.cash, xp: r.r.xp } : null })()")
        after = pg.evaluate("JSON.stringify({cash:__ps.save.cash, xp:__ps.save.xp, done: !!(__ps.save.hunts['%s']||{}).done, trophies:Object.keys(__ps.save.trophies)})" % hid)
        print(hid, json.dumps(r), 'save before', before, 'after', after)
        if not r or r['hunt'] != hid or not r['win']: ok = False
        pg.screenshot(path=f'{SHOTS}/results_{hid}.png')
        pg.evaluate("(() => { __ps.G.autoAim = null; PS_GAME.botMove = null; })()")
        print('  bot', pg.evaluate('JSON.stringify(window.__aimInfo || null)'), 'perf', pg.evaluate('JSON.stringify(PS_GAME.perf())'))
    print('errors:', errs[:10] or 'none')
    b.close()
print('PASS' if ok and not errs else 'FAIL'); sys.exit(0 if ok and not errs else 1)
