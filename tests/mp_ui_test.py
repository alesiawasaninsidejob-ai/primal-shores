# Browser multiplayer test: real server + two phone browsers. Create/join via UI, co-op hunt to completion, versus race, screenshots.
import subprocess, time, os, sys, json
from playwright.sync_api import sync_playwright
PORT = 8124; ROOT = '/workspace/dino-game'; SH = ROOT + '/screenshots/multiplayer'; os.makedirs(SH, exist_ok=True)
srv = subprocess.Popen(['node', 'server/server.js'], cwd=ROOT, env=dict(os.environ, PORT=str(PORT), PS_VERSUS_TIME='90'))
time.sleep(1)
ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required']
fails = []
def check(c, w):
    if not c: fails.append(w); print('  FAIL', w)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS)
        pages = []
        for i, (w, h) in enumerate([(844, 390), (390, 844)]):
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=True, is_mobile=True)
            pg = ctx.new_page(); pg.errs = []
            pg.on('pageerror', lambda e, pg=pg: pg.errs.append(str(e)))
            pg.goto(f'http://localhost:{PORT}/'); time.sleep(2)
            pg.evaluate("(() => { const s = __ps.save; s.settings.quality = 'low'; s.settings.qChosen = true; __ps.save = s; PS_WORLD.setQuality('low'); document.querySelector('#modal').classList.add('hidden'); })()")
            pg.evaluate("(n => { __ps.save.name = n; __ps.persist(); })('%s')" % ['Adam', 'Riley'][i])
            pg.add_script_tag(path=ROOT + '/tests/autoaim.js')
            pages.append(pg)
        A, B = pages
        A.tap('[data-go=mp]'); time.sleep(.4); A.select_option('#mpHunt', 'f3'); A.tap('#mpCreate'); time.sleep(1.2)
        check(A.is_visible('#s-lobby'), 'host in lobby'); code = A.evaluate("document.querySelector('.hdr .code').textContent"); print('room', code)
        B.tap('[data-go=mp]'); time.sleep(.4); B.fill('#mpCode', code); B.tap('#mpJoin'); time.sleep(1.2)
        check(B.is_visible('#s-lobby'), 'guest in lobby'); check(A.locator('.plist div').count() == 2, 'host sees 2 hunters')
        B.tap('#lbReady'); time.sleep(.5); A.screenshot(path=SH + '/01_lobby_host.png'); B.screenshot(path=SH + '/02_lobby_guest.png')
        A.tap('#lbStart'); time.sleep(3)
        check(A.evaluate('__ps.G.active') and B.evaluate('__ps.G.active'), 'both in the hunt')
        # movement sync: Adam walks with the virtual-stick intent; Riley's phone must show him (interpolated) where his own phone says he is
        A.evaluate("(() => { const S = __ps.G.S; S.yaw = Math.atan2(-S.lp.z, -S.lp.x) + Math.PI; PS_GAME.botMove = { f: 1, r: 0 }; })()")
        a0 = A.evaluate("[__ps.G.S.lp.x, __ps.G.S.lp.z]"); time.sleep(6); A.evaluate("(() => { PS_GAME.botMove = { f: 0, r: 0 }; })()"); time.sleep(2.5)
        a1 = A.evaluate("[__ps.G.S.lp.x, __ps.G.S.lp.z]")
        seen = B.evaluate("(() => { const S = __ps.G.S, o = S.pl.find(p => p.id !== S.me); return o ? [o.x, o.z] : null; })()")
        walked = ((a1[0] - a0[0]) ** 2 + (a1[1] - a0[1]) ** 2) ** .5; err = ((seen[0] - a1[0]) ** 2 + (seen[1] - a1[1]) ** 2) ** .5 if seen else 999
        print(f'  Adam walked {walked:.2f} m; Riley sees him {err:.2f} m from where Adam is'); check(walked > 1, 'host walked'); check(err < 1.0, 'guest sees host at his position (movement sync)')
        corr = A.evaluate("__ps.G.S.corrections || 0"); print('  server corrections on Adam:', corr)
        # face each other to show the other hunter
        for pg in (A, B):
            pg.evaluate("""(() => { const S = __ps.G.S; const o = S.pl.find(p => p.id !== S.me); if (!o) return; S.yaw = Math.atan2(o.z - S.lp.z, o.x - S.lp.x); S.pitch = -.03; })()""")
        time.sleep(2); A.screenshot(path=SH + '/03_coop_see_partner_landscape.png'); B.screenshot(path=SH + '/04_coop_see_partner_portrait.png')
        check(A.evaluate("PS_WORLD.views.size") > 0 and B.evaluate("PS_WORLD.views.size") > 0, 'dino views on both clients')
        ida = set(A.evaluate("[...PS_WORLD.views.keys()]")); idb = set(B.evaluate("[...PS_WORLD.views.keys()]")); check(len(ida & idb) >= min(len(ida), len(idb)) - 1, 'same dino ids')
        check(A.evaluate("PS_WORLD.scene.children.some(o => o.type === 'Group' && o.children.some(c => c.type === 'Sprite'))"), 'partner hunter model with name tag')
        # both roam and hunt; kills must show up identically on both phones
        for pg in (A, B): pg.evaluate("(() => { window.__bot = null; __ps.G.autoAim = window.__autoAim; })()")
        t0 = time.time(); mid = False
        while time.time() - t0 < 150:
            time.sleep(2)
            if not mid and time.time() - t0 > 6: A.screenshot(path=SH + '/05_coop_hunting.png'); mid = True
            ka = A.evaluate("__ps.G.S ? __ps.G.S.goals.reduce((x, y) => x + (y || 0), 0) : -1"); kb = B.evaluate("__ps.G.S ? __ps.G.S.goals.reduce((x, y) => x + (y || 0), 0) : -1")
            if ka >= 2 and kb == ka: break
            if not A.evaluate('__ps.G.active'): break
        print('  co-op goal progress host', ka, 'guest', kb); check(ka >= 1 and ka == kb, 'shared co-op goal progress synced')
        for pg in (A, B): pg.evaluate("(() => { __ps.G.autoAim = null; PS_GAME.botMove = null; })()")
        ra = {'mode': 'coop'}
        if A.evaluate('__ps.G.active'):
            for pg in (A, B): pg.evaluate("PS_GAME.act('quit')")
            time.sleep(2)
        else: time.sleep(1.5)
        A.screenshot(path=SH + '/06_coop_left_host.png'); B.screenshot(path=SH + '/07_coop_left_guest.png')
        for pg in (A, B):
            if pg.is_visible('#rLobby'): pg.tap('#rLobby'); time.sleep(.5)
            elif not pg.is_visible('#s-lobby'): pg.evaluate("__ps.show('lobby')"); time.sleep(.5)
        check(A.is_visible('#s-lobby'), 'back to lobby')
        # versus
        A.evaluate("(() => { const s = __ps.save; })()"); A.select_option('#lbHunt', 'f2'); time.sleep(.5)
        A.tap('#s-lobby [data-lm=versus]'); time.sleep(.6)
        check('versus' in A.inner_text('#s-lobby').lower() and 'versus' in B.inner_text('#s-lobby').lower(), 'mode switched to versus (both see it)'); A.tap('#lbStart'); time.sleep(3)
        A.evaluate("(() => { window.__bot = null; __ps.G.autoAim = window.__autoAim; })()")
        B.evaluate("(() => { let n = 0; __ps.G.autoAim = (S) => { if (n++ % 5) { S.firing = false; return; } window.__autoAim(S); S.pitch -= .02; }; })()")
        time.sleep(8); A.screenshot(path=SH + '/08_versus_scoreboard.png'); B.screenshot(path=SH + '/09_versus_portrait.png')
        t0 = time.time()
        while time.time() - t0 < 90:
            time.sleep(1)
            if not A.evaluate('__ps.G.active') and not B.evaluate('__ps.G.active'): break
        time.sleep(1.5)
        rv = A.evaluate("(() => { const r = __ps.results(); return r && { mode: r.res.mode, winner: r.res.winner, me: r.me, board: r.board, players: Object.values(r.res.players).map(p => [p.name, p.kills.length, p.score]) }; })()")
        print('versus result', json.dumps(rv)); check(rv and rv['mode'] == 'versus' and str(rv['winner']) == str(rv['me']), 'host (better shooter) won versus')
        check(rv and rv['board']['Adam']['games'] >= 1, 'room leaderboard has the round')
        A.screenshot(path=SH + '/10_versus_results_leaderboard.png'); B.screenshot(path=SH + '/11_versus_results_guest.png')
        for pg in pages: check(not pg.errs, 'no JS errors ' + str(pg.errs[:2]))
        b.close()
finally:
    srv.kill()
print('FAILS:', fails or 'none'); sys.exit(1 if fails else 0)
