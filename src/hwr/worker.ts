/** The handwriting reader's worker: reading a line takes a moment on a classroom board, and here it never holds up the
 *  page (writing stays smooth while the last words are read). The page draws the lines (a few ms) and sends their
 *  pixels, so this needs no OffscreenCanvas and runs on older tablets too. */
import { LineReader } from './net';
import { decodeLine, lexicon, type Lexicon } from './decode';

let ready: Promise<{ net: LineReader; lex: Lexicon | null }> | null = null;

self.onmessage = async (e: MessageEvent<{ id: number; base: string; imgs: { data: Float32Array; w: number }[] }>) => {
  const { id, base, imgs } = e.data;
  try {
    ready ??= (async () => {
      const [bin, words] = await Promise.all([
        fetch(new URL('line.bin', base)).then((r) => { if (!r.ok) throw new Error('reader missing'); return r.arrayBuffer(); }),
        fetch(new URL('words.txt', base)).then((r) => (r.ok ? r.text() : '')).catch(() => ''),
      ]);
      return { net: new LineReader(bin), lex: words ? lexicon(words) : null };
    })();
    const { net, lex } = await ready;
    const texts = imgs.map((img) => {
      const { lp, T, C } = net.read(img.data, img.w);
      return decodeLine(lp, T, C, lex);
    });
    (self as unknown as Worker).postMessage({ id, texts });
  } catch (err) {
    ready = null;
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
