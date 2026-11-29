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
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'WebSocket connection to' not in m.text else None)
        pg.goto(url); time.sleep(2.5)
        shot = lambda n: pg.screenshot(path=f'{d}/{n}.png')
        shot('01_title_daily'); check(pg.is_visible('#modal'), f'{name}: daily reward modal')
        pg.tap('#modal .btn'); time.sleep(.5); shot('02_title'); check(pg.locator('#tFs').count() == 1, f'{name}: fullscreen button on title')
        # no element overflows horizontally on title
        ov = pg.evaluate("Array.from(document.querySelectorAll('#s-title .btn')).some(b => b.getBoundingClientRect().right > innerWidth + 1)"); check(not ov, f'{name}: title buttons fit')
        pg.tap('[data-go=map]'); time.sleep(1); shot('03_map'); check(pg.locator('.hunt').count() == 8, f'{name}: 8 hunts listed')
        pg.locator('.hunt').nth(0).tap(); time.sleep(.6); shot('04_briefing'); check(pg.is_visible('#goHunt'), f'{name}: start button')
        pg.tap('#s-brief .back'); time.sleep(.3)
        pg.locator('.tab').nth(4).tap(); time.sleep(.6); shot('05_map_all_regions_open')
        check(pg.locator('.tab.lock').count() == 0 and pg.locator('.hunt.lock').count() == 0, f'{name}: every region / hunt / boss open on a fresh save')
        pg.tap('#s-map .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=armory]'); time.sleep(.6); shot('06_armory')
        pg.locator('.wcard[data-w=longreach]').tap(); time.sleep(.3); shot('07_armory_locked_weapon')
        check('Requires level' in (pg.text_content('#buyW') or ''), f'{name}: weapons still locked behind levels')
        pg.locator('.wcard[data-w=ranger]').tap(); time.sleep(.3)
        cash0 = pg.evaluate('__ps.save.cash'); pg.locator('[data-up=dmg]').tap(); time.sleep(.3); cash1 = pg.evaluate('__ps.save.cash')
        check(cash1 < cash0 and pg.evaluate('__ps.save.weapons.ranger.lv.dmg') == 1, f'{name}: upgrade bought'); shot('08_armory_upgraded')
        pg.tap('#s-armory .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=store]'); time.sleep(.5); shot('09_store')
        m0 = pg.evaluate('__ps.save.items.medkit'); pg.locator('[data-b=medkit][data-n="1"]').tap(); time.sleep(.2); check(pg.evaluate('__ps.save.items.medkit') == m0 + 1, f'{name}: bought medkit')
        pg.tap('#s-store .back'); time.sleep(.3)
        # 'Unlock all guns' on the title screen: present + enabled on a fresh save, cancel keeps progression, confirm unlocks every weapon
        ug = lambda: pg.evaluate("(() => { const b = document.querySelector('#unlockGuns'); if (!b) return null; const r = b.getBoundingClientRect(); return { t: b.textContent, d: b.disabled, fit: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height > 20 }; })()")
        nW = pg.evaluate('Object.keys(PS_DATA.WEAPONS).length'); owned = lambda: pg.evaluate('Object.keys(__ps.save.weapons).length')
        u0 = ug(); check(u0 and 'Unlock all guns' in u0['t'] and not u0['d'] and u0['fit'], f'{name}: unlock-all-guns button on title, enabled, in viewport {u0}')
        check(owned() == 1, f'{name}: fresh save owns only the starter rifle'); shot('09b_title_unlock_button')
        pg.tap('#unlockGuns'); time.sleep(.4); shot('09c_unlock_confirm'); check(pg.is_visible('#modal') and 'Unlock all guns?' in pg.text_content('#modal'), f'{name}: confirm dialog shown')
        pg.locator('#modal [data-i="1"]').tap(); time.sleep(.3); check(owned() == 1 and not ug()['d'], f'{name}: cancel leaves weapons locked')
        c0, a0 = pg.evaluate('__ps.save.cash'), pg.evaluate('__ps.save.amber')
        pg.tap('#unlockGuns'); time.sleep(.4); pg.locator('#modal [data-i="0"]').tap(); time.sleep(.5)
        u1 = ug(); check(owned() == nW, f'{name}: every weapon owned after unlock ({owned()}/{nW})')
        check(u1 and u1['d'] and 'All guns unlocked' in u1['t'] and u1['fit'], f'{name}: button now disabled "All guns unlocked" {u1}'); shot('09d_title_all_unlocked')
        check(pg.evaluate('__ps.save.cash') == c0 and pg.evaluate('__ps.save.amber') == a0, f'{name}: unlock is free (cash/amber untouched)')
        check(pg.evaluate('__ps.save.weapons.ranger.lv.dmg') == 1, f'{name}: existing upgrades kept')
        pg.tap('#unlockGuns', force=True); time.sleep(.3); check(not pg.is_visible('#modal'), f'{name}: disabled button does nothing')
        pg.tap('#s-title [data-go=armory]'); time.sleep(.6); shot('09e_armory_all_unlocked')
        check(pg.locator('.wlist .wcard.own').count() == nW, f'{name}: armory shows every weapon owned')
        pg.locator('.wcard[data-w=thunder]').tap(); time.sleep(.3)
        check('Requires level' not in (pg.text_content('#s-armory') or '') and pg.locator('[data-up=dmg]').count() == 1, f'{name}: premium weapon owned, upgrade offered')
        pg.evaluate("(() => { const s = __ps.save; s.cash = 50000; __ps.save = s; })()"); pg.locator('.wcard[data-w=ranger]').tap(); time.sleep(.2); pg.locator('.wcard[data-w=thunder]').tap(); time.sleep(.3)
        c1 = pg.evaluate('__ps.save.amber + __ps.save.cash'); pg.locator('[data-up=dmg]').tap(); time.sleep(.3)
        check(pg.evaluate('__ps.save.weapons.thunder.lv.dmg') == 1 and pg.evaluate('__ps.save.amber + __ps.save.cash') < c1, f'{name}: upgrades still purchased on unlocked guns')
        pg.reload(); time.sleep(2.5); pg.evaluate("document.querySelector('#modal').classList.add('hidden')")
        check(owned() == nW and ug()['d'], f'{name}: unlock persists after reload')
        pg.tap('#s-title [data-go=armory]'); time.sleep(.4); pg.tap('#s-armory .back'); time.sleep(.3)
        # give trophies for lodge
        pg.evaluate("(() => { const s = __ps.save; for (const k of Object.keys(PS_DATA.SPECIES)) if (Math.random() < .6 || k==='rex' || k==='trike' || k==='stego') s.trophies[k] = { count: 2, kg: PS_DATA.SPECIES[k].kg[1], clean: 1, trophy: 1, bosses: k==='rex' ? ['Ashmaw'] : [], first: Date.now() }; __ps.persist(); })()")
        pg.tap('#s-title [data-go=lodge]'); time.sleep(2); shot('10_lodge')
        pg.locator('.trophy[data-sp=rex]').tap(); time.sleep(2.5); shot('11_lodge_viewer_rex')
        pg.tap('#lvClose'); time.sleep(.3)
        pg.locator('.trophy[data-sp=trike]').tap(); time.sleep(2); shot('12_lodge_viewer_trike'); pg.tap('#lvClose'); time.sleep(.3)
        pg.locator('.trophy[data-sp=stego]').tap(); time.sleep(2); shot('13_lodge_viewer_stego'); pg.tap('#lvClose'); time.sleep(.3)
        pg.tap('#s-lodge .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=settings]'); time.sleep(.4); shot('14_settings'); check(pg.locator('#stQ option[value=auto]').count() == 1, f'{name}: auto graphics option'); pg.tap('#s-settings .back'); time.sleep(.3)
        pg.tap('#s-title [data-go=mp]'); time.sleep(.4); shot('15_multiplayer'); pg.tap('#s-mp .seg button[data-m=versus]'); time.sleep(.2); shot('16_multiplayer_versus')
        pg.fill('#mpServer', 'ws://127.0.0.1:9'); pg.dispatch_event('#mpServer', 'change'); pg.tap('#mpCreate'); time.sleep(1.5); shot('17_mp_no_server'); check(pg.is_visible('#s-mp'), f'{name}: unreachable server keeps the mp screen'); pg.fill('#mpServer', ''); pg.dispatch_event('#mpServer', 'change')  # file:// with no server -> friendly message
        pg.tap('#s-mp .back'); time.sleep(.3)
        # hunt HUD via real UI
        pg.tap('[data-go=map]'); time.sleep(.5); pg.locator('.tab').nth(0).tap(); time.sleep(.5); pg.locator('.hunt').nth(2).tap(); time.sleep(.4); pg.tap('#goHunt'); time.sleep(3); shot('18_hunt_hud')
        check(pg.is_visible('#fireBtn') and pg.is_visible('#radar') and pg.is_visible('[data-act=crouch]') and pg.is_visible('[data-act=sprint]'), f'{name}: HUD visible (fire, radar, crouch, sprint)')
        def hud_check(tag, W, H):
            # HUD buttons + panels inside the viewport and buttons not overlapping each other
            rects = pg.evaluate("Array.from(document.querySelectorAll('#hud button, #hud .panel, #radar, .objective')).filter(b => b.offsetParent && b.getBoundingClientRect().width > 0).map(b => { const r = b.getBoundingClientRect(); return [b.dataset.act || b.id || b.className, r.left, r.top, r.right, r.bottom, b.tagName]; })")
            for a in rects: check(a[1] >= -1 and a[2] >= -1 and a[3] <= W + 1 and a[4] <= H + 1, f'{tag}: {a[0]} in viewport {a[1:5]}')
            bt = [r for r in rects if r[5] == 'BUTTON']
            for i in range(len(bt)):
                for j in range(i + 1, len(bt)):
                    A, B = bt[i], bt[j]
                    if A[1] < B[3] - 2 and B[1] < A[3] - 2 and A[2] < B[4] - 2 and B[2] < A[4] - 2: check(False, f'{tag}: overlap {A[0]} / {B[0]}')
            cv = pg.evaluate("(() => { const c = document.querySelector('#gl'), r = c.getBoundingClientRect(); return [r.width, r.height, PS_WORLD.camera ? PS_WORLD.camera.aspect : 0]; })()")
            check(abs(cv[0] - W) < 2 and abs(cv[1] - H) < 2, f'{tag}: canvas fills viewport {cv}')
            if cv[2]: check(abs(cv[2] - W / H) < .02, f'{tag}: camera aspect {cv[2]:.3f} = {W / H:.3f}')
        hud_check(name, w, h)
        # free roam: virtual joystick on the left part of the screen walks the hunter forward
        x0, z0 = pg.evaluate('[__ps.G.S.lp.x, __ps.G.S.lp.z]')
        pg.evaluate("""(() => { const pad = document.querySelector('#aimpad'); const X = innerWidth * .18, Y = innerHeight * .72; const mk = (t, y) => new PointerEvent(t, { pointerId: 9, clientX: X, clientY: y, bubbles: true, pointerType: 'touch' });
            pad.dispatchEvent(mk('pointerdown', Y)); pad.dispatchEvent(mk('pointermove', Y - 30)); pad.dispatchEvent(mk('pointermove', Y - 60)); window.__joyUp = () => pad.dispatchEvent(mk('pointerup', Y - 60)); })()""")
        time.sleep(2.5); vis = pg.is_visible('#joy'); shot('18b_joystick_walk'); pg.evaluate('window.__joyUp()'); time.sleep(.3)
        x1, z1 = pg.evaluate('[__ps.G.S.lp.x, __ps.G.S.lp.z]'); print(f'  joystick walk moved {((x1-x0)**2+(z1-z0)**2)**.5:.2f} m')
        check(((x1 - x0) ** 2 + (z1 - z0) ** 2) ** .5 > .3, f'{name}: joystick moves the hunter'); check(vis, f'{name}: joystick shown while dragging')
        pg.locator('[data-act=crouch]').tap(); time.sleep(.3); check(pg.evaluate('__ps.G.S.crouch') == True, f'{name}: crouch button'); pg.locator('[data-act=crouch]').tap(); time.sleep(.2)
        pg.locator('[data-act=sprint]').tap(); time.sleep(.2); check(pg.evaluate('__ps.G.S.sprint') == True, f'{name}: sprint button'); pg.locator('[data-act=sprint]').tap(); time.sleep(.2)
        # stands: walk up to the camp stand (place the hunter next to it) -> climb button appears and works
        for k in range(4):
            pg.evaluate("(() => { const S = __ps.G.S, st = S.T.stands[0]; S.lp.x = st.x + 2.6; S.lp.z = st.z + .4; S.match.placeEye(S.lp); })()"); time.sleep(1)
            if pg.is_visible('[data-act=climb]'): break
        if not pg.is_visible('[data-act=climb]'): print('  climb debug', pg.evaluate("(() => { const S = __ps.G.S, st = S.T.stands[0]; return { d: Math.hypot(S.lp.x - st.x, S.lp.z - st.z), near: S.match.nearStand(S.me), hp: S.hp, down: S.down, cls: document.querySelector('#bClimb').className }; })()"))
        check(pg.is_visible('[data-act=climb]'), f'{name}: climb button near a stand')
        if pg.is_visible('[data-act=climb]'): pg.locator('[data-act=climb]').tap(); time.sleep(1); check(pg.evaluate('__ps.G.S.lp.stand') == 0, f'{name}: climbed the stand'); shot('18c_up_the_stand'); pg.locator('[data-act=climb]').tap(); time.sleep(.6); check(pg.evaluate('__ps.G.S.lp.stand') == -1, f'{name}: climbed down')
        # rotate the phone mid-hunt: flip to the other orientation, everything must re-layout
        pg.set_viewport_size({'width': h, 'height': w}); pg.evaluate("window.dispatchEvent(new Event('orientationchange'))"); time.sleep(1.5); shot('18d_rotated_mid_hunt')
        check(pg.evaluate('__ps.G.active') == True, f'{name}: hunt continues after rotation'); hud_check(name + ' rotated', h, w)
        pg.set_viewport_size({'width': w, 'height': h}); pg.evaluate("window.dispatchEvent(new Event('orientationchange'))"); time.sleep(1.2); hud_check(name + ' rotated back', w, h)
        # aim with a touch drag on the aim pad
        y0 = pg.evaluate('__ps.G.S.yaw'); pg.evaluate("""(() => { const pad = document.querySelector('#aimpad'); const mk = (t, x) => new PointerEvent(t, { pointerId: 7, clientX: x, clientY: 200, bubbles: true, pointerType: 'touch' }); const X = innerWidth * .62; pad.dispatchEvent(mk('pointerdown', X)); pad.dispatchEvent(mk('pointermove', X + 80)); pad.dispatchEvent(mk('pointerup', X + 80)); })()""")
        check(abs(pg.evaluate('__ps.G.S.yaw') - y0) > .05, f'{name}: drag turns view')
        # frame the nearest dino through the scope (no firing)
        pg.add_script_tag(path='/workspace/dino-game/tests/autoaim.js')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); PS_GAME.botMove = null; S.firing = false; S.zoomF = .45; }; })()"); time.sleep(1.5); shot('19_scope_on_dino')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); PS_GAME.botMove = null; S.firing = false; S.zoomF = .3; }; })()"); time.sleep(.6)
        pg.locator('[data-act=xray]').tap(); time.sleep(1.2); shot('20_hunter_vision_scoped')
        pg.evaluate("(() => { __ps.G.autoAim = (S) => { window.__autoAim(S); PS_GAME.botMove = null; S.firing = false; if (S.scoped) PS_GAME.act('scope'); }; })()"); time.sleep(.8); shot('20b_hunter_vision_wide')
        pg.evaluate("(() => { __ps.G.autoAim = null; PS_GAME.botMove = null; })()")
        fired0 = pg.evaluate('__ps.G.S.stats.shots'); pg.locator('#fireBtn').tap(); time.sleep(.3); check(pg.evaluate('__ps.G.S.stats.shots') == fired0 + 1, f'{name}: fire button shoots')
        pg.locator('[data-act=switch]').tap(); pg.locator('[data-act=pause]').tap(); time.sleep(.4); shot('21_pause'); check(pg.is_visible('#pauseMenu'), f'{name}: pause menu')
        pg.locator('#pauseMenu [data-act=quit]').tap(); time.sleep(1.5); print('  after quit:', pg.evaluate('({active: __ps.G.active, map: !document.querySelector("#s-map").classList.contains("hidden"), ui: !document.querySelector("#ui").classList.contains("hidden")})')); check(pg.is_visible('#s-map'), f'{name}: quit returns to map')
        # a brand-new save is untouched: button enabled, only the starter rifle owned, longreach still level-locked
        fp = b.new_page(viewport={'width': w, 'height': h}, has_touch=True, is_mobile=True); fp.goto(url); time.sleep(2.5); fp.evaluate("document.querySelector('#modal').classList.add('hidden')")
        check(fp.evaluate("Object.keys(__ps.save.weapons).join()") == 'ranger' and not fp.evaluate("document.querySelector('#unlockGuns').disabled"), f'{name}: fresh save still locked')
        fp.tap('#s-title [data-go=armory]'); time.sleep(.5); fp.locator('.wcard[data-w=longreach]').tap(); time.sleep(.3)
        check('Requires level' in (fp.text_content('#buyW') or '') and fp.locator('.wlist .wcard.own').count() == 1, f'{name}: fresh save armory still locked'); fp.close()
        check(not errs, f'{name}: no JS errors {errs[:3]}')
        pg.close()
    b.close()
print('FAILS:', fails if fails else 'none'); sys.exit(1 if fails else 0)
