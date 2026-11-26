import io, os, sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

FD = os.path.join(os.path.dirname(__file__), "fonts")
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

_cache = {}
def font(file, axes):
    key = (file, tuple(sorted(axes.items())))
    if key not in _cache:
        f = TTFont(os.path.join(FD, file))
        if "fvar" in f:
            f = instancer.instantiateVariableFont(f, axes)
        buf = io.BytesIO(); f.save(buf); data = buf.getvalue()
        _cache[key] = (TTFont(io.BytesIO(data)), hb.Font(hb.Face(data)))
    return _cache[key]

def text(file, axes, s, size, x, y, fill, tracking=0.0, anchor="start"):
    tt, hf = font(file, axes)
    upm = tt["head"].unitsPerEm
    b = hb.Buffer(); b.add_str(s); b.guess_segment_properties()
    hb.shape(hf, b, {"kern": True, "liga": True})
    gs = tt.getGlyphSet(); order = tt.getGlyphOrder()
    k = size / upm; pen_x = 0; parts = []
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        sp = SVGPathPen(gs)
        gs[order[info.codepoint]].draw(TransformPen(sp, (k, 0, 0, -k, pen_x + pos.x_offset * k, -pos.y_offset * k)))
        parts.append(sp.getCommands())
        pen_x += pos.x_advance * k + tracking * size
    width = pen_x - tracking * size
    if anchor == "middle": x -= width / 2
    return f'<path transform="translate({x:.2f} {y:.2f})" fill="{fill}" d="{" ".join(parts)}"/>', width

SERIF = ("Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf", {"wght": 600, "opsz": 72, "SOFT": 100, "WONK": 0})
SANS = ("Manrope%5Bwght%5D.ttf", {"wght": 700})
SANS_M = ("Manrope%5Bwght%5D.ttf", {"wght": 600})

NAVY, GOLD, GOLD_TXT, WHITE, CREAM = "#12284A", "#D9A63A", "#B8862A", "#FFFFFF", "#F6F1E7"

# "L" mark: a navy L whose foot turns into a gold rising tick — growth, approval, progress
def mark(p, a):
    return f'''<path d="M22 12 V104 H66" fill="none" stroke="{p}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M66 104 L88 72" fill="none" stroke="{a}" stroke-width="17" stroke-linecap="round"/>
<circle cx="99" cy="50" r="11.5" fill="{a}"/>'''

def svg(w, h, body, bg=None, scale=2):
    bgr = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w*scale}" height="{h*scale}">{bgr}{body}</svg>'

def stacked(dark=False, tagline=False):
    p, a = (WHITE, GOLD) if dark else (NAVY, GOLD)
    W = 420
    name, _ = text(*SERIF, "Lalas", 76, W/2, 238, WHITE if dark else NAVY, tracking=-0.01, anchor="middle")
    sub, _ = text(*SANS, "CONSULTANCY", 19, W/2 + 4, 276, GOLD if dark else GOLD_TXT, tracking=0.42, anchor="middle")
    tag = ""
    if tagline:
        tag, _ = text(*SANS_M, "I AM YOUR CONSULTANT", 11, W/2 + 2, 314, "#C9B98F" if dark else "#6B778A", tracking=0.34, anchor="middle")
    H = 340 if tagline else 310
    return svg(W, H, f'<g transform="translate({W/2-64} 26)">{mark(p, a)}</g>{name}{sub}{tag}', NAVY if dark else None)

def horizontal(dark=False):
    p, a = (WHITE, GOLD) if dark else (NAVY, GOLD)
    name, wn = text(*SERIF, "Lalas", 66, 160, 84, WHITE if dark else NAVY, tracking=-0.01)
    sub, ws = text(*SANS, "CONSULTANCY", 15.5, 163, 118, GOLD if dark else GOLD_TXT, tracking=0.42)
    W = int(160 + max(wn, ws) + 30)
    return svg(W, 144, f'<g transform="translate(20 12)">{mark(p, a)}</g>{name}{sub}', NAVY if dark else None)

def icon():
    return svg(160, 160, f'<rect width="160" height="160" rx="36" fill="{NAVY}"/><g transform="translate(25 25) scale(0.9)">{mark(WHITE, GOLD)}</g>', None, scale=4)

files = {"lalas-logo-stacked": stacked(), "lalas-logo-stacked-dark": stacked(True),
         "lalas-logo-stacked-tagline": stacked(tagline=True), "lalas-logo-stacked-tagline-dark": stacked(True, True),
         "lalas-logo-horizontal": horizontal(), "lalas-logo-horizontal-dark": horizontal(True),
         "lalas-icon-app": icon(), "lalas-mark": svg(120, 120, mark(NAVY, GOLD), None, scale=4)}
for f, s in files.items():
    open(os.path.join(OUT, f + ".svg"), "w").write(s)
print("done")
