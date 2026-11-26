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

# ---- marks, drawn in a 120x120 box. p = primary colour, a = accent ----
def mark_path(p, a):  # "The Crossroads": a Y (Your) that forks; gold branch + dot = you rising
    return f'''<path d="M60 110 V68 L32 34" fill="none" stroke="{p}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M60 68 L80 44" fill="none" stroke="{a}" stroke-width="16" stroke-linecap="round"/>
<circle cx="95" cy="24" r="11" fill="{a}"/>'''

def mark_star(p, a):  # "North Star": an i whose dot is a guiding star
    return f'''<rect x="49" y="58" width="22" height="54" rx="11" fill="{p}"/>
<path d="M60 4 C62.5 24 68 29.5 86 32 C68 34.5 62.5 40 60 60 C57.5 40 52 34.5 34 32 C52 29.5 57.5 24 60 4 Z" fill="{a}"/>'''

def mark_break(p, a):  # "Breakthrough": a C (Consultant) with growth breaking out of the circle
    return f'''<path d="M73 22.1 A42 42 0 1 0 99.9 49" fill="none" stroke="{p}" stroke-width="15" stroke-linecap="round"/>
<path d="M50 72 L102 20" fill="none" stroke="{a}" stroke-width="13" stroke-linecap="round"/>
<path d="M83 20 H102 V39" fill="none" stroke="{a}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>'''

CONCEPTS = {"crossroads": mark_path, "northstar": mark_star, "breakthrough": mark_break}

def svg(w, h, body, bg=None, scale=2):
    bgr = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w*scale}" height="{h*scale}">{bgr}{body}</svg>'

def horizontal(mark, dark=False):
    p, a = (WHITE, GOLD) if dark else (NAVY, GOLD)
    small, _ = text(*SANS, "I AM YOUR", 17, 162, 54, GOLD if dark else GOLD_TXT, tracking=0.38)
    big, wb = text(*SERIF, "Consultant", 58, 158, 108, WHITE if dark else NAVY, tracking=-0.01)
    W = int(158 + wb + 28)
    return svg(W, 144, f'<g transform="translate(20 12)">{mark(p, a)}</g>{small}{big}', NAVY if dark else None)

def stacked(mark, dark=False):
    p, a = (WHITE, GOLD) if dark else (NAVY, GOLD)
    W = 420
    small, _ = text(*SANS, "I AM YOUR", 18, W/2 + 3, 198, GOLD if dark else GOLD_TXT, tracking=0.38, anchor="middle")
    big, _ = text(*SERIF, "Consultant", 64, W/2, 258, WHITE if dark else NAVY, tracking=-0.01, anchor="middle")
    tag, _ = text(*SANS_M, "ADVICE  ·  STRATEGY  ·  GROWTH", 11, W/2 + 2, 296, "#C9B98F" if dark else "#6B778A", tracking=0.3, anchor="middle")
    return svg(W, 320, f'<g transform="translate({W/2-60} 30)">{mark(p, a)}</g>{small}{big}{tag}', NAVY if dark else None)

def icon(mark):
    return svg(160, 160, f'<rect width="160" height="160" rx="36" fill="{NAVY}"/><g transform="translate(26 24) scale(0.9)">{mark(WHITE, GOLD)}</g>', None, scale=4)

def mark_only(mark):
    return svg(120, 120, mark(NAVY, GOLD), None, scale=4)

for name, m in CONCEPTS.items():
    d = os.path.join(OUT, name); os.makedirs(d, exist_ok=True)
    files = {"logo-horizontal": horizontal(m), "logo-horizontal-dark": horizontal(m, True),
             "logo-stacked": stacked(m), "logo-stacked-dark": stacked(m, True),
             "icon-app": icon(m), "mark": mark_only(m)}
    for f, s in files.items():
        open(os.path.join(d, f + ".svg"), "w").write(s)
print("done")
