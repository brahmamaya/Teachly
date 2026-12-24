import { inputIdleFor, liteDevice } from '../board';
import { fitInPage } from '../page';
import { getPagePicture, loadSourceBlob, putPagePicture } from './library';
import { doing } from '../hangs';
import { toast } from '../ui/panel';
import type { ImageEl } from '../types';

// Pages of an opened PDF, drawn only when they are needed.
// The original file stays on the device; a page picture is made the first
// time the page is shown (sharp for its size on the board), stored, and
// reused after that. So even a book of hundreds of MB opens in seconds,
// and the notebook itself stays small (fast autosave while writing).
// Picture names: `pdfp:<source key>:<page index>`.

type PdfLib = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type PdfDoc = Awaited<ReturnType<PdfLib['getDocument']>['promise']>;

let lib: Promise<PdfLib> | null = null;
/** pdf.js. Its "legacy" build still needs a 2024 browser: polyfills.ts brings what older boards lack. */
export function pdfjs(): Promise<PdfLib> {
  lib ??= (async () => {
    const m = await import('pdfjs-dist/legacy/build/pdf.mjs');
    // The worker goes through the build like the rest of the app (`?worker`), so it is translated for older browsers
    // too: shipped as it is, its newer syntax (class `static {}` blocks, `??=`) made PDFs open to nothing on classroom
    // boards with an older Android WebView. Single-file offline build: the worker travels inside the page.
    if (import.meta.env.MODE === 'single') {
      const W = (await import('./pdfworker?worker&inline')).default;
      m.GlobalWorkerOptions.workerPort = new W();
    } else {
      m.GlobalWorkerOptions.workerSrc = (await import('./pdfworker?worker&url')).default;
    }
    return m;
  })();
  return lib;
}

const docs = new Map<string, Promise<PdfDoc>>();
/** PDFs found missing: the teacher is told once each, not on every page. */
const told = new Set<string>();
/**
 * Open a PDF file. Only the parts a page needs are read from it, so
 * a huge book never has to fit in memory at once.
 */
async function openBlob(blob: Blob): Promise<PdfDoc> {
  const m = await pdfjs();
  const range = new m.PDFDataRangeTransport(blob.size, null);
  return new Promise((ok, fail) => {
    range.requestDataRange = (begin: number, end: number) => {
      void blob
        .slice(begin, end)
        .arrayBuffer()
        .then((buf) => range.onDataRange(begin, new Uint8Array(buf)))
        .catch(fail); // (pdf.js itself would wait for ever for a file that cannot be read)
    };
    m.getDocument({ range, disableAutoFetch: true, disableStream: true }).promise.then(ok, fail);
  });
}

/** Open a kept PDF (`file`: the one just kept under this key). */
export function openSource(key: string, file?: Blob): Promise<PdfDoc> {
  let d = docs.get(key);
  if (!d) {
    d = (async () => {
      const blob = file ?? (await loadSourceBlob(key));
      if (!blob) {
        if (!told.has(key)) toast('This page came from a PDF that is not on this device. Open the same PDF again here (☰ → Open file): the page comes back, your writing stays', 9000);
        told.add(key);
        throw new Error('PDF not on this device');
      }
      return openBlob(blob);
    })();
    docs.set(key, d);
    d.catch(() => docs.delete(key));
  }
  return d;
}

/** Could these page pictures come from this PDF? (it has all those pages, each of the same shape) */
export async function fitsPages(file: Blob, els: ImageEl[]): Promise<boolean> {
  let pdf: PdfDoc | null = null;
  try {
    pdf = await openBlob(file);
    for (const e of els.slice(0, 40)) {
      if (e.pdf!.page >= pdf.numPages) return false;
      const v = (await pdf.getPage(e.pdf!.page + 1)).getViewport({ scale: 1 });
      if (Math.abs(v.width / v.height / (e.w / e.h) - 1) > 0.02) return false;
    }
    return true;
  } catch {
    return false; // (a file that cannot be opened is reported by the usual opening)
  } finally {
    if (import.meta.env.MODE !== 'single') void pdf?.loadingTask.destroy(); // (that build has one worker for all PDFs)
  }
}

/** Picture name for page `page` (0-based) of kept file `key`. */
export function pageSrc(key: string, page: number): string {
  return `pdfp:${key}:${page}`;
}

function parse(src: string): { key: string; page: number } | null {
  const m = /^pdfp:(.+):(\d+)$/.exec(src);
  return m ? { key: m[1], page: Number(m[2]) } : null;
}

/**
 * Draw one page as a JPEG: 3x its size on the board, at most ~12 MP. Classroom boards: 2x, at most ~6 MP (drawing and
 * showing a 12 MP page took long enough on a board's slow chip to make writing stall now and then).
 */
async function draw(key: string, page: number): Promise<Blob> {
  const doc = await openSource(key);
  const p = await doc.getPage(page + 1);
  try {
    const base = p.getViewport({ scale: 1 });
    const rect = fitInPage(base.width, base.height);
    const lite = liteDevice();
    const want = (rect.w * (lite ? 2 : 3)) / base.width;
    const scale = Math.min(5, want, Math.sqrt((lite ? 6_000_000 : 12_000_000) / (base.width * base.height)));
    const vp = p.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await p.render({ canvasContext: ctx, viewport: vp, canvas } as Parameters<typeof p.render>[0]).promise;
    // the page's small picture (Pages panel, quick preview) comes free from the big one: no second drawing of the file
    const src = pageSrc(key, page);
    if (!smalls.has(src)) {
      const c = document.createElement('canvas');
      c.width = SMALL;
      c.height = Math.round((SMALL * canvas.height) / canvas.width);
      c.getContext('2d')!.drawImage(canvas, 0, 0, c.width, c.height);
      keepSmall(src, c);
    }
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.92));
    canvas.width = canvas.height = 1;
    if (!blob) throw new Error('could not draw the page');
    return blob;
  } finally {
    p.cleanup();
  }
}

