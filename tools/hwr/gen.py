# Makes training lines for the handwriting line reader: text drawn with free handwriting fonts (OFL, word by word with
# uneven gaps, slant, wobble) and lines built from real handwritten EMNIST letters. Every line is cut to its ink, scaled
# to 32 px high (28 px of ink) and, mostly, redrawn with even strokes like the app's pen (see src/hwr/line.ts).
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from skimage.morphology import skeletonize
from scipy.ndimage import distance_transform_edt

D = '/tmp/hf/'
CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 =+-/().,?!:'"
W10 = json.load(open(D + 'english-words-10.json')); W20 = json.load(open(D + 'english-words-20.json')); W35 = json.load(open(D + 'english-words-35.json'))
PHY = open(D + 'physics.txt').read().split()
VARS = list('xyzabcvutmFEPVIRQkgnhfrsdpqwAB') + ['v0', 'x1', 'x2', 'm1', 'm2']

def num():
    r = random.random()
    if r < 0.4: return str(random.randint(0, 99))
    if r < 0.7: return f'{random.randint(0, 99)}.{random.randint(0, 99)}'
    if r < 0.85: return str(random.randint(100, 9999))
    return f'{random.randint(1, 9)}/{random.randint(2, 9)}'

def word():
    r = random.random()
    w = random.choice(W10) if r < 0.45 else random.choice(PHY) if r < 0.7 else random.choice(W20) if r < 0.88 else random.choice(W35)
    w = ''.join(c for c in w if c in CHARS)
    c = random.random()
    if c < 0.15: w = w.capitalize()
    elif c < 0.2: w = w.upper()
    return w or 'a'

def formula():
    v = lambda: random.choice(VARS)
    t = random.choice([
        lambda: f'{v()} = {v()}{v()}', lambda: f'{v()} = {v()} + {v()}{v()}', lambda: f'{v()} = {num()}',
        lambda: f'{v()} = {num()} {random.choice(["m", "s", "kg", "N", "J", "m/s", "W", "V", "A"])}',
        lambda: f'{num()} + {num()} = {num()}', lambda: f'({v()} + {v()})', lambda: f'{v()} - {v()} = {num()}',
        lambda: f'{num()}{v()} + {num()} = {num()}', lambda: f'{v()}/{v()}', lambda: f'{v()} = {v()}/{v()}',
        lambda: num(), lambda: f'Q{random.randint(1, 30)}.', lambda: f'{random.randint(1, 20)}) {word()}',
    ])
    return t()

FORMULA_P = float(os.environ.get('FORMULA_P', '0.22'))
def line_text():
    r = random.random()
    if r < FORMULA_P:
        s = formula()
        if random.random() < 0.5: s = s.replace(' = ', '=').replace(' + ', '+').replace(' - ', '-')  # written tight: F=ma
    else:
        n = random.choice([1, 1, 2, 2, 3, 3, 4, 5])
        ws = [word() for _ in range(n)]
        if random.random() < 0.15: ws.insert(random.randint(0, len(ws)), num())
        s = ' '.join(ws)
        if random.random() < 0.15: s += random.choice('.,?!:')
    while len(s) > 30 and ' ' in s: s = s[:s.rindex(' ')]
    return s[:30].strip() or 'a'

FONTS = sorted(os.listdir(D + 'fonts'))
HOLD = set(FONTS[::11])  # held out for testing
TRAIN_FONTS = [f for f in FONTS if f not in HOLD]
_fc = {}
def font(name, size):
    k = (name, size)
    if k not in _fc: _fc[k] = ImageFont.truetype(D + 'fonts/' + name, size)
    return _fc[k]

def render_font(text, fname):
    size = 64
    f = font(fname, size)
    words = text.split(' ')
    ims = []
    for w in words:
        bb = f.getbbox(w)
        im = Image.new('L', (bb[2] - bb[0] + 20, int(size * 1.8)), 0)
        ImageDraw.Draw(im).text((10 - bb[0], int(size * 0.3)), w, font=f, fill=255)
        dy = int(random.gauss(0, size * 0.04)); sc = random.uniform(0.92, 1.08)
        if sc != 1: im = im.resize((max(1, int(im.width * sc)), max(1, int(im.height * sc))))
        ims.append((im, dy))
    gap = lambda: int(size * random.uniform(0.25, 0.75))
    W = sum(i.width for i, _ in ims) + sum(gap() for _ in ims) + 20; H = int(size * 2.2)
    out = Image.new('L', (W, H), 0); x = 10
    for im, dy in ims:
        out.paste(im, (x, int(size * 0.1) + dy), im); x += im.width + gap()
    return np.asarray(out)

