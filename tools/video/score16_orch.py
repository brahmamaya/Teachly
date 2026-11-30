"""Orchestral trailer score for the 16:9 film: a piece written here (no borrowed melody) as MIDI, played by real
instrument samples (FluidR3 GM soundfont, MIT licence) through fluidsynth, with the hybrid layer from score16.py
(pumping bass, impacts, sub drops, metal hits, braams, risers) on top, a long hall and glue.
104 bpm, D minor: Dm - Bb - Gm - A. A lonely piano motif in the dark room, low strings and timpani growing, a full
orchestra with taiko and a horn theme for the powers, the build, and the last line.
    score(seconds, sample_rate) -> array shape (2, n)          (needs fluidsynth and the FluidR3 soundfont)
"""
import os
import subprocess
import tempfile
import wave

import mido
import numpy as np
from scipy.signal import fftconvolve

import score16 as hy

BPM = 104
BEAT = 60 / BPM
BAR = 4 * BEAT
TPB = 480
SF2 = os.environ.get('SF2', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
CH = {'piano': (0, 0), 'strings': (1, 48), 'trem': (2, 44), 'celli': (3, 42), 'basses': (4, 43), 'horns': (5, 60),
      'trombones': (6, 57), 'tuba': (7, 58), 'choir': (8, 52), 'timpani': (10, 47), 'taiko': (11, 116), 'brass': (12, 61),
      'pizz': (13, 45), 'violins': (14, 49), 'oohs': (15, 53), 'drums': (9, None)}
CHORDS = [['D', 'F', 'A'], ['A#', 'D', 'F'], ['G', 'A#', 'D'], ['A', 'C#', 'E']]
ROOT = ['D', 'A#', 'G', 'A']
PC = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}


def m(name, octv):
    return 12 * (octv + 1) + PC[name]


def level(t):
    pts = [(0, 0.5), (5.5, 0.4), (10.5, 0.55), (13.4, 0.62), (13.5, 0.0), (15.0, 0.0), (16.45, 0.8), (26, 0.85), (32, 0.9), (43.9, 1.0), (44.0, 0.0), (45.0, 0.35), (47.9, 1.0), (51, 1.0), (53.4, 1.0), (53.5, 0.45), (57, 0.55), (60, 0.5)]
    xs, ys = zip(*pts)
    return float(np.interp(t, xs, ys))


