"""Original hybrid trailer score for the 16:9 film (made here: no samples, no borrowed melody), in stereo.
104 bpm, D minor. A pulsing synth bass pumped by the kick, layered kick + taiko drums, big hybrid impacts with sub
drops, metallic hits, a ticking clock for tension, wide supersaw strings (pad + spiccato ostinato), distorted
brass braams, a wordless choir, risers with a reversed cymbal, all through a long stereo hall and a glue compressor.
Sections follow the film (intro, quiet room, the drop, the powers, the build, the last line, the end card).
    score(seconds, sample_rate) -> array shape (2, n)
"""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

BPM = 104
BEAT = 60 / BPM
BAR = 4 * BEAT
rng = np.random.default_rng(21)


def f(note):
    names = {'C': -9, 'C#': -8, 'D': -7, 'D#': -6, 'E': -5, 'F': -4, 'F#': -3, 'G': -2, 'G#': -1, 'A': 0, 'A#': 1, 'B': 2}
    return 440.0 * 2 ** ((names[note[:-1]] + 12 * (int(note[-1]) - 4)) / 12)


def saw(fr, t):
    return 2 * ((fr * t) % 1) - 1


def filt(x, sr, lo=None, hi=None, order=2):
    if lo and hi:
        sos = butter(order, [lo, hi], btype='band', fs=sr, output='sos')
    elif lo:
        sos = butter(order, lo, btype='high', fs=sr, output='sos')
    else:
        sos = butter(order, hi, btype='low', fs=sr, output='sos')
    return sosfilt(sos, x, axis=-1)


def env(n, sr, a, r):
    t = np.arange(n) / sr
    d = n / sr
    return np.minimum(1, t / max(a, 1e-4)) * np.clip((d - t) / max(r, 1e-4), 0, 1)


class Bus:
    """a stereo track: sounds are placed with a pan; send() gives a copy for the reverb"""
    def __init__(self, dur, sr):
        self.sr = sr
        self.x = np.zeros((2, int(sr * (dur + 4))))

    def add(self, sig, at, gain=1.0, pan=0.0):
        sig = np.asarray(sig)
        if sig.ndim == 1:
            sig = np.stack([sig * np.sqrt(0.5 * (1 - pan)), sig * np.sqrt(0.5 * (1 + pan))]) * np.sqrt(2)
        i = int(at * self.sr)
        if i >= self.x.shape[1]:
            return
        s0 = max(0, -i)
        j = min(self.x.shape[1], i + sig.shape[1])
        self.x[:, max(0, i):j] += sig[:, s0: s0 + j - max(0, i)] * gain


# ---------- instruments ----------
def supersaw(fr, n, sr, voices=7, spread=0.012):
    """seven detuned saws, split left/right: a wide string/synth body"""
    t = np.arange(n) / sr
    L = np.zeros(n)
    R = np.zeros(n)
    for v in range(voices):
        d = 1 + spread * (v - (voices - 1) / 2) / ((voices - 1) / 2)
        ph = rng.random()
        s = 2 * ((fr * d * t + ph) % 1) - 1
        if v % 2:
            L += s
        else:
            R += s
        if v == voices // 2:
            L += s * 0.5
            R += s * 0.5
    return np.stack([L, R]) / voices


def pad(chord, octv, d, sr, bright=1800, a=1.2, r=1.5):
    n = int(d * sr)
    x = sum(supersaw(f(c + str(octv)), n, sr) for c in chord)
    x = filt(x, sr, hi=bright, order=2)
    return x * env(n, sr, a, r)


def spiccato(fr, d, sr, bright=3000):
    n = int(d * sr)
    x = supersaw(fr, n, sr, 5, 0.008)
    x = filt(x, sr, hi=bright)
    e = np.exp(-np.arange(n) / sr * 14) * env(n, sr, 0.004, 0.02)
    return x * e


def pulse_note(fr, d, sr, cut):
    """a plucked synth bass note: the filter snaps open and closes"""
    n = int(d * sr)
    t = np.arange(n) / sr
    x = saw(fr, t) * 0.6 + saw(fr * 1.005, t) * 0.4 + np.sin(2 * np.pi * fr / 2 * t) * 0.6
    lo = filt(x, sr, hi=180)
    hi = filt(x, sr, hi=cut)
    k = np.exp(-t * 18)
    y = lo * (1 - k) + hi * k
    return np.tanh(y * 1.5) * env(n, sr, 0.003, 0.03)


