"""Original trailer score for the 16:9 film (made here, no samples, no borrowed melody): 104 bpm in D minor, a
driving low-string ostinato, taiko drums, brass swells, a wordless choir and risers, following the film's sections
(intro, quiet room, the drop, the powers, the build, the last line, the end card).
Used by film16-sound.py: score(seconds, sample_rate) -> mono numpy array.
"""
import numpy as np
from scipy.signal import butter, sosfilt

BPM = 104
BEAT = 60 / BPM
rng = np.random.default_rng(21)


def f(note):
    """frequency of a note name such as 'D2' or 'A#3'"""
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
    return sosfilt(sos, x)


def add(mix, sig, at, sr, gain=1.0):
    i = int(at * sr)
    if i >= len(mix) or i + len(sig) <= 0:
        return
    s0 = max(0, -i)
    j = min(len(mix), i + len(sig))
    mix[max(0, i):j] += sig[s0: s0 + j - max(0, i)] * gain


def env(n, sr, a, r, total=None):
    t = np.arange(n) / sr
    d = n / sr if total is None else total
    return np.minimum(1, t / max(a, 1e-4)) * np.clip((d - t) / max(r, 1e-4), 0, 1)


# chords, one per two bars: Dm - Bb - Gm - A
CHORDS = [['D', 'F', 'A'], ['A#', 'D', 'F'], ['G', 'A#', 'D'], ['A', 'C#', 'E']]
ROOT = ['D', 'A#', 'G', 'A']


def string_note(fr, d, sr, bright=1800):
    n = int(d * sr)
    t = np.arange(n) / sr
    x = sum(saw(fr * m, t) for m in (0.996, 1.0, 1.005))
    return filt(x, sr, hi=bright) * env(n, sr, 0.005, 0.08)


def brass(chord, octv, d, sr, power=1.0):
    n = int(d * sr)
    t = np.arange(n) / sr
    x = sum(saw(f(c + str(octv)) * m, t) for c in chord for m in (0.997, 1.003)) + saw(f(chord[0] + str(octv - 1)), t)
    # the filter opens and closes like a brass section swelling
    lo = filt(x, sr, hi=400)
    hi = filt(x, sr, hi=2600)
    swell = np.clip(np.sin(np.pi * np.minimum(1, t / d)) * 1.3, 0, 1) ** 1.5
    y = lo * (1 - swell) + hi * swell
    return np.tanh(y * 0.6 * power) * env(n, sr, 0.25, 0.6)


def choir(chord, octv, d, sr):
    n = int(d * sr)
    t = np.arange(n) / sr
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t)
    src = sum(saw(f(c + str(octv)) * vib * m, t) for c in chord for m in (0.995, 1.0, 1.006))
    # an "ah" vowel: three formant bands
    y = filt(src, sr, 600, 900) * 1.0 + filt(src, sr, 1000, 1300) * 0.6 + filt(src, sr, 2300, 2800) * 0.25
    return y * env(n, sr, 0.8, 1.2)


def taiko(sr, big=1.0):
    n = int(sr * 1.6)
    t = np.arange(n) / sr
    fr = 48 + 70 * np.exp(-t * 28)
    body = np.sin(2 * np.pi * np.cumsum(fr) / sr) * np.exp(-t * 3.2)
    skin = filt(rng.normal(0, 1, n), sr, hi=1400) * np.exp(-t * 30) * 0.5
    return np.tanh((body + skin) * 1.6 * big)


def snare(sr):
    n = int(sr * 0.4)
    t = np.arange(n) / sr
    return (filt(rng.normal(0, 1, n), sr, 900, 6000) * np.exp(-t * 14) + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.6) * 0.6


def riser(d, sr):
    n = int(d * sr)
    t = np.arange(n) / sr
    x = filt(rng.normal(0, 1, n), sr, lo=2000) * (t / d) ** 2.2
    tone = sum(saw(f('D3') * (1 + 1.5 * (t / d) ** 2) * m, t) for m in (1, 1.5, 2)) * 0.15 * (t / d) ** 2
    return x * 0.5 + filt(tone, sr, hi=3000)