def write_midi(dur, path):
    ev = []  # (time s, channel, kind, a, b)

    hr = np.random.default_rng(9)

    def note(inst, pitch, at, d, vel):
        """a note played by a person: a few ms early or late, a little softer or harder"""
        ch = CH[inst][0]
        at = max(0.0, at + hr.normal(0, 0.006))
        ev.append((at, ch, 'on', pitch, int(np.clip(vel + hr.normal(0, 5), 1, 127))))
        ev.append((at + d, ch, 'off', pitch, 0))

    def cc(inst, ctrl, at, value):
        ev.append((at, CH[inst][0], 'cc', ctrl, int(np.clip(value, 0, 127))))

    def swell(inst, at, d, a, b, steps=24):
        """expression (CC11) rising from a to b over d seconds: the section grows through the chord"""
        for k in range(steps + 1):
            cc(inst, 11, at + d * k / steps, a + (b - a) * (k / steps) ** 1.5)

    def run(inst, at, d, octv, up=True, vel=100):
        """a fast scale run in D minor into a hit"""
        scale = ['D', 'E', 'F', 'G', 'A', 'A#', 'C#']
        n = 16
        for k in range(n):
            i = k if up else n - 1 - k
            note(inst, m(scale[i % 7], octv + i // 7), at + k * d / n, d / n * 0.9, vel)

    def chord_notes(inst, chord, octv, at, d, vel):
        for c in chord:
            note(inst, m(c, octv), at, d, vel)

    # intro: low strings and tremolo swell, timpani roll, a horn chord under the title
    chord_notes('strings', CHORDS[0], 3, 0.6, 4.8, 70)
    note('basses', m('D', 2), 0.6, 4.8, 90)
    chord_notes('trem', CHORDS[0], 4, 1.0, 4.4, 55)
    chord_notes('choir', CHORDS[0], 4, 1.2, 4.2, 60)
    chord_notes('horns', CHORDS[0], 3, 1.0, 3.8, 80)
    for k in range(28):
        note('timpani', m('D', 2), 1.0 + k * 0.13, 0.12, 40 + k * 3)
    note('timpani', m('D', 2), 4.7, 1.5, 127)
    ev.append((4.7, 9, 'on', 49, 120))  # crash
    ev.append((6.0, 9, 'off', 49, 0))

    t = 5.5
    ci = 0
    motif = [('D', 5), ('A', 4), ('F', 4), ('A', 4), ('E', 5), ('A', 4), ('F', 4), ('A', 4)]
    theme = [  # an original horn theme for the climax (pitch, octave, beats)
        ('D', 4, 2), ('A', 4, 1), ('G', 4, 1), ('F', 4, 2), ('E', 4, 2),
        ('D', 4, 1), ('F', 4, 1), ('A', 4, 1), ('D', 5, 1), ('C#', 5, 4),
    ]
    while t < dur:
        lv = level(t)
        span = 2 * BAR
        chord, root = CHORDS[ci % 4], ROOT[ci % 4]
        if lv > 0.05:
            # every section breathes: it grows through the two bars of the chord
            for inst in ('strings', 'violins', 'horns', 'choir', 'oohs', 'trem'):
                swell(inst, t, span, 55 + 40 * lv, 90 + 37 * lv)
            # sustained strings and choir; basses on the root
            chord_notes('strings', chord, 3, t, span, 50 + 60 * lv)
            note('basses', m(root, 1 if root in ('A#', 'A') else 2), t, span, 60 + 60 * lv)
            if lv > 0.5:
                chord_notes('choir', chord, 4, t, span, 40 + 70 * lv)
            # the dark room: a lonely piano motif and pizzicato
            if lv < 0.6:
                for k in range(16):
                    p, o = motif[k % 8]
                    if p == 'E' and ci % 4 == 1:
                        p = 'D'
                    note('piano', m(p, o), t + k * BEAT / 2, BEAT / 2, 58)
                for k in range(8):
                    note('pizz', m(root, 2), t + k * BEAT, BEAT / 2, 55)
            # violins high above: 16ths on the chord when it drives, long notes when it waits
            if lv >= 0.8:
                pat = [0, 1, 2, 1, 0, 2, 1, 2]
                for k in range(32):
                    note('violins', m(chord[pat[k % 8]], 5), t + k * BEAT / 4, BEAT / 4 * 0.75, 70 + 40 * lv)
            elif lv > 0.5:
                chord_notes('violins', chord, 5, t, span, 50 + 40 * lv)
            if lv > 0.6:
                chord_notes('oohs', chord, 4, t, span, 50 + 50 * lv)
            # driving celli 16ths when it moves
            if lv >= 0.6:
                for k in range(32):
                    p = root if k % 4 != 3 else chord[1]
                    note('celli', m(p, 2 if p in ('D', 'C#', 'E') else 2), t + k * BEAT / 4, BEAT / 4 * 0.8, 70 + 50 * lv + (12 if k % 4 == 0 else 0))
            # brass: horns hold, trombones and tuba stab on 1 and the & of 2
            if lv > 0.75:
                chord_notes('horns', chord, 3, t, span, 70 + 50 * lv)
                for b2 in (0, 1.5, 4, 5.5):
                    chord_notes('trombones', chord, 3, t + b2 * BEAT, BEAT * 0.7, 80 + 40 * lv)
                    note('tuba', m(root, 1), t + b2 * BEAT, BEAT * 0.7, 90 + 30 * lv)
            # percussion
            for b in range(8):
                tb = t + b * BEAT
                if lv > 0.6 and b % 2 == 0:
                    note('taiko', 48, tb, 0.5, 90 + 35 * lv)
                    ev.append((tb, 9, 'on', 36, int(80 + 40 * lv)))
                    ev.append((tb + 0.2, 9, 'off', 36, 0))
                if lv > 0.8 and b % 4 == 3:
                    ev.append((tb, 9, 'on', 38, 100)); ev.append((tb + 0.2, 9, 'off', 38, 0))
                if lv > 0.7 and b == 0:
                    note('timpani', m(root, 2) if root != 'A#' else m('A#', 1), tb, 1.0, 110)
            if lv > 0.85 and ci % 2 == 0:
                ev.append((t, 9, 'on', 49, 110)); ev.append((t + 1.5, 9, 'off', 49, 0))
        t += span
        ci += 1

    for hit in (16.5, 48.0, 51.0, 57.5):
        for k in range(10):  # a cymbal roll swelling into the hit
            ev.append((hit - 1.2 + k * 0.12, 9, 'on', 49 if k % 2 else 57, 30 + k * 9)); ev.append((hit - 1.2 + k * 0.12 + 0.1, 9, 'off', 49, 0))
        for k, tom in enumerate((50, 48, 47, 45, 43, 41)):  # a tom fill down the kit
            ev.append((hit - 0.55 + k * 0.09, 9, 'on', tom, 95 + k * 5)); ev.append((hit - 0.55 + k * 0.09 + 0.08, 9, 'off', tom, 0))
    run('violins', 15.6, 0.85, 4)
    run('strings', 47.15, 0.8, 4)
    run('violins', 50.2, 0.75, 4)
    run('violins', 56.7, 0.75, 5)
    # the horn theme over the climax (from the start of the build to the last line)
    tt = 45.0
    for p, o, beats in theme:
        note('horns', m(p, o), tt, beats * BEAT, 115)
        note('trombones', m(p, o - 1), tt, beats * BEAT, 100)
        tt += beats * BEAT
    # the build: timpani and taiko gathering speed, a crash roll
    for k in range(24):
        note('taiko', 48, 45 + k * 0.125, 0.2, 60 + k * 2.5)
    for k in range(12):
        note('timpani', m('A', 1), 46.5 + k * 0.12, 0.1, 70 + k * 4)
    # the last line and the end card: everything on D minor
    for at, d in ((51.0, 2.4), (57.5, 2.5)):
        chord_notes('brass', CHORDS[0], 3, at, d, 127)
        chord_notes('choir', CHORDS[0], 4, at, d, 110)
        chord_notes('strings', CHORDS[0] + ['D'], 4, at, d, 120)
        note('timpani', m('D', 2), at, 1.5, 127)
        ev.append((at, 9, 'on', 49, 127)); ev.append((at + 2, 9, 'off', 49, 0))

    mid = mido.MidiFile(ticks_per_beat=TPB)
    tr = mido.MidiTrack()
    mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(BPM)))
    for name, (ch, prog) in CH.items():
        if prog is not None:
            tr.append(mido.Message('program_change', channel=ch, program=prog, time=0))
        tr.append(mido.Message('control_change', channel=ch, control=91, value=70, time=0))  # reverb send
        tr.append(mido.Message('control_change', channel=ch, control=10, value={'celli': 40, 'basses': 50, 'horns': 75, 'trombones': 85, 'strings': 64, 'choir': 64, 'piano': 60, 'pizz': 70, 'violins': 30, 'oohs': 90}.get(name, 64), time=0))
    ev.sort(key=lambda e: (e[0], {'off': 0, 'cc': 1}.get(e[2], 2)))
    last = 0
    for at, ch, kind, a, b in ev:
        dt = int(round((at - last) / BEAT * TPB))
        last += dt * BEAT / TPB
        if kind == 'on':
            tr.append(mido.Message('note_on', channel=ch, note=a, velocity=b, time=dt))
        elif kind == 'cc':
            tr.append(mido.Message('control_change', channel=ch, control=a, value=b, time=dt))
        else:
            tr.append(mido.Message('note_off', channel=ch, note=a, velocity=0, time=dt))
    mid.save(path)