// One page is drawn at a time; the newest request first (that is the page
// the teacher is looking at), so flipping fast never waits for old pages.
const waiting: { src: string; done: (b: Blob | null) => void; ahead?: boolean }[] = [];
let busy = false;
async function pump(): Promise<void> {
  if (busy) return;
  busy = true;
  while (waiting.length) {
    // A page drawn in advance waits until the teacher pauses writing (drawing a page is heavy on a board's chip and
    // made the ink stall now and then); the page being looked at is drawn at once.
    while (waiting.length && waiting[waiting.length - 1].ahead && inputIdleFor() < 1500) await new Promise((ok) => setTimeout(ok, 400));
    if (!waiting.length) break;
    const job = waiting.pop()!;
    const at = parse(job.src)!;
    let blob: Blob | null = null;
    try {
      blob = await draw(at.key, at.page);
      await putPagePicture(`pimg:${at.key}:${at.page}`, blob).catch(() => {});
    } catch {
      blob = null;
    }
    job.done(blob);
    // Get the next page ready too (at the back of the queue), so turning the page is instant.
    if (blob && !job.ahead) void prepare(pageSrc(at.key, at.page + 1));
    await new Promise((ok) => setTimeout(ok, 0)); // let writing go first
  }
  busy = false;
}

/** The picture of a PDF page (stored, or drawn now). */
export function pagePicture(src: string): Promise<Blob | null> {
  return doing('PDF page', () => drawPagePicture(src));
}
async function drawPagePicture(src: string): Promise<Blob | null> {
  const at = parse(src);
  if (!at) return null;
  const kept = await getPagePicture(`pimg:${at.key}:${at.page}`);
  if (kept) return kept;
  return new Promise((done) => {
    waiting.push({ src, done });
    void pump();
  });
}

/** Draw a page in advance, if it exists and is not stored yet. */
async function prepare(src: string): Promise<void> {
  const at = parse(src)!;
  const doc = await openSource(at.key).catch(() => null);
  if (!doc || at.page >= doc.numPages || waiting.some((w) => w.src === src)) return;
  if (await getPagePicture(`pimg:${at.key}:${at.page}`)) return;
  waiting.unshift({ src, done: () => {}, ahead: true });
  void pump();
}

const smalls = new Map<string, string>();
/** Width of a page's small picture. */
const SMALL = 480;
const thumbKey = (src: string) => {
  const at = parse(src)!;
  return `pimg:${at.key}:t${at.page}`;
};

/** Remember a small picture (memory now, the device for next time: reopening a book shows its pages at once). */
function keepSmall(src: string, c: HTMLCanvasElement): string {
  const url = c.toDataURL('image/jpeg', 0.8);
  smalls.set(src, url);
  if (smalls.size > 400) smalls.delete(smalls.keys().next().value as string);
  c.toBlob((b) => b && void putPagePicture(thumbKey(src), b).catch(() => {}), 'image/jpeg', 0.8);
  return url;
}

/** A small picture already made (memory or device), without drawing anything; null if there is none yet. */
async function keptSmall(src: string): Promise<string | null> {
  const kept = smalls.get(src);
  if (kept) return kept;
  if (!parse(src)) return null;
  const b = await getPagePicture(thumbKey(src));
  if (!b) return null;
  const url = await new Promise<string | null>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => ok(null);
    r.readAsDataURL(b);
  });
  if (url) smalls.set(src, url);
  return url;
}

/** A small picture of a book page (for the page grid): kept, or drawn directly at small size (quick even for scans). */
export async function smallPageURL(src: string): Promise<string | null> {
  const kept = await keptSmall(src);
  if (kept) return kept;
  const at = parse(src);
  if (!at) return null;
  try {
    const doc = await openSource(at.key);
    const p = await doc.getPage(at.page + 1);
    try {
      const base = p.getViewport({ scale: 1 });
      const vp = p.getViewport({ scale: SMALL / base.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width);
      c.height = Math.round(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: ctx, viewport: vp, canvas: c } as Parameters<typeof p.render>[0]).promise;
      const url = smalls.get(src) ?? keepSmall(src, c);
      c.width = c.height = 1;
      return url;
    } finally {
      p.cleanup();
    }
  } catch {
    return null;
  }
}

/**
 * Just after a book is opened: make the small pictures of its first pages while the teacher is not writing, so the
 * Pages panel shows them at once and every page has a quick preview.
 */
export async function warmSmalls(key: string, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    while (inputIdleFor() < 1200) await new Promise((ok) => setTimeout(ok, 300));
    await smallPageURL(pageSrc(key, i));
    await new Promise((ok) => setTimeout(ok, 30));
  }
}

/** For the board: a picture address for a PDF page, or null. */
export async function pageURL(src: string, early?: (url: string) => void): Promise<string | null> {
  // Not drawn yet: show the small picture first (blurred for a moment, never a blank page), the sharp one follows.
  if (early) void smallPageURL(src).then((u) => u && early(u));
  const b = await pagePicture(src);
  return b ? URL.createObjectURL(b) : null;
}
