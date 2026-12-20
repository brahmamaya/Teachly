/** The handwriting reader's worker: reading a line takes a moment on a classroom board, and here it never holds up the
 *  page (writing stays smooth while the last words are read). Same steps as readInkHere() in ./index.ts. */
import { drawLine, splitLines, type Pts } from './lines';
import { LineReader } from './net';
import { decodeLine, lexicon, type Lexicon } from './decode';

let ready: Promise<{ net: LineReader; lex: Lexicon | null }> | null = null;

self.onmessage = async (e: MessageEvent<{ id: number; base: string; strokes: number[][] }>) => {
  const { id, base, strokes } = e.data;
  try {
    ready ??= (async () => {
      const [bin, words] = await Promise.all([
        fetch(new URL('line.bin', base)).then((r) => { if (!r.ok) throw new Error('reader missing'); return r.arrayBuffer(); }),
        fetch(new URL('words.txt', base)).then((r) => (r.ok ? r.text() : '')).catch(() => ''),
      ]);
      return { net: new LineReader(bin), lex: words ? lexicon(words) : null };
    })();
    const { net, lex } = await ready;
    const { lines, unit } = splitLines(strokes as Pts[]);
    const out = lines.map((l) => {
      const img = drawLine(l.idx.map((i) => strokes[i]), l.box, unit);
      const { lp, T, C } = net.read(img.data, img.w);
      return { text: decodeLine(lp, T, C, lex), box: l.box, idx: l.idx, unit };
    }).filter((l) => l.text);
    (self as unknown as Worker).postMessage({ id, lines: out });
  } catch (err) {
    ready = null;
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