EM = None
def emnist():
    global EM
    if EM is None:
        import gzip, struct
        with gzip.open('/tmp/em/emnist-byclass-train-images-idx3-ubyte.gz') as f: d = f.read()
        n = struct.unpack('>I', d[4:8])[0]; X = np.frombuffer(d, np.uint8, offset=16).reshape(n, 28, 28).transpose(0, 2, 1)
        with gzip.open('/tmp/em/emnist-byclass-train-labels-idx1-ubyte.gz') as f: Y = np.frombuffer(f.read(), np.uint8, offset=8)
        m = [chr(int(l.split()[1])) for l in open('/tmp/em/emnist-byclass-mapping.txt')]
        EM = {c: X[Y == i] for i, c in enumerate(m)}
    return EM

TALL = set('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789bdfhklt')
DESC = set('gpqy')
def render_emnist(text):
    em = emnist(); U = 48
    sym_font = random.choice(TRAIN_FONTS)
    pieces = []; x = 10
    for ch in text:
        if ch == ' ': x += int(U * random.uniform(0.45, 0.9)); continue
        if ch in em:
            g = em[ch][random.randrange(len(em[ch]))]
            ys, xs = np.nonzero(g > 40)
            if not len(xs): continue
            g = g[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            if ch in TALL: top, h = 0, 1.0
            elif ch in DESC: top, h = 0.42, 0.9
            elif ch == 'j': top, h = 0.15, 1.15
            elif ch == 'i': top, h = 0.15, 0.85
            else: top, h = 0.42, 0.58
            h *= random.uniform(0.9, 1.1); hp = max(3, int(U * h)); wp = max(2, int(g.shape[1] * hp / g.shape[0]))
            im = Image.fromarray(g).resize((wp, hp))
            pieces.append((im, x, int(U * (top + random.uniform(-0.04, 0.04)))))
            x += wp + int(U * random.uniform(0.04, 0.2))
        else:
            f = font(sym_font, int(U * 1.3)); bb = f.getbbox(ch)
            im = Image.new('L', (bb[2] - bb[0] + 4, bb[3] - bb[1] + 4), 0); ImageDraw.Draw(im).text((2 - bb[0], 2 - bb[1]), ch, font=f, fill=255)
            asc = font(sym_font, int(U * 1.3)).getbbox('H')
            pieces.append((im, x, int(U + (bb[1] - asc[3]))))
            x += im.width + int(U * random.uniform(0.05, 0.2))
    out = Image.new('L', (x + 10, U * 3), 0)
    for im, px, py in pieces: out.paste(im, (px, py + U // 2), im)
    return np.asarray(out)

def shear(a):
    im = Image.fromarray(a); s = random.uniform(-0.35, 0.3); ang = random.uniform(-2.5, 2.5)
    w, h = im.size
    im = im.transform((w + int(abs(s) * h), h), Image.AFFINE, (1, s, -s * h if s > 0 else 0, 0, 1, 0), resample=Image.BILINEAR)
    return np.asarray(im.rotate(ang, resample=Image.BILINEAR, expand=True))

def normalize(a, even):
    """Cut to the ink, scale so the ink is 28 px high in a 32 px line (made at 4x, then averaged down), even strokes
    (thin to a skeleton and redraw lw px wide) when asked."""
    ys, xs = np.nonzero(a > 60)
    if not len(xs): return None
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    k = 112 / a.shape[0]; w = max(4, int(a.shape[1] * k))
    big = np.zeros((128, w + 16), np.uint8)
    im = np.asarray(Image.fromarray(a).resize((w, 112), Image.BILINEAR))
    big[8:120, 8:8 + w] = im
    if even:
        sk = skeletonize(big > 110)
        r = random.uniform(1.6, 3.2) * 2
        big = (distance_transform_edt(~sk) <= r).astype(np.uint8) * 255
    W = big.shape[1] // 4
    small = big[:, :W * 4].reshape(32, 4, W, 4).mean((1, 3))
    if W > 512: small = np.asarray(Image.fromarray(small.astype(np.uint8)).resize((512, 32), Image.BILINEAR)).astype(np.float32)
    m = small.max()
    return (small * (255 / max(m, 1))).astype(np.uint8) if m > 0 else None

def sample(test=False):
    while True:
        t = line_text()
        if random.random() < 0.3: a = render_emnist(t)
        else: a = render_font(t, random.choice(sorted(HOLD) if test else TRAIN_FONTS))
        a = shear(a)
        n = normalize(a, random.random() < 0.75)
        if n is not None and n.shape[1] >= 8: return n, t

if __name__ == '__main__':
    seed, count, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    test = len(sys.argv) > 4
    random.seed(seed); np.random.seed(seed)
    ims, labels = [], []
    for i in range(count):
        a, t = sample(test); ims.append(a); labels.append(t)
    widths = np.array([a.shape[1] for a in ims], np.int32)
    np.savez(out, data=np.concatenate([a.T.ravel() for a in ims]), widths=widths, labels=np.array(labels))