def render(dur, sr):
    d = tempfile.mkdtemp()
    midp, wavp = os.path.join(d, 's.mid'), os.path.join(d, 's.wav')
    write_midi(dur, midp)
    subprocess.run(['fluidsynth', '-ni', '-g', '0.8', '-r', str(sr), '-F', wavp, SF2, midp], check=True, capture_output=True)
    with wave.open(wavp) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2).T.astype(np.float64) / 32768
    out = np.zeros((2, int(sr * dur)))
    n = min(out.shape[1], x.shape[1])
    out[:, :n] = x[:, :n]
    return out


def score(dur, sr):
    orch = render(dur, sr)
    orch = orch / (np.max(np.abs(orch)) + 1e-9)
    # the hall the orchestra plays in
    ir = hy.hall(sr, 3.4, 7)
    rev = np.stack([fftconvolve(orch[0], ir[0])[: orch.shape[1]], fftconvolve(orch[1], ir[1])[: orch.shape[1]]])
    orch = orch + rev * 0.35
    orch = orch / (np.max(np.abs(orch)) + 1e-9)
    # the hybrid layer (pulse, impacts, metal, braams, risers, ticking), a little lower than the orchestra
    hyb = hy.score(dur, sr)
    hyb = hyb / (np.max(np.abs(hyb)) + 1e-9)
    mix = orch * 0.85 + hyb * 0.55
    return master(mix, sr)


def master(x, sr):
    """final polish: clean lows, a little air, wider sides, warm saturation and a gentle limiter"""
    from scipy.signal import butter, sosfilt
    x = sosfilt(butter(2, 28, 'high', fs=sr, output='sos'), x, axis=-1)                       # rumble out
    mud = sosfilt(butter(2, [200, 450], 'band', fs=sr, output='sos'), x, axis=-1)
    air = sosfilt(butter(2, 9000, 'high', fs=sr, output='sos'), x, axis=-1)
    x = x - 0.25 * mud + 0.35 * air                                                           # less mud, more air
    mid, side = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2
    side = sosfilt(butter(2, 150, 'high', fs=sr, output='sos'), side) * 1.3                  # wider, lows stay centred
    x = np.stack([mid + side, mid - side])
    x = x / (np.max(np.abs(x)) + 1e-9)
    x = np.tanh(x * 1.6) / np.tanh(1.6)                                                       # warmth and glue
    return x / (np.max(np.abs(x)) + 1e-9)
