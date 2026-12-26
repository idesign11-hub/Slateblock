# Renders launcher icons, splash screens and Play Store graphics. Run: python3 scripts/assets.py
import glob, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
res = root / 'android/app/src/main/res'
store = root / 'store'
NAVY = '#162A42'

def mark(scale=1.0):
    # 3x3 block mark, centred on a 1024 canvas
    colors = {(0,0):'#F7F9FC',(0,1):'#F7F9FC',(1,0):'#F7F9FC',(1,1):'#46ADA9',(1,2):'#46ADA9',(2,1):'#EA5455',(2,2):'#EA5455',(0,2):None,(2,0):'#D0AE7A'}
    out = []
    for (r,c), col in colors.items():
        x, y = 192 + c*220, 192 + r*220
        if col:
            out.append(f'<rect x="{x}" y="{y}" width="200" height="200" rx="40" fill="{col}"/>'
                       f'<rect x="{x+26}" y="{y+164}" width="148" height="18" rx="9" fill="#000" opacity=".16"/>')
        else:
            out.append(f'<rect x="{x+8}" y="{y+8}" width="184" height="184" rx="34" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="14"/>')
    return f'<g transform="translate(512 512) scale({scale}) translate(-512 -512)">{"".join(out)}</g>'

def svg(w, h, body): return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    def render(markup, w, h, path, alpha=False):
        page.set_viewport_size({'width': w, 'height': h})
        page.set_content(f'<style>html,body{{margin:0;background:transparent}}svg{{display:block}}</style>{markup}')
        page.screenshot(path=str(path), omit_background=alpha)
        if not alpha: Image.open(path).convert('RGB').save(path)

    master = store / 'icon-1024.png'
    render(svg(1024, 1024, f'<rect width="1024" height="1024" fill="{NAVY}"/>' + mark()), 1024, 1024, master)
    icon = Image.open(master)
    icon.resize((512, 512), Image.LANCZOS).save(store / 'icon-512.png')

    fg = root / 'assets/foreground.png'
    render(svg(1024, 1024, mark(0.82)), 1024, 1024, fg, alpha=True)
    fore = Image.open(fg).convert('RGBA')
    for d, s in {'mdpi':48,'hdpi':72,'xhdpi':96,'xxhdpi':144,'xxxhdpi':192}.items():
        icon.resize((s, s), Image.LANCZOS).save(res / f'mipmap-{d}/ic_launcher.png')
        icon.resize((s, s), Image.LANCZOS).save(res / f'mipmap-{d}/ic_launcher_round.png')
        n = s * 108 // 48
        fore.resize((n, n), Image.LANCZOS).save(res / f'mipmap-{d}/ic_launcher_foreground.png')
    for f in glob.glob(str(res / 'drawable*/splash.png')):
        w, h = Image.open(f).size
        canvas = Image.new('RGB', (w, h), '#F7F9FC')
        n = min(w, h) // 3
        tile = f'<rect width="1024" height="1024" rx="230" fill="{NAVY}"/>' + mark()
        render(svg(1024, 1024, tile), 1024, 1024, fg.with_name('splash-mark.png'), alpha=True)
        m = Image.open(fg.with_name('splash-mark.png')).convert('RGBA').resize((n, n), Image.LANCZOS)
        canvas.paste(m, ((w-n)//2, (h-n)//2), m)
        canvas.save(f)

    tiles = ''.join(f'<rect x="{x}" y="{y}" width="56" height="56" rx="12" fill="{c}"/>' for x,y,c in
        [(690,100,'#46ADA9'),(752,100,'#46ADA9'),(814,100,'#46ADA9'),(814,162,'#46ADA9'),(628,224,'#D0AE7A'),(690,224,'#D0AE7A'),(628,286,'#D0AE7A'),(690,286,'#D0AE7A'),
         (814,286,'#EA5455'),(876,286,'#EA5455'),(876,348,'#EA5455'),(938,348,'#EA5455'),(752,348,'#6F8FBF')])
    ghost = ''.join(f'<rect x="{628+c*62}" y="{100+r*62}" width="56" height="56" rx="12" fill="#fff" opacity=".07"/>' for r in range(5) for c in range(6))
    render(svg(1024, 500, f'<rect width="1024" height="500" fill="{NAVY}"/>{ghost}{tiles}'
        '<text x="72" y="236" font-family="Manrope,Inter,sans-serif" font-weight="800" font-size="88" fill="#fff">SlateBlock</text>'
        '<text x="76" y="296" font-family="Manrope,Inter,sans-serif" font-weight="600" font-size="32" fill="#B4C8E6">Calm 8×8 block puzzle</text>'), 1024, 500, store / 'feature-graphic-1024x500.png')
    browser.close()