def kick(sr, big=1.0):
    n = int(sr * 0.9)
    t = np.arange(n) / sr
    fr = 42 + 110 * np.exp(-t * 35)
    body = np.sin(2 * np.pi * np.cumsum(fr) / sr) * np.exp(-t * 4.5)
    click = filt(rng.normal(0, 1, n), sr, lo=2000) * np.exp(-t * 120) * 0.4
    return np.tanh((body * 1.4 + click) * big)


def taiko(sr, big=1.0):
    n = int(sr * 1.4)
    t = np.arange(n) / sr
    fr = 70 + 60 * np.exp(-t * 25)
    body = np.sin(2 * np.pi * np.cumsum(fr) / sr) * np.exp(-t * 6)
    skin = filt(rng.normal(0, 1, n), sr, 200, 1800) * np.exp(-t * 22) * 0.6
    return np.tanh((body + skin) * 1.3 * big)


def snare(sr):
    n = int(sr * 0.5)
    t = np.arange(n) / sr
    return filt(rng.normal(0, 1, n), sr, 900, 7000) * np.exp(-t * 12) * 0.8 + np.sin(2 * np.pi * 185 * t) * np.exp(-t * 28) * 0.5


def tick(sr):
    n = int(sr * 0.03)
    t = np.arange(n) / sr
    return (np.sin(2 * np.pi * 3200 * t) * 0.5 + filt(rng.normal(0, 1, n), sr, lo=4000)) * np.exp(-t * 300)


def impact(sr, big=1.0):
    """a hybrid trailer hit: distorted sub thump + noise burst + a sub drop tail"""
    n = int(sr * 4.0)
    t = np.arange(n) / sr
    sub = np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t * 6)) / sr) * np.exp(-t * 0.9)
    burst = filt(rng.normal(0, 1, n), sr, hi=3000) * np.exp(-t * 9)
    crack = filt(rng.normal(0, 1, n), sr, lo=3000) * np.exp(-t * 40) * 0.6
    return np.tanh((sub * 1.6 + burst * 0.8 + crack) * big) * 0.9


def metal(sr, base=180.0):
    """a metallic strike: inharmonic partials ringing out"""
    n = int(sr * 3.5)
    t = np.arange(n) / sr
    parts = [1.0, 2.76, 5.4, 8.93, 13.34, 3.9]
    x = sum(np.sin(2 * np.pi * base * p * t + rng.random() * 6) * np.exp(-t * (1.2 + i * 0.7)) / (1 + i) for i, p in enumerate(parts))
    return x * 0.6 + filt(rng.normal(0, 1, n), sr, lo=5000) * np.exp(-t * 30) * 0.3


def braam(chord, sr, d=3.5, power=1.0):
    n = int(d * sr)
    t = np.arange(n) / sr
    x = sum(supersaw(f(c + '2'), n, sr, 5, 0.006) for c in chord) + supersaw(f(chord[0] + '1'), n, sr, 3, 0.004) * 1.5
    lo = filt(x, sr, hi=300)
    hi = filt(x, sr, hi=2200)
    sw = np.clip(np.exp(-t * 1.1) * 1.4, 0, 1)
    y = lo * (1 - sw) + hi * sw
    return np.tanh(y * 2.2 * power) * env(n, sr, 0.04, 1.2) * 0.8


def choir(chord, octv, d, sr):
    n = int(d * sr)
    t = np.arange(n) / sr
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.1 * t)
    src = sum(np.stack([saw(f(c + str(octv)) * vib * m, t) for m in (0.995, 1.006)]) for c in chord)
    y = filt(src, sr, 600, 900) + filt(src, sr, 1000, 1300) * 0.6 + filt(src, sr, 2300, 2800) * 0.25
    return y * env(n, sr, 1.0, 1.4)


def riser(d, sr):
    n = int(d * sr)
    t = np.arange(n) / sr
    p = (t / d) ** 2.2
    noise = filt(rng.normal(0, 1, n), sr, lo=1500) * p
    tone = sum(saw(f('D3') * (1 + 1.8 * (t / d) ** 2) * m, t) for m in (1, 1.5, 2.01)) * 0.12 * p
    rev_cym = filt(rng.normal(0, 1, n), sr, lo=6000) * np.exp(-(d - t) * 2.5) * 0.6
    return noise * 0.5 + filt(tone, sr, hi=4000) + rev_cym


