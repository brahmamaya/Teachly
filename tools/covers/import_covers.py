"""Bring the notebook cover pictures into the app.

    python3 tools/covers/import_covers.py <folder that holds physica-covers, physica-covers-chemistry, ...>

For each of the 12 subject folders it reads covers.json and the svg/ pictures, and writes
src/ui/coverlist.ts (names and colours, in picker order) and src/ui/coverpack.bin (all 360 pictures, gzip of
one line of letter shapes joined by tabs, then one line per cover: <id><tab><drawing>):
- every letter shape is kept once for all covers ("g"), and the covers point to it (#g<n>);
- a run of letters on one line, `<use>` after `<use>`, is written as {size y|n x,n x,...};
- the hidden metadata and titles are left out (they are not drawn).
covers.ts turns a cover back into the same SVG (coverSVG). The physics pictures still have live <text>
(Inter / Liberation Serif, which phones and boards do not have, and a picture cannot load fonts), so their text
is turned into letter shapes first (text2path.py, needs fonttools and those fonts).
"""
import gzip
import json
from itertools import groupby
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from text2path import GLYPHS, convert  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / 'src/ui/coverpack.bin'
LIST = ROOT / 'src/ui/coverlist.ts'

# tab id, tab name, folder (in picker order)
SUBJECTS = [
    ('phy', 'Physics', 'physica-covers'),
    ('che', 'Chemistry', 'physica-covers-chemistry'),
    ('mat', 'Maths', 'physica-covers-maths'),
    ('his', 'History', 'physica-covers-history'),
    ('geo', 'Geography', 'physica-covers-geography'),
    ('soc', 'Social science', 'physica-covers-social-science'),
    ('dra', 'Drawing', 'physica-covers-drawing'),
    ('zoo', 'Zoology', 'physica-covers-zoology'),
    ('bot', 'Botany', 'physica-covers-botany'),
    ('eng', 'English', 'physica-covers-english'),
    ('com', 'Computer', 'physica-covers-computer'),
    ('eco', 'Economics', 'physica-covers-economics'),
]


def mix(a, b, t):
    """Colour a..b at t (0..1), as #rrggbb."""
    pa = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    pb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(x + (y - x) * t):02x}' for x, y in zip(pa, pb))


GLYPH = {}  # outline -> its number in the pack
USE = re.compile(r'<use xlink:href="#g(\d+)" transform="matrix\(([-\d.]+) 0 0 \2 ([-\d.]+) ([-\d.]+)\)"/>')


def pack(svg):
    """The cover's drawing, with shared letter shapes and short letter runs (see the top of this file)."""
    svg = re.sub(r'<metadata>.*?</metadata>|<title>.*?</title>', '', svg, flags=re.S)
    local = {}
    def keep(m):
        local[m.group(1)] = GLYPH.setdefault(m.group(2), len(GLYPH))
        return ''
    svg = re.sub(r'<path id="([^"]+)" d="([^"]*)"/>', keep, svg)
    for ref, d in GLYPHS.items():
        local[ref] = GLYPH.setdefault(d, len(GLYPH))
    svg = re.sub(r'xlink:href="#([^"]+)"', lambda m: f'xlink:href="#g{local[m.group(1)]}"' if m.group(1) in local else m.group(0), svg)
    svg = re.sub(r'transform="translate\(([-\d.]+) ([-\d.]+)\)scale\(([-\d.]+)\)"', r'transform="matrix(\3 0 0 \3 \1 \2)"', svg)
    body = re.match(r'\s*<svg [^>]*>(.*)</svg>\s*$', svg, re.S).group(1).replace('<defs></defs>', '').replace('<defs/>', '')
    body = re.sub(r'>\s+<', '><', body).strip()
    assert not re.search(r'[{}\t\n]', body) and not re.search(r'id="g\d', body)
    def run(m):
        out, uses = [], USE.findall(m.group(0))
        for _, same in groupby(uses, key=lambda u: (u[1], u[3])):
            same = list(same)
            if len(same) == 1:
                n, k, x, y = same[0]
                out.append(f'<use xlink:href="#g{n}" transform="matrix({k} 0 0 {k} {x} {y})"/>')
            else:
                out.append('{%s %s|%s}' % (same[0][1], same[0][3], ','.join(f'{n} {x}' for n, _, x, _ in same)))
        return ''.join(out)
    return re.sub(rf'(?:{USE.pattern})+', run, body)


def main(src):
    src = Path(src)
    groups, covers = [], {}
    for gid, gname, folder in SUBJECTS:
        man = json.loads((src / folder / 'covers.json').read_text())
        assert man['size'] == [1600, 1200] and man['title_zone'] == {'x0': 128, 'y0': 560, 'x1': 740, 'y1': 1110}, folder
        rows = []
        for c in sorted(man['covers'], key=lambda c: c['number']):
            svg = (src / folder / c['files']['svg']).read_text()
            svg = re.sub(r'<text[\s>].*?</text>', lambda m: convert(m.group(0)), svg, flags=re.S)
            assert '<text' not in svg and '<image' not in svg and '<script' not in svg and 'href="http' not in svg, c['id']
            covers[c['id']] = pack(svg)
            GLYPHS.clear()
            g0, g1 = c['gradient']
            # base: the colour the picture's gradient has near its lower right (under a tall cover's fade)
            rows.append([c['id'], c['name'], g0, mix(g0, g1, 0.8), c['spine']])
        assert len(rows) == 30, folder
        groups.append((gid, gname, rows))
    body = ',\n'.join(
        f"  {{ id: '{gid}', name: '{gname}', covers: [\n"
        + ',\n'.join('    ' + json.dumps(r, ensure_ascii=False) for r in rows)
        + '\n  ] }'
        for gid, gname, rows in groups
    )
    LIST.write_text(
        '// Made by tools/covers/import_covers.py: do not edit by hand.\n'
        '// Per subject: [id, name, first colour, base colour, spine colour]; the picture is in coverpack.bin.\n'
        'export const COVER_SUBJECTS: { id: string; name: string; covers: [string, string, string, string, string][] }[] = [\n'
        + body
        + ',\n];\n'
    )
    text = '\n'.join(['\t'.join(GLYPH)] + [f'{i}\t{b}' for i, b in covers.items()])
    PACK.write_bytes(gzip.compress(text.encode(), 9, mtime=0))
    print('covers:', len(covers), 'letter shapes:', len(GLYPH), 'bytes:', len(text.encode()), 'packed:', PACK.stat().st_size)


if __name__ == '__main__':
    main(sys.argv[1])
