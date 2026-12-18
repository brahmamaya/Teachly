"""Turn the <text> of the physics cover SVGs into letter shapes, so they look the same on every device
(Inter and Liberation Serif are not on phones or boards, and an SVG shown as a picture cannot load fonts).

Like the other covers, each letter is drawn once (GLYPHS: its outline, 100 units to the em) and placed with
<use>, so a letter that repeats costs a few bytes.
"""
import re
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

FILES = {
    ('Inter', '500', 'normal'): '/usr/share/fonts/opentype/inter/Inter-Medium.otf',
    ('Inter', '600', 'normal'): '/usr/share/fonts/opentype/inter/Inter-SemiBold.otf',
    ('Liberation Serif', '400', 'italic'): '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf',
    ('Liberation Serif', '400', 'normal'): '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
}
_cache = {}
GLYPHS = {}  # '@<font>:<glyph>' -> outline (100 units to the em, y down)


def font(key):
    if key not in _cache:
        t = TTFont(FILES[key])
        _cache[key] = (t.getGlyphSet(), t.getBestCmap(), t['head'].unitsPerEm, t['hmtx'])
    return _cache[key]


def fmt(v, n=2):
    s = f'{v:.{n}f}'.rstrip('0').rstrip('.')
    return '0' if s in ('-0', '') else s


def attr(tag, name, default=None):
    m = re.search(rf'\s{name}="([^"]*)"', tag)
    return m.group(1) if m else default


def unesc(s):
    return s.replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&amp;', '&')


def runs(text_el):
    """[(size, dx, dy, string)] for the text's tspans (or the bare text)."""
    inner = re.match(r'<text[^>]*>(.*)</text>', text_el, re.S).group(1)
    out = []
    if '<tspan' not in inner:
        return [(None, 0.0, 0.0, unesc(inner))]
    for m in re.finditer(r'<tspan([^>]*)>(.*?)</tspan>', inner, re.S):
        a = m.group(1)
        out.append((attr(a, 'font-size'), float(attr(a, 'dx', '0')), float(attr(a, 'dy', '0')), unesc(m.group(2))))
    rest = re.sub(r'<tspan[^>]*>.*?</tspan>', '', inner, flags=re.S).strip()
    assert not rest, rest
    return out


def convert(el):
    head = re.match(r'<text[^>]*>', el).group(0)
    key = (attr(head, 'font-family'), attr(head, 'font-weight', '400'), attr(head, 'font-style', 'normal'))
    gs, cmap, upm, hmtx = font(key)
    base = attr(head, 'font-size')
    ls = float(attr(head, 'letter-spacing', '0'))
    anchor = attr(head, 'text-anchor', 'start')
    x0, y0 = float(attr(head, 'x')), float(attr(head, 'y'))
    # Lay out every glyph: (name, x, y, size)
    glyphs, x, y = [], 0.0, 0.0
    for size, dx, dy, s in runs(el):
        sz = float(size or base)
        x += dx
        y += dy
        for ch in s:
            name = cmap[ord(ch)]
            glyphs.append((name, x, y, sz))
            x += hmtx[name][0] / upm * sz + ls
    width = x - ls if glyphs else 0.0  # no spacing after the last letter (as the reference renders)
    shift = {'start': 0.0, 'middle': -width / 2, 'end': -width}[anchor]
    uses = []
    for name, gx, gy, sz in glyphs:
        ref = f'@{key[0]}{key[1]}{key[2]}:{name}'.replace(' ', '')
        if ref not in GLYPHS:
            pen = SVGPathPen(gs, lambda v: fmt(v, 1))
            gs[name].draw(TransformPen(pen, (100 / upm, 0, 0, -100 / upm, 0, 0)))
            GLYPHS[ref] = pen.getCommands()
        if GLYPHS[ref]:
            k = fmt(sz / 100, 4)
            uses.append(f'<use xlink:href="#{ref}" transform="matrix({k} 0 0 {k} {fmt(x0 + shift + gx)} {fmt(y0 + gy)})"/>')
    paint = ''.join(f' {a}="{attr(head, a)}"' for a in ('fill', 'fill-opacity') if attr(head, a) is not None)
    return f'<g{paint}>{"".join(uses)}</g>'
