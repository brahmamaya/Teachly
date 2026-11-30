"""Sound for the 16:9 film (60 s): the female voice-over placed on the exact time of each subtitle, a trailer music bed
(the original score in score16.py) and sound effects on every cut and hit, with the bed ducked under the voice.
Voice: Kokoro-82M (Apache-2.0), voice af_nicole blended with af_bella, via kokoro-onnx; everything else is made here from plain waves.
    KOKORO=dir-with-kokoro.onnx-and-voices.bin  python tools/video/film16-sound.py out.wav
(run with a Python that has kokoro-onnx and soundfile installed)
"""
import importlib.util
import os
import sys
import wave

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('fs', os.path.join(HERE, 'film-sound.py'))
fs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fs)
SR = fs.SR
DUR = 60.0

# (time it starts in the film, words, speed, breath before) — times are the subtitles' times in film16.html
VO = [
    (5.6, 'She was always... the smartest one...', 0.9, True), (8.9, 'in every room.', 0.88, False),
    (10.8, 'But the board...', 0.78, True), (13.55, 'never kept up.', 0.8, False),
    (15.3, 'And then...', 0.74, True), (16.6, 'she picked up the pen.', 0.84, False),
    (20.1, 'Shapes... obeyed.', 0.82, False),
    (23.1, 'Light... followed her hand.', 0.84, False),
    (26.1, 'Mistakes... vanished.', 0.82, False),
    (29.1, 'Equations... became graphs.', 0.86, False),
    (32.1, 'Every line... straight.', 0.84, False),
    (35.1, 'Every circle... perfect.', 0.84, False),
    (38.1, 'All eyes... on one point.', 0.84, False),
    (41.1, 'Nothing... too small to see.', 0.86, False),
    (43.95, 'One board.', 0.86, True), (45.05, 'Every.', 0.8, False), (46.05, 'Single.', 0.8, False), (47.05, 'Tool.', 0.78, False),
    (48.3, 'The classroom...', 0.74, True), (51.05, 'answers to her.', 0.72, False),
    (53.8, 'One app... every screen.', 0.8, True), (57.7, 'Physica Notes.', 0.78, True),
]
rng = np.random.default_rng(5)


def VOICE(k):
    """voice 3 (af_nicole) with some body from af_bella: the same low, close voice, firmer and less breathy"""
    return 0.7 * k.get_voice_style('af_nicole') + 0.3 * k.get_voice_style('af_bella')


def onepole(x, cut, sr=SR):
    a = 1 - np.exp(-2 * np.pi * cut / sr)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += a * (x[i] - acc)
        y[i] = acc
    return y


def trim(a, sr):
    """cut the silence the voice model leaves before and after a line (keeps 30 ms either side)"""
    idx = np.where(np.abs(a) > 0.02 * np.max(np.abs(a)))[0]
    if not len(idx):
        return a
    return a[max(0, idx[0] - int(sr * 0.03)): idx[-1] + int(sr * 0.03)]


def voice_track():
    """every line rendered by the voice model and laid at its time, then warmed, given air, compressed and a hall"""
    from kokoro_onnx import Kokoro
    d = os.environ.get('KOKORO', '.')
    k = Kokoro(os.path.join(d, 'kokoro.onnx'), os.path.join(d, 'voices.bin'))
    out = np.zeros(int(SR * (DUR + 2)))
    for at, text, speed, br in VO:
        a, sr = k.create(text, voice=VOICE(k), speed=speed, lang='en-us')
        a = trim(a, sr)
        a = np.interp(np.arange(int(len(a) * SR / sr)) / SR, np.arange(len(a)) / sr, a.astype(np.float64))
        if br:  # a soft breath just before the line
            n = int(SR * 0.42)
            t = np.arange(n) / SR
            b = onepole(rng.normal(0, 1, n), 2600) - onepole(rng.normal(0, 1, n), 500)
            fs.add(out, b * np.sin(np.pi * t / 0.42) ** 2 * 0.015, at - 0.45)
        fs.add(out, a, at)
    x = out - onepole(out, 75)
    x = x + 0.75 * (onepole(x, 230) - onepole(x, 90))
    x = x + 0.35 * (x - onepole(x, 3000) - (x - onepole(x, 7000)))
    air = x - onepole(x, 5000)
    x = x + 0.12 * np.roll(air, int(SR * 0.012))
    x = x / (np.max(np.abs(x)) + 1e-9)
    x = np.tanh(x * 2.6) / np.tanh(2.6)
    n = int(SR * 2.4)
    t = np.arange(n) / SR
    ir = onepole(rng.normal(0, 1, n) * np.exp(-t * 3.0), 3200)
    ir /= np.sqrt(np.sum(ir ** 2))
    m = len(x) + n
    wet = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)[: len(x)]
    swell = np.full(len(x), 0.12)
    swell[int(SR * 51.0):] = 0.26
    return (x + wet * swell)[: int(SR * DUR)]


def note(f, d, vol, a=0.6, r=1.5):
    t = np.arange(int(SR * d)) / SR
    s = sum(fs.saw(f * m, t) for m in (0.997, 1.0, 1.004))
    env = np.minimum(1, t / a) * np.minimum(1, (d - t) / r)
    return fs.lowpass(s * env, 600) * vol


