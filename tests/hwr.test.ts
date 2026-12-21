import { describe, expect, it } from 'vitest';
import { splitLines } from '../src/hwr/lines';
import { ctcScore, decodeLine, greedy, lexicon } from '../src/hwr/decode';
import { CHARS } from '../src/hwr/net';

/** A stroke from points [x, y][] (pressure 0.5). */
const st = (...p: [number, number][]) => p.flatMap(([x, y]) => [x, y, 0.5]);

/** Columns that say `path` ('_' = blank), each sure (p = 0.9) of its class; "l~i" = unsure: l 0.5, i 0.4. */
function cols(path: string): { lp: Float32Array; T: number; C: number } {
  const toks = path.match(/.~.|./g)!;
  const C = CHARS.length + 1, T = toks.length, lp = new Float32Array(T * C);
  const k = (c: string) => (c === '_' ? 0 : CHARS.indexOf(c) + 1);
  for (let t = 0; t < T; t++) {
    const [a, b] = toks[t].split('~');
    for (let j = 0; j < C; j++) lp[t * C + j] = Math.log(b ? (j === k(a) ? 0.5 : j === k(b) ? 0.4 : 0.1 / (C - 2)) : j === k(a) ? 0.9 : 0.1 / (C - 1));
  }
  return { lp, T, C };
}

describe('handwriting: lines', () => {
  it('puts strokes into lines top to bottom, with i-dots and full stops on their line', () => {
    const strokes = [
      st([0, 100], [10, 130]), st([20, 105], [30, 130]), // line 2
      st([0, 0], [10, 30]), st([20, 5], [30, 30]), // line 1
      st([40, -8], [41, -7]), // a dot above line 1
      st([40, 128], [41, 129]), // a full stop on line 2
    ];
    const { lines } = splitLines(strokes);
    expect(lines.map((l) => l.idx)).toEqual([[2, 3, 4], [0, 1, 5]]);
  });
  it('keeps one line even when letters go up and down a little', () => {
    const strokes = [0, 1, 2, 3, 4, 5].map((i) => st([i * 20, (i % 2) * 8], [i * 20 + 10, 30 + (i % 2) * 8]));
    expect(splitLines(strokes).lines.length).toBe(1);
  });
});

describe('handwriting: decoding', () => {
  it('best path merges repeats and drops blanks', () => {
    const { lp, T, C } = cols('_ff__o_r_cc_e_');
    expect(greedy(lp, T, C).text).toBe('force');
  });
  it('a word the columns say is likelier than a different one', () => {
    const { lp, C } = cols('_f_o_r_c_e_');
    expect(ctcScore(lp, C, 0, 11, 'force')).toBeGreaterThan(ctcScore(lp, C, 0, 11, 'farce'));
    expect(ctcScore(lp, C, 0, 11, 'force')).toBeLessThan(0);
  });
  it('a close listed word replaces a misread one; numbers and formulas stay as read', () => {
    const lex = lexicon('friction\nforce\nmass');
    const a = cols('_f_r_l~i_c_t_i_o_n_');
    expect(decodeLine(a.lp, a.T, a.C, lex)).toBe('friction');
    const z = cols('_f_r_x_c_t_i_o_n_'); // sure of a wrong letter: left as read
    expect(decodeLine(z.lp, z.T, z.C, lex)).toBe('frxction');
    const b = cols('_F_ _=_ _m_a_');
    expect(decodeLine(b.lp, b.T, b.C, lex)).toBe('F = ma');
    const c = cols('_9_._8_');
    expect(decodeLine(c.lp, c.T, c.C, lex)).toBe('9.8');
  });
  it('keeps the case it was written in', () => {
    const lex = lexicon('newton');
    const a = cols('_N_e_w_t_o_m~n_');
    expect(decodeLine(a.lp, a.T, a.C, lex)).toBe('Newton');
  });
});

describe('handwriting: flat strokes', () => {
  it('the long bar of a written T above its word stays on that line', () => {
    const word = [0, 1, 2, 3].map((i) => st([20 + i * 20, 10], [30 + i * 20, 40]));
    const bar = st([0, 8], [70, 5]); // the bar of a T, a little above the top of the letters
    expect(splitLines([bar, ...word]).lines.length).toBe(1);
  });
});

describe('handwriting: unsure lines', () => {
  it('a line the reader is not sure of comes back empty (it stays as handwriting, not wrong text)', () => {
    const a = cols('_a~o_r~n_e~c_');
    expect(decodeLine(a.lp, a.T, a.C, null)).toBe('');
    const b = cols('_a_r_e_');
    expect(decodeLine(b.lp, b.T, b.C, null)).toBe('are');
  });
});

describe('handwriting: reader', () => {
  it('the WebAssembly SIMD reader gives the same answer as the plain JavaScript one', async () => {
    const { readFileSync } = await import('node:fs');
    const { LineReader } = await import('../src/hwr/net');
    const b = (readFileSync as unknown as (p: URL) => Uint8Array)(new URL('../public/hwr/line.bin', import.meta.url));
    const buf = () => b.slice().buffer as ArrayBuffer;
    const fast = new LineReader(buf()), plain = new LineReader(buf(), false);
    expect((fast as unknown as { s: unknown }).s).toBeTruthy();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const w of [8, 124]) {
      const img = new Float32Array(32 * w).map(() => (rnd() < 0.2 ? rnd() : 0));
      const a = fast.read(img, w).lp, c = plain.read(img, w).lp;
      let d = 0;
      for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - c[i]));
      expect(d).toBeLessThan(1e-3);
    }
  });
});
