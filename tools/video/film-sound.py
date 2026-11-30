"""Original trailer sound for the 30 s film (made here from plain waves and noise, so it is free of any copyright): a dark
drone, clock ticks, the chalk snap, heartbeats, the spark, deep brass "BRAAAM" hits, thuds on every power, drums and a
riser under the fast cuts, a cut to silence, the last big hit and a bright shimmer under the title. Times match film.html.
    python3 tools/video/film-sound.py out.wav
"""
import sys
import wave

import numpy as np

SR = 48000
DUR = 30.0
rng = np.random.default_rng(11)
T = lambda d: np.arange(int(SR * d)) / SR


def lowpass(x, cut):
    """one-pole low-pass; `cut` may be one number or a curve (Hz) as long as x"""
    cut = np.broadcast_to(np.asarray(cut, float), x.shape)
    a = 1 - np.exp(-2 * np.pi * cut / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def saw(f, t):
    return 2 * ((f * t) % 1) - 1


def add(mix, sig, at, gain=1.0):
    i = int(at * SR)
    j = min(len(mix), i + len(sig))
    if i < len(mix):
        mix[i:j] += sig[: j - i] * gain


def braaam(d=3.2, root=43.65):
    """the deep brass hit: detuned saws on a root, its octave and fifth, the filter opening then closing, saturated"""
    t = T(d)
    s = sum(saw(root * m * (1 + dt), t) for m in (1, 2, 1.5, 0.5) for dt in (-0.004, 0.0, 0.005))
    env = np.minimum(1, t / 0.06) * np.exp(-t * 0.9)
    cut = 180 + 1400 * np.exp(-t * 2.2) * np.minimum(1, t / 0.08)
    s = lowpass(s * env, cut)
    s = np.tanh(s * 1.6)
    sub = np.sin(2 * np.pi * root * t) * np.exp(-t * 0.8) * 0.9
    return (s * 0.55 + sub) * 0.9


def thud(d=1.2, f0=90, f1=38):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t * 12)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4)
    n = rng.normal(0, 1, len(t)) * np.exp(-t * 40) * 0.25
    return np.tanh((s + lowpass(n, 1800)) * 1.4)


def tick(hi=True):
    t = T(0.05)
    return rng.normal(0, 1, len(t)) * np.exp(-t * 160) * (0.35 if hi else 0.25) + np.sin(2 * np.pi * (2400 if hi else 1900) * t) * np.exp(-t * 120) * 0.2


def heartbeat():
    t = T(0.5)
    b = lambda: np.sin(2 * np.pi * 52 * t) * np.exp(-t * 18)
    out = b()
    out[int(0.16 * SR):] += b()[: len(t) - int(0.16 * SR)] * 0.7
    return out


def whoosh(d=0.8, f0=300, f1=4000):
    t = T(d)
    n = rng.normal(0, 1, len(t))
    env = np.sin(np.pi * t / d) ** 2
    return lowpass(n, f0 + (f1 - f0) * (t / d)) * env * 1.4


def snap():
    t = T(0.25)
    n = rng.normal(0, 1, len(t))
    return (n - lowpass(n, 2500)) * np.exp(-t * 35) * 0.9


def tom(f=110):
    t = T(0.6)
    fr = f * (1 + 0.6 * np.exp(-t * 25))
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 7) + rng.normal(0, 1, len(t)) * np.exp(-t * 60) * 0.3


def shimmer(d=2.0):
    t = T(d)
    s = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * (1.5 + k * 0.4)) for k, f in enumerate((1318.5, 1975.5, 2637, 3951)))
    return s * np.minimum(1, t / 0.01) * 0.12


def reverb(x, secs=2.6, wet=0.3):
    t = T(secs)
    ir = rng.normal(0, 1, len(t)) * np.exp(-t * 3.2)
    ir = lowpass(ir, 3000)
    ir /= np.sqrt(np.sum(ir ** 2))
    n = len(x) + len(ir)
    y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(ir, n), n)[: len(x)]
    return x + y * wet


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'film.wav'
    mix = np.zeros(int(SR * (DUR + 1)))
    t = np.arange(len(mix)) / SR

    # the dark drone under everything, swelling, with a hole of silence at 6.1-7.2 and 23-24
    drone = sum(saw(f * (1 + dt), t) for f in (36.7, 55.0, 73.4) for dt in (-0.003, 0.003))
    drone = lowpass(drone, 220 + 120 * np.sin(t * 0.4) ** 2) * 0.18
    gate = np.ones_like(t)
    for a, b in ((6.05, 7.3), (23.0, 24.1)):
        gate[(t > a) & (t < b)] = 0.0
    gate = lowpass(gate, 6)
    swell = 0.4 + 0.6 * np.clip(t / 9, 0, 1)
    mix += drone * gate * swell

    for k in range(8):                                   # a slow clock in the empty room
        add(mix, tick(k % 2 == 0), 0.3 + k * 0.5, 0.5)
    add(mix, snap(), 4.75, 1.0)                          # the chalk breaks
    add(mix, heartbeat(), 6.35, 0.9)
    add(mix, heartbeat(), 6.95, 0.9)
    add(mix, whoosh(1.5, 200, 7000), 7.45, 0.45)         # the spark wakes
    add(mix, braaam(), 9.0, 1.0)                         # BRAAAM: the pen
    for at in (11.3, 13.05, 17.05):
        add(mix, thud(), at, 0.8)
    add(mix, whoosh(0.7, 500, 6000), 15.0, 0.8)          # the laser
    add(mix, thud(), 15.1, 0.7)
    # the fast cuts: a tom on every cut, more drums each time, a rising noise
    for k in range(6):
        at = 19.0 + k * 0.62
        add(mix, tom(95 + k * 6), at, 0.75)
        for j in range(1, 1 + k // 2):
            add(mix, tom(130), at + j * 0.62 / (1 + k // 2), 0.45)
    rt = T(4.0)
    riser = lowpass(rng.normal(0, 1, len(rt)), 300 + 8000 * (rt / 4) ** 2) * (rt / 4) ** 2 * 0.9
    add(mix, riser, 19.0)
    add(mix, heartbeat(), 23.25, 0.9)
    add(mix, heartbeat(), 23.75, 0.6)
    add(mix, braaam(3.0, 41.2) * 0.4, 24.1, 1.0)         # a low swell back into the room
    add(mix, braaam(3.4, 38.9), 27.0, 1.25)              # the last, biggest hit
    add(mix, thud(1.6, 70, 30), 27.0, 0.9)
    add(mix, shimmer(), 28.55, 1.0)

    mix = reverb(mix[: int(SR * DUR)])
    fade = int(SR * 0.4)
    mix[-fade:] *= np.linspace(1, 0, fade)
    mix = np.tanh(mix / (np.max(np.abs(mix)) + 1e-9) * 1.4) * 0.92
    stereo = np.stack([mix, np.roll(mix, int(SR * 0.011))], axis=1)
    with wave.open(out, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype(np.int16).tobytes())


if __name__ == '__main__':
    main()
