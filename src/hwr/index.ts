/** Handwriting to text (owner, 20 Dec: "Text on rakhe to board pe kahin bhi likhe to wo typed text ban jaye"). Reads
 *  strokes written with the Text tool on and gives back typed lines with where they go. Everything runs on the device:
 *  the reader (public/hwr/line.bin, ~1.3 MB) and the word list (public/hwr/words.txt) are app files, loaded the first
 *  time only. This file is loaded only when the teacher first writes with the Text tool. */

import { drawLine, splitLines, type Box, type Pts } from './lines';
import { LineReader } from './net';
import { decodeLine, lexicon, type Lexicon } from './decode';
import { doing } from '../hangs';


let ready: Promise<{ net: LineReader; lex: Lexicon | null }> | null = null;

/** Loads the reader once (and the word list; without it, letters are kept as read). */
export function loadReader(): Promise<{ net: LineReader; lex: Lexicon | null }> {
  ready ??= (async () => {
    const base = new URL('hwr/', document.baseURI);
    const [bin, words] = await Promise.all([
      fetch(new URL('line.bin', base)).then((r) => { if (!r.ok) throw new Error('handwriting reader missing'); return r.arrayBuffer(); }),
      fetch(new URL('words.txt', base)).then((r) => (r.ok ? r.text() : '')).catch(() => ''),
    ]);
    return { net: new LineReader(bin), lex: words ? lexicon(words) : null };
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

export interface ReadLine { text: string; box: Box; idx: number[]; unit: number }

/** Same reading on the page itself (when a worker cannot start): each line in its own task. */
async function readInkHere(strokes: Pts[]): Promise<ReadLine[]> {
  const { net, lex } = await loadReader();
  const { lines, unit } = splitLines(strokes);
  const out: ReadLine[] = [];
  for (const l of lines) {
    await new Promise((r) => setTimeout(r, 0));
    const img = drawLine(l.idx.map((i) => strokes[i]), l.box, unit);
    const { lp, T, C } = net.read(img.data, img.w);
    const text = decodeLine(lp, T, C, lex);
    if (text) out.push({ text, box: l.box, idx: l.idx, unit });
  }
  return out;
}

let worker: Worker | null | undefined;
let seq = 0;
const waiting = new Map<number, { ok: (t: string[]) => void; fail: (e: Error) => void }>();

/** The reader's worker (built with the app; inside the page in the single-file build). null if it cannot start. */
async function getWorker(): Promise<Worker | null> {
  if (worker !== undefined) return worker;
  try {
    const W = import.meta.env.MODE === 'single' ? (await import('./worker?worker&inline')).default : (await import('./worker?worker')).default;
    worker = new W();
    // a worker that fails to load (old WebView): every waiting line is read on the page instead, and later ones too
    worker.onerror = () => {
      worker = null;
      const all = [...waiting.values()];
      waiting.clear();
      for (const w of all) w.fail(new Error('reader worker failed'));
    };
    worker.onmessage = (e: MessageEvent<{ id: number; texts?: string[]; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (!w) return;
      if (e.data.texts) w.ok(e.data.texts);
      else w.fail(new Error(e.data.error ?? 'reader failed'));
    };
  } catch {
    worker = null;
  }
  return worker;
}

const base = () => new URL('hwr/', document.baseURI).href;

/** Starts the reader ahead of time (when the Text tool is picked), so the first words are not slowed by loading it. */
export async function warmReader(): Promise<void> {
  const w = await getWorker();
  if (w) w.postMessage({ id: 0, base: base(), imgs: [] });
}

/** Reads strokes (PathEl.pts) as lines of text, top to bottom, off the page's thread when it can. */
export function readInk(strokes: Pts[]): Promise<ReadLine[]> {
  return doing('reading handwriting', () => readInkNow(strokes));
}
async function readInkNow(strokes: Pts[]): Promise<ReadLine[]> {
  const w = await getWorker();
  if (!w) return readInkHere(strokes);
  const { lines, unit } = splitLines(strokes);
  const imgs = lines.map((l) => drawLine(l.idx.map((i) => strokes[i]), l.box, unit));
  const id = ++seq;
  try {
    const texts = await new Promise<string[]>((ok, fail) => {
      waiting.set(id, { ok, fail });
      w.postMessage({ id, base: base(), imgs }, imgs.map((m) => m.data.buffer));
    });
    return lines.map((l, i) => ({ text: texts[i], box: l.box, idx: l.idx, unit })).filter((l) => l.text);
  } catch (e) {
    if (worker === null) return readInkHere(strokes);
    throw e;
  }
}