def heartbeat(sr):
    n = int(sr * 0.6)
    t = np.arange(n) / sr
    b = np.sin(2 * np.pi * 50 * t) * np.exp(-t * 16)
    out = b.copy()
    k = int(0.17 * sr)
    out[k:] += b[: n - k] * 0.7
    return out


def hall(sr, secs=3.2, seed=3):
    n = int(sr * secs)
    t = np.arange(n) / sr
    r = np.random.default_rng(seed)
    ir = np.stack([r.normal(0, 1, n), r.normal(0, 1, n)]) * np.exp(-t * 2.3)
    ir = filt(ir, sr, hi=5000)
    ir[:, : int(sr * 0.02)] = 0  # pre-delay
    return ir / np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))


CHORDS = [['D', 'F', 'A'], ['A#', 'D', 'F'], ['G', 'A#', 'D'], ['A', 'C#', 'E']]
ROOT = ['D', 'A#', 'G', 'A']


def score(dur, sr):
    dry = Bus(dur, sr)      # close sounds
    wet = Bus(dur, sr)      # what goes to the hall
    pulse = Bus(dur, sr)    # the bass pulse (pumped by the kick)
    kicks = []

    def level(t):
        pts = [(0, 0.5), (5.5, 0.45), (10.5, 0.55), (13.4, 0.62), (13.5, 0.0), (15.0, 0.0), (16.45, 0.8), (26, 0.85), (32, 0.9), (43.9, 1.0), (44.0, 0.0), (45.0, 0.3), (47.9, 1.0), (51, 1.0), (53.4, 1.0), (53.5, 0.5), (57, 0.55), (60, 0.5)]
        xs, ys = zip(*pts)
        return float(np.interp(t, xs, ys))

    # ---- intro: a braam and a metal strike under the title, ticking, a swell and a hit
    wet.add(braam(CHORDS[0], sr, 4.5, 1.2), 0.9, 0.55)
    dry.add(impact(sr, 1.0), 0.9, 0.7)
    wet.add(metal(sr, 150), 0.95, 0.35, -0.3)
    wet.add(choir(CHORDS[0], 4, 4.5, sr), 1.0, 0.3)
    for k in range(int(4.6 / (BEAT / 2))):
        dry.add(tick(sr), 1.2 + k * BEAT / 2, 0.12, 0.4 if k % 2 else -0.4)
    wet.add(riser(1.4, sr), 3.3, 0.35)
    dry.add(impact(sr, 0.9), 4.7, 0.6)

    # ---- the body, two bars per chord
    t = 5.5
    ci = 0
    while t < dur:
        lv = level(t)
        span = 2 * BAR
        chord, root = CHORDS[ci % 4], ROOT[ci % 4]
        if lv > 0.05:
            # pad (always), a little brighter as the energy rises
            wet.add(pad(chord, 3, span + 1.0, sr, 900 + 2200 * lv), t, 0.22 * (0.4 + lv))
            # bass pulse: 8ths when quiet, 16ths when it drives
            step = BEAT / 4 if lv > 0.6 else BEAT / 2
            k = 0
            while k * step < span - 1e-6:
                note = root + '1' if k % 8 == 0 else root + '2'
                pulse.add(pulse_note(f(note), step * 0.95, sr, 400 + 2600 * lv), t + k * step, 0.35 * (0.5 + lv))
                k += 1
            # ticking clock in the quiet room
            if lv < 0.6:
                for k2 in range(int(span / (BEAT / 2))):
                    dry.add(tick(sr), t + k2 * BEAT / 2, 0.08, 0.4 if k2 % 2 else -0.4)
            # spiccato strings above, from the board onwards
            if lv > 0.5:
                for k2 in range(int(span / (BEAT / 4))):
                    pat = [0, 0, 2, 0, 1, 0, 2, 1][k2 % 8]
                    note = chord[pat] + ('4' if lv > 0.88 else '3')
                    wet.add(spiccato(f(note), BEAT / 4 * 0.9, sr, 2000 + 3000 * lv), t + k2 * BEAT / 4, 0.09 * lv, -0.5 if k2 % 2 else 0.5)
            # drums
            for b in range(8):
                tb = t + b * BEAT
                if lv > 0.6 and b % 2 == 0:
                    dry.add(kick(sr, 0.8 + 0.4 * lv), tb, 0.75 * lv)
                    kicks.append(tb)
                if lv > 0.7 and b in (1, 5):
                    wet.add(taiko(sr, 0.9), tb + BEAT / 2, 0.4 * lv, -0.3)
                if lv > 0.85 and b % 4 == 3:
                    wet.add(snare(sr), tb, 0.45 * lv, 0.1)
                if lv > 0.88 and b == 7:
                    for j in range(4):
                        wet.add(taiko(sr, 0.7), tb + j * BEAT / 4, 0.25, 0.3 * (j - 1.5))
            # a braam on the first bar of every second chord when it drives
            if lv > 0.8 and ci % 2 == 0:
                wet.add(braam(chord, sr, span, 0.8), t, 0.25 * lv)
            if lv > 0.85:
                wet.add(choir(chord, 4, span + 0.8, sr), t, 0.12 * lv)
        else:
            n = int(span * sr)
            tt = np.arange(n) / sr
            dry.add(np.sin(2 * np.pi * f('D1') * tt) * env(n, sr, 0.3, 0.3) * 0.3, t)
        t += span
        ci += 1

    # ---- the drops, risers and the big moments
    for at in (13.7, 14.3, 44.15):
        dry.add(heartbeat(sr), at, 0.9)
    wet.add(riser(1.5, sr), 15.0, 0.5)
    dry.add(impact(sr, 1.3), 16.5, 1.0)
    wet.add(metal(sr, 120), 16.5, 0.4, 0.3)
    wet.add(braam(CHORDS[0], sr, 3.8, 1.3), 16.5, 0.6)
    for at in (20, 23, 26, 29, 32, 35, 38, 41):       # each power lands with a metal accent
        wet.add(metal(sr, 160 + (at % 7) * 12), at + 0.1, 0.18, 0.5 if at % 2 else -0.5)
    for k in range(16):                                  # the build: drums gathering speed
        dry.add(taiko(sr, 0.8 + k * 0.03), 45 + k * (3.0 / 16), 0.25 + k * 0.025, 0.4 * np.sin(k))
    wet.add(riser(3.0, sr), 45.0, 0.55)
    dry.add(impact(sr, 1.2), 48.0, 0.8)
    wet.add(choir(CHORDS[0], 4, 3.2, sr), 48.0, 0.25)
    dry.add(impact(sr, 1.5), 51.0, 1.1)
    wet.add(metal(sr, 110), 51.0, 0.45, -0.2)
    wet.add(braam(CHORDS[0], sr, 4.0, 1.5), 51.0, 0.75)
    wet.add(choir(CHORDS[0], 4, 4.5, sr), 51.0, 0.35)
    wet.add(riser(0.9, sr), 56.4, 0.4)
    dry.add(impact(sr, 1.3), 57.5, 0.9)
    wet.add(braam(CHORDS[0], sr, 3.2, 1.3), 57.5, 0.6)
    wet.add(metal(sr, 140), 57.5, 0.4, 0.2)

    # ---- the pulse pumps: it ducks on every kick and swells back
    pump = np.ones(pulse.x.shape[1])
    for kt in kicks:
        i = int(kt * sr)
        n = int(0.22 * sr)
        if i < len(pump):
            seg = 1 - 0.7 * np.exp(-np.arange(min(n, len(pump) - i)) / sr * 14)
            pump[i:i + len(seg)] = np.minimum(pump[i:i + len(seg)], seg)
    pulse.x *= pump

    # ---- mix: dry + pulse + a long hall on the wet bus (and a little on everything), then glue
    ir = hall(sr)
    w = wet.x + 0.25 * dry.x
    rev = np.stack([fftconvolve(w[0], ir[0])[: w.shape[1]], fftconvolve(w[1], ir[1])[: w.shape[1]]])
    mix = dry.x + pulse.x + wet.x * 0.8 + rev * 0.55
    # glue: a slow RMS compressor so it hits hard but holds together
    e = np.sqrt(sosfilt(butter(1, 3, 'low', fs=sr, output='sos'), np.mean(mix ** 2, axis=0)) + 1e-9)
    thr = np.percentile(e, 70)
    gain = np.where(e > thr, (thr / e) ** 0.5, 1.0)
    mix = mix * gain
    return mix[:, : int(dur * sr)]
