# Plays the built web app in a browser: checks the game flows and saves Play Store screenshots.
import json, pathlib, subprocess, sys, time
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
server = subprocess.Popen([sys.executable, '-m', 'http.server', '8123', '-d', str(root / 'www')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
E = None
def grid(rows): return [[{'n':'navy','t':'teal','a':'amber','c':'crimson','s':'slate','p':'plum','g':'green'}.get(ch) for ch in row] for row in rows]
MID = grid(['........','.nn.....','.n......','.....ttt','aa......','aa..cc..','sss..cc.','ggpp.ppp'])
STUCK = [[None if (r+c)%2 == 0 else 'slate' for c in range(8)] for r in range(8)]

def open_page(browser, w, h, dsf, game, theme='neon', best=486, home=False):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dsf)
    ctx.add_init_script(f"""if(!sessionStorage.x){{sessionStorage.x=1;
      localStorage['CapacitorStorage.game']={json.dumps(json.dumps(game))};
      localStorage['CapacitorStorage.best']='{best}';
      localStorage['CapacitorStorage.settings']={json.dumps(json.dumps({'theme':theme,'sound':False,'music':False}))};}}""")
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.goto('http://localhost:8123/index.html'); page.wait_for_selector('#home:not([hidden])')
    if not home: page.click('#btn-play', force=True); page.wait_for_timeout(700)
    return page, errors

def state(grid, tray, score, **kw): return {'grid': grid, 'tray': tray, 'score': score, 'streak': 0, 'continues': 0, 'over': False, 'record': False, **kw}

def drag(page, slot, row, col, w_cells, h_cells, release=True):
    a = page.locator('.slot').nth(slot).bounding_box(); g = page.locator('#grid').bounding_box(); step = g['width']/8
    page.mouse.move(a['x']+a['width']/2, a['y']+a['height']/2); page.mouse.down()
    page.mouse.move(g['x']+step*(col+w_cells/2), g['y']+step*(row+h_cells/2), steps=8)
    if release: page.mouse.up()

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        shots = root / 'store/screenshots'; shots.mkdir(parents=True, exist_ok=True)
        allerr = []
        # phone 1080x1920
        page, err = open_page(b, 360, 640, 3, state(MID, [7, 1, 14], 312)); page.screenshot(path=shots/'phone-1.png')
        drag(page, 1, 0, 4, 2, 1); assert page.inner_text('#score') == '314', page.inner_text('#score')
        assert page.locator('.slot').nth(1).is_disabled()
        allerr += err
        page, err = open_page(b, 360, 640, 3, state(MID, [7, 5, 14], 312), 'light'); drag(page, 1, 0, 3, 4, 1, release=False)
        page.screenshot(path=shots/'phone-2.png'); page.mouse.up(); allerr += err
        page, err = open_page(b, 360, 640, 3, state(MID, [7, 1, 14], 312), home=True); page.screenshot(path=shots/'phone-5.png'); allerr += err
        page, err = open_page(b, 360, 640, 3, state(grid(['nnnnnnn.']+['........']*7), [0, 1, 1], 95)); drag(page, 0, 0, 7, 1, 1); page.wait_for_timeout(900); assert page.inner_text('#level') == 'Level 2'; page.screenshot(path=shots/'phone-6.png'); allerr += err
        # line clear, then game over / continue / retry
        row = grid(['nnnnnnn.'] + ['........']*7)
        page, err = open_page(b, 360, 640, 3, state(row, [0, 1, 1], 100)); drag(page, 0, 0, 7, 1, 1)
        assert page.inner_text('#score') == '111'; page.wait_for_timeout(60); page.screenshot(path=shots/'phone-3.png'); allerr += err
        s = [r[:] for r in STUCK]
        page, err = open_page(b, 360, 640, 3, state(s, [0, 7, 7], 540, record=True), best=540); drag(page, 0, 0, 0, 1, 1)
        page.wait_for_selector('#over[open]')
        assert page.locator('#btn-retry').is_disabled(), 'buttons must be locked briefly'
        page.wait_for_timeout(900); page.screenshot(path=shots/'phone-4.png')
        page.click('#btn-continue'); page.wait_for_timeout(500)
        assert not page.locator('#over').evaluate('d=>d.open')
        assert page.locator('#grid .filled').count() <= 25
        page.reload(); page.wait_for_selector('#home:not([hidden])'); page.click('#btn-play', force=True)
        assert page.inner_text('#best') == '541', 'high score persists'
        allerr += err
        page, err = open_page(b, 360, 640, 3, state(STUCK, [7, 7, 7], 90, over=True, continues=1))
        page.wait_for_timeout(900); assert page.locator('#btn-continue').is_hidden()
        page.click('#btn-retry'); assert page.inner_text('#score') == '0' and page.locator('#grid .filled').count() == 0
        page.click('#btn-settings'); page.click('[data-theme-choice=light]'); page.screenshot(path=root/'assets/settings.png')
        page.click('#btn-delete'); page.click('#btn-delete-yes'); assert page.inner_text('#best') == '0'; allerr += err
        for name, w, h in [('tablet7', 600, 960), ('tablet10', 800, 1280)]:
            page, err = open_page(b, w, h, 2, state(MID, [7, 1, 14], 312)); page.screenshot(path=shots/f'{name}-1.png'); allerr += err
        page, err = open_page(b, 320, 568, 2, state(MID, [6, 5, 14], 312)); page.screenshot(path=root/'assets/small.png'); allerr += err
        assert not allerr, allerr
        print('UI flows OK')
        b.close()
finally:
    server.terminate()