def bed():
    x = np.zeros(int(SR * (DUR + 3)))
    t = np.arange(len(x)) / SR
    # effects
    fs.add(x, fs.whoosh(1.6, 150, 6000), 0.0, 0.5)
    fs.add(x, fs.braaam(3.2, 41.2), 1.0, 0.8)
    fs.add(x, fs.shimmer(), 2.6, 0.9)
    for at in (5.2, 38.0, 56.6):
        fs.add(x, fs.whoosh(0.9, 400, 9000), at - 0.3, 0.7)            # light burns
    n = int(SR * 0.9)
    tt = np.arange(n) / SR
    scratch = fs.lowpass(rng.normal(0, 1, n), 5000) * (0.5 + 0.5 * np.sin(tt * 60) ** 2) * 0.12
    fs.add(x, scratch, 10.95)                                            # chalk on the board
    fs.add(x, fs.snap(), 11.9, 1.0)                                      # it snaps
    for at in (13.3, 53.2):
        fs.add(x, fs.whoosh(1.2, 100, 1500), at, 0.8)                    # smoke
    fs.add(x, fs.heartbeat(), 13.8, 0.9)
    fs.add(x, fs.heartbeat(), 14.4, 0.7)
    fs.add(x, fs.whoosh(1.4, 200, 8000), 15.1, 0.5)                      # the spark
    fs.add(x, fs.shimmer(), 15.4, 0.6)
    fs.add(x, fs.braaam(), 16.5, 1.0)                                    # the pen
    for at in (20, 26, 32, 41):                                          # glitch cuts
        for j in range(5):
            b = rng.normal(0, 1, int(SR * 0.05))
            fs.add(x, np.sign(b) * (np.abs(b) > 0.8) * 0.4, at - 0.2 + j * 0.09)
    for at in (23, 29, 35, 45):
        fs.add(x, fs.whoosh(0.5, 600, 9000), at - 0.25, 0.8)            # whip pans
    for at in (20.1, 23.1, 26.1, 29.1, 32.1, 35.1, 38.1, 41.1):
        fs.add(x, fs.thud(), at, 0.55)                                   # each word lands
    fs.add(x, fs.heartbeat(), 44.2, 0.9)
    for k2 in range(12):                                                 # drums gathering speed
        fs.add(x, fs.tom(100 + k2 * 4), 45 + k2 * 0.25, 0.5 + k2 * 0.03)
    rt = fs.T(3.0)
    fs.add(x, fs.lowpass(rng.normal(0, 1, len(rt)), 300 + 9000 * (rt / 3) ** 2) * (rt / 3) ** 2 * 0.8, 45.0)
    fs.add(x, fs.thud(1.4, 80, 30), 48.0, 0.9)                           # zoom through
    for at in (48.5, 48.8, 49.1, 49.4):                                  # the lamps click on
        c = rng.normal(0, 1, int(SR * 0.03)) * np.exp(-np.arange(int(SR * 0.03)) / SR * 200)
        fs.add(x, c * 0.5, at)
    fs.add(x, fs.braaam(3.4, 38.9), 51.0, 1.2)                           # the last line
    fs.add(x, fs.thud(1.6, 70, 30), 51.0, 0.9)
    for at in (53.6, 54.0, 54.4):
        fs.add(x, fs.thud(0.8, 120, 50), at, 0.35)                       # the devices appear
    fs.add(x, fs.braaam(3.0, 41.2), 57.5, 0.8)
    fs.add(x, fs.shimmer(2.5), 58.3, 1.0)
    return fs.reverb(x[: int(SR * DUR)])


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'film16.wav'
    vo = voice_track()
    # the original orchestral trailer score (score16_orch.py: real instrument samples + the hybrid layer) carries the music; the film's effects sit on top of it
    sys.path.insert(0, HERE)
    from score16_orch import score
    music = score(DUR, SR)
    fx = bed()
    fx = fx / (np.max(np.abs(fx)) + 1e-9)
    music = music / (np.max(np.abs(music)) + 1e-9)
    b = music + fx[None, :] * 0.45
    # as loud as a trailer bed: about -16 dB RMS where it plays (the loud hits are caught by the limiter below)
    b = b / (np.sqrt(np.mean(b[:, np.abs(b[0]) > 1e-4] ** 2)) + 1e-9) * 10 ** (-16 / 20)
    # duck the music under the voice: the voice's own band (300 Hz - 5 kHz) much more than the lows and the top
    from scipy.signal import butter, sosfilt
    env = onepole(np.abs(vo), 6)
    env = np.clip(env / (np.percentile(env, 99) + 1e-9) * 2.5, 0, 1)
    env = onepole(env, 4)
    low = sosfilt(butter(2, 300, 'low', fs=SR, output='sos'), b, axis=-1)
    mid = sosfilt(butter(2, [300, 5000], 'band', fs=SR, output='sos'), b, axis=-1)
    top = b - low - mid
    b = low * (1 - 0.3 * env) + mid * (1 - 0.75 * env) + top * (1 - 0.45 * env)
    vo = vo / (np.max(np.abs(vo)) + 1e-9) * 0.75
    mix = b + vo[None, :]
    fade = int(SR * 0.8)
    mix[:, -fade:] *= np.linspace(1, 0, fade)
    mix = np.tanh(mix * 1.1) * 0.95
    with wave.open(out, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((mix.T * 32767).astype(np.int16).tobytes())


if __name__ == '__main__':
    main()
