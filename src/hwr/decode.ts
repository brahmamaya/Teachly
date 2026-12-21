/** Handwriting to text, step 3: from the reader's per-column guesses to words. Best path first (CTC greedy); then each
 *  word of letters is checked against a word list (common English + school physics, chemistry, maths): a listed word
 *  that the columns support almost as well wins ("frlction" → "friction"). Pure functions, tested in tests/hwr.test.ts. */

import { CHARS } from './net';

/** How much more a listed word is trusted than letters read one by one (nats; tuned on held-out fonts). */
export let BONUS = 2;
export function setBonus(b: number): void { BONUS = b; }

const IDX = new Map([...CHARS].map((c, i) => [c, i + 1]));

export interface Lexicon { byLen: Map<number, string[]>; bonus: Map<string, number> }

/** Builds the word list: lines "word" or "word<TAB>bonus" (bonus in nats, how common the word is). */
export function lexicon(text: string): Lexicon {
  const byLen = new Map<number, string[]>(), bonus = new Map<string, number>();
  for (const line of text.split('\n')) {
    const [w, b] = line.trim().split('\t');
    if (!w || bonus.has(w)) continue;
    bonus.set(w, b ? Number(b) : 1);
    const l = byLen.get(w.length) ?? [];
    l.push(w);
    byLen.set(w.length, l);
  }
  return { byLen, bonus };
}

/** Best path: the likeliest class per column, repeats merged, blanks dropped; with the columns each letter came from. */
export function greedy(lp: Float32Array, T: number, C: number): { text: string; at: [number, number][]; sure: number } {
  let text = '', prev = 0, sum = 0;
  const at: [number, number][] = [];
  for (let t = 0; t < T; t++) {
    let k = 0, m = -Infinity;
    for (let j = 0; j < C; j++) if (lp[t * C + j] > m) { m = lp[t * C + j]; k = j; }
    if (k && k !== prev) { text += CHARS[k - 1]; at.push([t, t]); sum += Math.exp(m); }
    else if (k && k === prev) at[at.length - 1][1] = t;
    prev = k;
  }
  // sure: how sure the reader was of its letters (mean probability). Lines read right are above 0.8 (held-out fonts,
  // 3000 lines); most scribbles, drawings and other scripts (Hindi) are below.
  return { text, at, sure: text.length ? sum / text.length : 0 };
}

/** Below this the handwriting is left as it is rather than turned into wrong text (owner, 21 Dec: "galat padh raha hai"). */
export const SURE = 0.8;

const lse = (a: number, b: number) => (a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))));

/** log P(text | columns t0..t1-1), the CTC forward sum over every way of writing it in those columns. */
export function ctcScore(lp: Float32Array, C: number, t0: number, t1: number, text: string): number {
  const lab: number[] = [];
  for (const ch of text) { const k = IDX.get(ch); if (!k) return -Infinity; lab.push(0, k); }
  lab.push(0);
  const S = lab.length;
  let a = new Float64Array(S).fill(-Infinity);
  a[0] = lp[t0 * C];
  if (S > 1) a[1] = lp[t0 * C + lab[1]];
  for (let t = t0 + 1; t < t1; t++) {
    const b = new Float64Array(S).fill(-Infinity);
    for (let s = 0; s < S; s++) {
      let v = a[s];
      if (s > 0) v = lse(v, a[s - 1]);
      if (s > 1 && lab[s] !== 0 && lab[s] !== lab[s - 2]) v = lse(v, a[s - 2]);
      b[s] = v + lp[t * C + lab[s]];
    }
    a = b;
  }
  return S > 1 ? lse(a[S - 1], a[S - 2]) : a[S - 1];
}

function edits(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, n[j]);
    }
    if (best > cap) return cap + 1;
    d = n;
  }
  return d[b.length];
}

/** The same word in the case it was written: Title or UPPER as the reader saw it. */
function caseLike(w: string, seen: string): string {
  if (seen.length > 1 && seen === seen.toUpperCase() && /[A-Z]/.test(seen)) return w.toUpperCase();
  if (/^[A-Z]/.test(seen)) return w[0].toUpperCase() + w.slice(1);
  return w;
}

/** Reads a line: best path, then each letters-only word (2+ letters) replaced by the list word the columns support best,
 *  when that word scores within its bonus of what was read. Numbers, formulas and short marks stay as read. */
export function decodeLine(lp: Float32Array, T: number, C: number, lex: Lexicon | null): string {
  const g = greedy(lp, T, C);
  if (g.sure < SURE) return '';
  if (!lex) return g.text.trim();
  const words: { s: number; e: number }[] = [];
  let s = -1;
  for (let i = 0; i <= g.text.length; i++) {
    const sp = i === g.text.length || g.text[i] === ' ';
    if (!sp && s < 0) s = i;
    if (sp && s >= 0) { words.push({ s, e: i }); s = -1; }
  }
  let out = '', last = 0;
  words.forEach((w, k) => {
    const seen = g.text.slice(w.s, w.e);
    out += g.text.slice(last, w.s);
    last = w.e;
    const lead = seen.match(/^[^A-Za-z]*/)![0], tail = seen.match(/[^A-Za-z]*$/)![0];
    const core = seen.slice(lead.length, seen.length - tail.length);
    if (core.length < 2 || /[^A-Za-z]/.test(core)) { out += seen; return; }
    // the columns of this word: from after the previous word to before the next one
    const t0 = k ? g.at[words[k - 1].e - 1][1] + 1 : 0;
    const t1 = k < words.length - 1 ? g.at[words[k + 1].s][0] : T;
    const ts = g.at[w.s + lead.length][0], te = g.at[w.e - 1 - tail.length][1] + 1;
    const lo = Math.max(t0, Math.min(ts, te - 1)), hi = Math.max(te, Math.min(t1, te + 2));
    const low = core.toLowerCase();
    const cap = core.length <= 3 ? 1 : core.length <= 6 ? 2 : 3;
    let best = core, bestScore = ctcScore(lp, C, Math.max(0, lo - 1), hi, core);
    if (lex.bonus.has(low)) { out += lead + caseLike(low, core) + tail; return; }
    for (let L = core.length - cap; L <= core.length + cap; L++)
      for (const cand of lex.byLen.get(L) ?? []) {
        if (edits(low, cand, cap) > cap) continue;
        const word = caseLike(cand, core);
        const sc = ctcScore(lp, C, Math.max(0, lo - 1), hi, word) + (lex.bonus.get(cand) ?? 1) + BONUS;
        if (sc > bestScore) { bestScore = sc; best = word; }
      }
    out += lead + best + tail;
  });
  out += g.text.slice(last);
  return out.replace(/\s+/g, ' ').trim();
}
