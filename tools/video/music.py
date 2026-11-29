"""Original background music for the how-to video (made here, so it is free of any copyright): a light, happy
ukulele-like tune (plucked strings, C-G-Am-F at 100 bpm), a soft bass, a gentle shaker, and a small "bloop" at the
start of every step (times from scenes.json). Fades in and out.
    python3 tools/video/music.py SECONDS scenes.json out.wav
"""
import json
import os
import sys
import wave

import numpy as np

SR = 44100
rng = np.random.default_rng(7)


def pluck(freq, dur, vol=0.3):
    """A plucked string (Karplus-Strong): sounds like a ukulele / soft guitar."""
    n = int(SR * dur)
    period = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, period)
    out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % period]
        buf[i % period] = 0.996 * 0.5 * (buf[i % period] + buf[(i + 1) % period])
    return out * vol


def tone(freq, dur, vol=0.2, attack=0.01, decay=6.0):
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, t / attack) * np.exp(-decay * t)
    return np.sin(2 * np.pi * freq * t) * env * vol


def note(name):
    names = {'C': -9, 'D': -7, 'E': -5, 'F': -4, 'G': -2, 'A': 0, 'B': 2}
    base = names[name[0]]
    octave = int(name[-1])
    return 440.0 * 2 ** ((base + 12 * (octave - 4)) / 12)


def add(mix, sig, at):
    i = int(at * SR)
    if i >= len(mix):
        return
    j = min(len(mix), i + len(sig))
    mix[i:j] += sig[: j - i]


def main():
    seconds = float(sys.argv[1])
    scenes = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else []
    out = sys.argv[3] if len(sys.argv) > 3 else 'music.wav'
    mix = np.zeros(int(SR * (seconds + 1)))
    beat = 60 / float(os.environ.get('BPM', 100))
    chords = [['C4', 'E4', 'G4'], ['G3', 'B3', 'D4'], ['A3', 'C4', 'E4'], ['F3', 'A3', 'C4']]
    bass = ['C3', 'G2', 'A2', 'F2']
    # a cheerful little melody over each 4-bar loop (pentatonic, so it never clashes)
    melody = [
        ['E5', None, 'G5', 'E5', 'D5', None, 'C5', None],
        ['D5', None, 'B4', 'D5', 'G5', None, None, None],
        ['C5', None, 'E5', 'C5', 'A4', None, 'C5', None],
        ['A4', None, 'C5', 'D5', 'C5', None, None, None],
    ]
    t = 0.0
    bar = 0
    while t < seconds:
        ch = chords[bar % 4]
        # strum pattern: down, down-up, up-down-up
        for k, off in enumerate([0, 1, 1.5, 2.5, 3, 3.5]):
            for s, nm in enumerate(ch):
                add(mix, pluck(note(nm) * 2, 0.9, 0.11 if k % 2 == 0 else 0.07), t + off * beat + s * 0.012)
        add(mix, tone(note(bass[bar % 4]), 1.8, 0.16, decay=1.6), t)
        add(mix, tone(note(bass[bar % 4]), 1.0, 0.10, decay=2.5), t + 2 * beat)
        if bar >= 2:  # the melody joins after the intro
            for i, nm in enumerate(melody[bar % 4]):
                if nm:
                    add(mix, tone(note(nm), 0.5, 0.07, decay=5) + tone(note(nm) * 2, 0.5, 0.015, decay=8), t + i * beat / 2)
        # shaker on the off-beats
        for i in range(8):
            if i % 2:
                n = rng.normal(0, 1, int(SR * 0.05)) * np.exp(-np.linspace(0, 9, int(SR * 0.05))) * 0.025
                add(mix, n, t + i * beat / 2)
        t += 4 * beat
        bar += 1
    # a soft "bloop" at each step
    for sc in scenes:
        at = float(sc.get('at', 0))
        if at <= 0:
            continue
        f = np.linspace(520, 880, int(SR * 0.12))
        ph = 2 * np.pi * np.cumsum(f) / SR
        b = np.sin(ph) * np.exp(-np.linspace(0, 6, len(f))) * 0.12
        add(mix, b, at)
    # gentle fade in / out, then keep it well under clipping
    mix = mix[: int(SR * seconds)]
    fade = int(SR * 1.5)
    mix[:fade] *= np.linspace(0, 1, fade)
    mix[-fade * 2 :] *= np.linspace(1, 0, fade * 2)
    mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.6
    stereo = np.stack([mix, np.roll(mix, int(SR * 0.008))], axis=1)
    data = (stereo * 32767).astype(np.int16)
    with wave.open(out, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


if __name__ == '__main__':
    main()
