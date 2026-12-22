"""Bring the notebook cover pictures into the app.

    python3 tools/covers/import_covers.py <folder that holds physica-covers, physica-covers-chemistry, ...>

For each of the 12 subject folders it reads covers.json, copies svg/<name>.svg to src/ui/coverart/<id>.svg (then run tools/covers/to-webp.cjs) and
writes src/ui/coverlist.ts (names and colours, in picker order). The physics pictures still have live <text>
(Inter / Liberation Serif, which phones and boards do not have, and a picture cannot load fonts), so their text
is turned into outlines first (text2path.py, needs fonttools and those fonts).
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from text2path import convert  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/ui/coverart'
LIST = ROOT / 'src/ui/coverlist.ts'
# the cover numbers kept (also in src/ui/covers.ts, which maps the others to the one before)
KEEP = {1, 3, 7, 9, 13, 15, 19, 21, 25, 27}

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


def main(src):
    src = Path(src)
    OUT.mkdir(parents=True, exist_ok=True)
    for old in [*OUT.glob('*.svg'), *OUT.glob('*.webp')]:
        old.unlink()
    groups = []
    for gid, gname, folder in SUBJECTS:
        man = json.loads((src / folder / 'covers.json').read_text())
        assert man['size'] == [1600, 1200] and man['title_zone'] == {'x0': 128, 'y0': 560, 'x1': 740, 'y1': 1110}, folder
        rows = []
        # 10 of each set of 30 (owner, 21 Dec: the app was too big); every topic family keeps a cover
        for c in sorted((c for c in man['covers'] if c['number'] in KEEP), key=lambda c: c['number']):
            svg = (src / folder / c['files']['svg']).read_text()
            svg = re.sub(r'<c2pa:manifest>.*?</c2pa:manifest>', '', svg, flags=re.S).replace(' xmlns:c2pa="http://c2pa.org/manifest"', '')
            svg = re.sub(r'<text[\s>].*?</text>', lambda m: convert(m.group(0)), svg, flags=re.S)
            assert '<text' not in svg and '<image' not in svg and '<script' not in svg and 'href="http' not in svg, c['id']
            (OUT / f"{c['id']}.svg").write_text(svg)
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
        '// Per subject: [id, name, first colour, base colour, spine colour]; the picture is coverart/<id>.webp.\n'
        'export const COVER_SUBJECTS: { id: string; name: string; covers: [string, string, string, string, string][] }[] = [\n'
        + body
        + ',\n];\n'
    )
    print('covers:', sum(len(r) for _, _, r in groups))


if __name__ == '__main__':
    main(sys.argv[1])