def score(dur, sr):
    mix = np.zeros(int(sr * (dur + 3)))
    bar = 4 * BEAT

    def level(t):
        """how hard the music plays at time t (0..1), shaped to the film"""
        pts = [(0, 0.55), (5.5, 0.5), (10.5, 0.55), (13.4, 0.6), (13.5, 0.05), (15.0, 0.05), (16.4, 0.7), (20, 0.75), (32, 0.85), (43.9, 0.9), (44.0, 0.05), (45.0, 0.1), (47.9, 1.0), (51, 1.0), (53.4, 0.95), (53.5, 0.55), (57, 0.6), (60, 0.5)]
        xs, ys = zip(*pts)
        return float(np.interp(t, xs, ys))

    # intro: a deep brass swell and a timpani roll into the title
    add(mix, brass(CHORDS[0], 2, 5.0, sr, 1.4), 0.2, sr, 0.5)
    add(mix, choir(CHORDS[0], 4, 5.2, sr), 0.4, sr, 0.35)
    for k in range(24):
        add(mix, taiko(sr, 0.4 + k / 40), 0.6 + k * 0.17, sr, 0.10 + k * 0.012)
    add(mix, taiko(sr, 1.4), 4.7, sr, 0.9)

    # the body: from the classroom to the end card, chord by chord
    t = 5.5
    ci = 0
    while t < dur:
        lv = level(t)
        chord, root = CHORDS[ci % 4], ROOT[ci % 4]
        span = 2 * bar
        if lv > 0.08:
            # low-string ostinato: 16ths on the root with an octave jump on the last of each four
            step = BEAT / 4 if lv > 0.6 else BEAT / 2
            k = 0
            while k * step < span:
                tt = t + k * step
                note = root + ('3' if k % 4 == 3 else '2')
                acc = 1.0 if k % 4 == 0 else 0.6
                add(mix, string_note(f(note), step * 0.9, sr, 1200 + 1400 * lv), tt, sr, 0.10 * acc * (0.5 + lv))
                k += 1
            # choir and brass on the chord
            add(mix, choir(chord, 4, span + 0.8, sr), t, sr, 0.16 * lv)
            if lv > 0.65:
                add(mix, brass(chord, 3, span, sr, 0.6 + lv), t, sr, 0.22 * lv)
            # drums: taiko on 1 and 3 (and fills when it is loud), a snare on 4 when very loud
            for b in range(8):
                tb = t + b * BEAT
                if b % 2 == 0:
                    add(mix, taiko(sr, 0.7 + 0.6 * lv), tb, sr, 0.35 * lv)
                if lv > 0.8 and b % 4 == 3:
                    add(mix, snare(sr), tb, sr, 0.35 * lv)
                if lv > 0.85 and b == 7:
                    for j in range(4):
                        add(mix, taiko(sr, 0.6), tb + j * BEAT / 4, sr, 0.18)
        else:
            # the drops: only a sub drone so the silence is felt
            n = int(span * sr)
            tt = np.arange(n) / sr
            add(mix, np.sin(2 * np.pi * f('D1') * tt) * env(n, sr, 0.3, 0.3) * 0.25, t, sr)
        t += span
        ci += 1

    # risers into the big moments
    for at, d in ((15.0, 1.5), (45.0, 3.0), (56.3, 0.9)):
        add(mix, riser(d, sr), at, sr, 0.4)
    # the last line and the end: a held chord with everything
    add(mix, brass(CHORDS[0], 2, 4.0, sr, 1.6), 51.0, sr, 0.6)
    add(mix, choir(CHORDS[0], 4, 5.0, sr), 51.0, sr, 0.3)
    add(mix, brass(CHORDS[0], 2, 3.2, sr, 1.4), 57.5, sr, 0.5)
    add(mix, choir(CHORDS[0], 5, 3.0, sr), 57.5, sr, 0.22)
    return mix[: int(dur * sr)]
