import { type Board, liteDevice } from '../board';
import { regroup, uid } from '../geometry';
import { fitInPage, PAGE, pageRectFor } from '../page';
import { imagesReady, pageRegion, reloadImages, renderRegion } from '../renderer';
import { newPage, store, pageRect } from '../store';
import { pagesFor } from './addpages';
import { inlinePictures } from './assets';
import { listOf, pack, unpack } from './bundle';
import { bringPdfs, keptPdfs, lostPdfs, pendingMigration, saveNotebook, saveSource } from './library';
import { migrateDoc } from './migrate';
import type { Doc, El, ImageEl, Page, Rect } from '../types';
import { isAppleTouch } from '../ui/install';
import { askYes } from '../ui/library';
import { toast } from '../ui/panel';

// ---------------------------------------------------------------------------
// Helpers

export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}

function readAsDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** The Physica Notes Android app (APK) passes files to the device through this bridge. */
interface AndroidBridge {
  saveFile(base64: string, name: string, mime: string): void;
  /** App version 2+: a big file in pieces (a long lesson video never has to fit in memory at once). */
  saveBegin?(name: string, mime: string): string;
  saveChunk?(id: string, base64: string): boolean;
  saveEnd?(id: string): void;
  /** App version 3+: write the pieces into the one backup file in Downloads/Physica Notes, silently (true = done). */
  backupEnd?(id: string): boolean;
  /** App version 4+: the same on its own thread, so the board never waits for the copying. */
  backupEndLater?(id: string): void;
  /** App version 4+: the file sent with saveEnd / backupEndLater: 0 = still being written, 1 = saved, 2 = not saved. */
  fileState?(id: string): number;
}

/** One piece of a file as base64 (no data: prefix). */
function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Android app: send a big file in pieces, one after another, letting the screen breathe between them (small pieces for
 * the daily backup, made while the board is in use). True once the file is really saved.
 */
export async function saveInPieces(app: AndroidBridge, blob: Blob, name: string, mime: string, quiet = false, pause?: () => Promise<void>, step?: (done: number, all: number) => void): Promise<boolean> {
  const fail = () => {
    if (!quiet) toast('Could not save the file: there may be no room left on this device', 5000);
    return false;
  };
  const id = app.saveBegin?.(name, mime);
  if (!id) return fail();
  const PIECE = (quiet ? 0.75 : 3) * 1024 * 1024;
  for (let at = 0; at < blob.size; at += PIECE) {
    await pause?.();
    if (!app.saveChunk!(id, await base64Of(blob.slice(at, at + PIECE)))) return fail();
    step?.(Math.ceil((at + PIECE) / PIECE), Math.ceil(blob.size / PIECE));
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!quiet) app.saveEnd!(id);
  else if (app.backupEndLater) app.backupEndLater(id);
  else return app.backupEnd!(id);
  let state = 1;
  if (app.fileState) while (!(state = app.fileState(id))) await new Promise((r) => setTimeout(r, 300)); // (the app itself says why it was not saved)
  return state === 1;
}
export function androidApp(): AndroidBridge | null {
  return (window as unknown as { TeachlyAndroid?: AndroidBridge }).TeachlyAndroid ?? null;
}

/** Give the teacher a file. True once it is on its way (in the Android app a big file: once it is saved). */
export async function download(blob: Blob, name: string, step?: (done: number, all: number) => void): Promise<boolean> {
  const app = androidApp();
  if (app) {
    const mime = blob.type || 'application/octet-stream';
    // In the Android app: save straight into Downloads/Physica Notes (big files in pieces when the app can take them).
    if (app.saveBegin && blob.size > 8 * 1024 * 1024) return saveInPieces(app, blob, name, mime, false, undefined, step);
    app.saveFile(await base64Of(blob), name, mime);
    return true;
  }
  // iPad / iPhone: the share sheet (Save to Files, AirDrop, WhatsApp…)
  // instead of Safari's download page.
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (isAppleTouch() && nav.share && nav.canShare) {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    if (nav.canShare({ files: [file] })) {
      nav.share({ files: [file] } as ShareData).catch((e: Error) => {
        if (e.name !== 'AbortError') saveWithLink(blob, name);
      });
      return true;
    }
  }
  saveWithLink(blob, name);
  return true;
}

function saveWithLink(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** An error already in words for the teacher. */
class Told extends Error {}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Told('This picture could not be opened. Save it as JPG or PNG, then try again.')); // (damaged, or a kind the browser does not know: HEIC)
    img.src = src;
  });
}

/** Does the picture have see-through parts (a diagram without background)? A small copy is enough to tell. */
function seeThrough(img: HTMLImageElement): boolean {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, 64, 64);
  return ctx.getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 === 3 && v < 250);
}

/** Downscale very large images so documents stay light. */
async function normalizeImage(src: string, maxSide = 2400): Promise<{ src: string; w: number; h: number }> {
  const img = await loadImg(src);
  let w = img.naturalWidth, h = img.naturalHeight;
  if (Math.max(w, h) <= maxSide) return { src, w, h };
  const k = maxSide / Math.max(w, h);
  w = Math.round(w * k);
  h = Math.round(h * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  return { src: seeThrough(img) ? c.toDataURL() : c.toDataURL('image/jpeg', 0.9), w, h }; // (JPEG would fill see-through parts with black)
}

/** A notebook's title as a file name: letters of every script stay (a title in Hindi used to give "teachly.pdf"); short
 *  enough for the device (a file name may have 255 bytes, a Hindi letter takes 3). */
export function safeName(s: string): string {
  return [...s.replace(/[^\p{L}\p{M}\p{N}_\- ]+/gu, '').trim()].slice(0, 60).join('').trim() || 'Notebook';
}

// ---------------------------------------------------------------------------
// Insert media

/** Place an image centred in the current view, scaled to fit nicely. */
async function insertImageSrc(board: Board, dataUrl: string, at?: { x: number; y: number }): Promise<ImageEl> {
  const { src, w, h } = await normalizeImage(dataUrl);
  const v = board.viewRect();
  // Never bigger than ~70% of the page.
  const k = Math.min(1, (Math.min(v.w, PAGE.w) * 0.7) / w, (Math.min(v.h, PAGE.h) * 0.7) / h);
  const el: ImageEl = {
    id: uid(),
    type: 'image',
    src,
    w: w * k,
    h: h * k,
    x: (at?.x ?? v.x + v.w / 2) - (w * k) / 2,
    y: (at?.y ?? v.y + v.h / 2) - (h * k) / 2,
    rot: 0,
  };
  store.addEls([el]);
  return el;
}

/** A picture opened as its own notebook: the page takes the picture's shape and the picture fills it (locked, to write on). */
export async function importImagePage(board: Board, file: File, into?: Doc): Promise<void> {
  const book = pagesFor(into);
  const { src, w, h } = await normalizeImage(await readAsDataURL(file));
  const img: ImageEl = { id: uid(), type: 'image', src, ...fitInPage(w, h), rot: 0, locked: true };
  const p = newPage(book.bg, 'none');
  p.els = [img];
  if (await book.add([p], undefined, h / w)) board.fitPage();
}

export async function insertImages(board: Board, files?: File[]): Promise<void> {
  files ??= await pickFiles('image/*', true);
  const ids: string[] = [];
  let offset = 0;
  for (const f of files) {
    const v = board.viewRect();
    try {
      const el = await insertImageSrc(board, await readAsDataURL(f), { x: v.x + v.w / 2 + offset, y: v.y + v.h / 2 + offset });
      ids.push(el.id);
      offset += 30 / board.cam.z;
    } catch (e) {
      toast(files.length > 1 ? `${f.name}: ${whyNot(e)}` : whyNot(e), 6000); // (the other pictures still come in)
    }
  }
  if (ids.length) {
    store.setTool({ tool: 'select' });
    store.select(ids);
  }
}

/**
 * Import every PDF page as a new board page with the page locked as background.
 * `at`: put the PDF's pages at this page position (0 = start, page count = end); left out: after this page.
 * `into`: the notebook they go into (left out: the one open now, also when the teacher opens another one meanwhile).
 */
export async function importPdf(board: Board, file: File, onProgress?: (done: number, total: number) => void, at?: number, fitShape = false, into?: Doc): Promise<void> {
  const book = pagesFor(into);
  const done = async (pages: Page[], shape?: number) => {
    if (await book.add(pages, at, shape)) board.fitPage();
  };
  // Keep the original file on this device. Its pages are drawn only when
  // shown (see io/pdfpages.ts), so even a book of hundreds of MB opens in
  // seconds, and a saved PDF reuses the real pages (small and sharp).
  const source = await saveSource(file).catch(() => '');
  if (source) {
    const { openSource, pageSrc } = await import('./pdfpages');
    const pdf = await openSource(source, file);
    if (!fitShape && book.isOpen() && (await relinkBook(pdf, source))) return;
    // Only each page's size is read now (no drawing), many at a time, giving the screen a moment between batches:
    // a book of thousands of pages is added in seconds without freezing the app. Pages are drawn when shown.
    const n = pdf.numPages;
    const pages: Page[] = new Array(n);
    const BATCH = 48;
    for (let s = 1; s <= n; s += BATCH) {
      const nums = Array.from({ length: Math.min(BATCH, n - s + 1) }, (_, k) => s + k);
      const sizes = await Promise.all(
        nums.map(async (i) => {
          const page = await pdf.getPage(i);
          const base = page.getViewport({ scale: 1 });
          page.cleanup();
          return base;
        }),
      );
      sizes.forEach((base, k) => {
        const i = nums[k];
        // each PDF page becomes a page exactly as the file has it: its own shape, filled edge to edge (nothing fitted
        // into a page of another shape)
        const shape = base.height / base.width;
        const img: ImageEl = { id: uid(), type: 'image', src: pageSrc(source, i - 1), ...pageRectFor(shape), rot: 0, locked: true, pdf: { src: source, page: i - 1 } };
        const p = newPage(book.bg, 'none');
        p.shape = shape;
        p.els = [img];
        pages[i - 1] = p;
      });
      onProgress?.(nums[nums.length - 1], n);
      await new Promise((r) => setTimeout(r, 0));
    }
    void import('./pdfpages').then((m) => m.warmSmalls(source, Math.min(n, 40)));
    // A new notebook made from this file takes the shape of the file's first page.
    return done(pages, fitShape ? pages[0]?.shape : undefined);
  }
  // No space to keep the file: every page becomes a picture now (as before).
  const { pdfjs } = await import('./pdfpages');
  const task = (await pdfjs()).getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pdf = await task.promise;
  // Without room to keep the file every page must be drawn now: too slow and too big for a long book.
  if (pdf.numPages > 300) {
    await task.destroy();
    throw new Error(`no room on this device to keep a ${pdf.numPages}-page PDF; free some space and try again`);
  }
  const pages: Page[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // Each PDF page becomes a page of its own shape, filled edge to edge.
    const rect = pageRectFor(base.height / base.width);
    // Crisp when zoomed in (3x the page; classroom boards 2.2x to save
    // memory), at most ~12 million pixels per page.
    const want = (rect.w * (liteDevice() ? 2.2 : 3)) / base.width;
    const scale = Math.min(5, want, Math.sqrt(12_000_000 / (base.width * base.height)));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas } as Parameters<typeof page.render>[0]).promise;
    const img: ImageEl = { id: uid(), type: 'image', src: canvas.toDataURL('image/jpeg', 0.92), ...rect, rot: 0, locked: true };
    canvas.width = canvas.height = 1;
    page.cleanup();
    const p = newPage(book.bg, 'none');
    p.shape = base.height / base.width;
    p.els = [img];
    pages.push(p);
    onProgress?.(i, pdf.numPages);
  }
  await task.destroy();
  return done(pages, fitShape ? pages[0]?.shape : undefined);
}

/**
 * The open notebook has pages whose PDF is not on this device (it came back from a file that did not hold its PDFs): is
 * the PDF now being opened that one? Then it goes back into its old place and the pages show again. True if so.
 */
export async function bringPdfBack(file: File): Promise<boolean> {
  const doc = store.doc;
  for (const key of await lostPdfs(doc)) {
    const els = doc.pages.flatMap((p) => p.els.filter((e): e is ImageEl => e.type === 'image' && e.pdf?.src === key));
    const { fitsPages } = await import('./pdfpages');
    if (!(await fitsPages(file, els))) continue;
    const n = els.length === 1 ? 'A page' : `${els.length} pages`;
    if (!(await askYes(`Is "${file.name}" the PDF of this notebook?`, `${n} of this notebook came from a PDF that is not on this device. If it is this one, the page${els.length === 1 ? '' : 's'} can be put back; your writing stays as it is.`, 'Yes, put it back', 'No, open as new'))) continue;
    await bringPdfs([{ key, file }]);
    reloadImages(els.map((e) => e.src));
    toast(els.length === 1 ? 'The page is back' : `${els.length} pages are back`, 3500);
    return true;
  }
  return false;
}

/**
 * The same book was opened here before this version kept original files:
 * its pages are pictures with the teacher's writing on them. Offer to link
 * them to this file (nothing on the pages changes), so Save as PDF becomes
 * small. Matched by page count and page shapes. True if linked.
 */
async function relinkBook(pdf: { numPages: number; getPage(i: number): Promise<{ getViewport(o: { scale: number }): { width: number; height: number } }> }, source: string): Promise<boolean> {
  const doc = store.doc;
  // Runs of book pages (a locked picture first on the page) without a kept original.
  const runs: number[][] = [];
  let run: number[] = [];
  doc.pages.forEach((p, i) => {
    const e = p.els[0];
    if (e?.type === 'image' && e.locked && !e.pdf) run.push(i);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  });
  if (run.length) runs.push(run);
  const match = runs.find((r) => r.length === pdf.numPages);
  if (!match) return false;
  for (let j = 0; j < match.length; j++) {
    const vp = (await pdf.getPage(j + 1)).getViewport({ scale: 1 });
    const e = doc.pages[match[j]].els[0] as ImageEl;
    if (Math.abs(vp.width / vp.height - e.w / e.h) > 0.02 * (e.w / e.h)) return false;
  }
  if (store.doc.id !== doc.id) return false; // (another notebook was opened meanwhile)
  if (!(await askYes(`This notebook already has these ${pdf.numPages} pages`, 'They were opened earlier. They can be linked to this file: "Save as PDF" is then much smaller, and your writing stays as it is.', 'Link the pages', 'Add as new pages'))) return false;
  const pages = store.doc.pages.map((p, i) => {
    const j = match.indexOf(i);
    if (j < 0) return p;
    const [first, ...rest] = p.els;
    // The big stored picture is no longer needed: the page is drawn from the file.
    return { ...p, els: [{ ...(first as ImageEl), src: `pdfp:${source}:${j}`, pdf: { src: source, page: j } }, ...rest] };
  });
  store.commit(pages, store.index);
  toast(`Linked ${pdf.numPages} pages. Save as PDF will now be small.`, 4000);
  return true;
}

/** What to tell the teacher when a file does not open: the file readers' own words are technical (one even names a website). */
export function whyNot(e: unknown): string {
  if (e instanceof Told) return e.message;
  const { name = '', message = '' } = (e ?? {}) as Error;
  if (name === 'PasswordException') return 'This PDF has a password. Make a copy without the password, then open that copy.';
  if (/InvalidPDF|MissingPDF/.test(name)) return 'This PDF is damaged or not complete. Get the file again, then open it.';
  if (/NotReadable|NotFound/.test(name)) return 'This file could not be read. Save it on this device first (Downloads), then open it from there.';
  if (/\bzip\b|central directory/i.test(message)) return 'This Word file could not be read. Save it again as .docx or PDF, then open it.';
  return message ? `Could not finish: ${message}` : 'Could not finish. Try once more';
}

// ---------------------------------------------------------------------------
// Save / open lesson files

/** A .teachly file: the whole notebook, every picture and the PDFs of its pages in it (so it opens anywhere). */
export async function saveFile(doc = store.doc): Promise<void> {
  const pdfs = await keptPdfs(doc);
  const whole = { ...doc, pages: await inlinePictures(doc.pages), pdfs: listOf(pdfs) };
  await download(pack(new Blob([JSON.stringify(whole)]), pdfs), `${safeName(doc.title)}.teachly`);
}

/** Open a .teachly file as a notebook of this device (`show`: on the screen too), or bring back a backup's notebooks. True if it worked. */
export async function openFile(file: File, show = true): Promise<boolean> {
  const big = file.size > 20_000_000;
  try {
    if (big) toast('Opening the file…', 60_000); // (many PDFs inside: this takes a while)
    const { raw: json, pdfs } = await unpack(file);
    // A backup of all notebooks: bring back every one that is not on this device yet.
    const bk = await import('./backup');
    if (bk.isBackup(json)) {
      const { added, kept, full, lost } = await bk.restoreBackup(json, pdfs);
      const what = added ? `${added} notebook${added === 1 ? '' : 's'} brought back${kept ? ` (${kept} already here)` : ''}. They are in My notebooks.` : 'Every notebook in this backup is already here.';
      const more = full ? ' There was no room for all their PDFs: free some space, then open the backup again.' : lost ? ` ${lost === 1 ? 'One PDF is' : `${lost} PDFs are`} not in this file: open the PDF again inside its notebook and its pages come back.` : '';
      toast(what + more, more ? 10_000 : 5000);
      return true;
    }
    const raw = json as Doc;
    if (!Array.isArray(raw.pages)) throw new Error('Not a Physica Notes file');
    const full = await bringPdfs(pdfs).then(() => false, () => true);
    if (full) toast('There was no room for the PDF of this notebook: free some space, then open the file again', 7000);
    // A file made by an older version is brought up to the current format the same safe way.
    const { doc } = migrateDoc({ ...raw, pages: raw.pages.length ? raw.pages : [newPage()] });
    const own: Doc = { version: 1, id: uid(), schema: doc.schema, title: doc.title || file.name.replace(/\.\w+$/, ''), pages: doc.pages, ...(doc.orient === 'portrait' ? { orient: 'portrait' as const } : {}), ...(doc.shape ? { shape: doc.shape } : {}) };
    if (show) {
      pendingMigration.add(own.id!); // it is saved into My notebooks by itself, not only once something is written in it
      store.loadDoc(own);
    } else await saveNotebook(own);
    if (big && !full) toast(`"${own.title}" is open`, 2500);
    return true;
  } catch (e) {
    // (a PDF or Word file never comes here: Open file sends those to PDF / Word)
    toast(e instanceof SyntaxError ? 'This is not a Physica Notes file, or it is damaged, so it could not be opened. Open file takes PDF, Word and Physica Notes files; a picture comes in with Insert ▸ Picture.' : whyNot(e), 7000);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Export

function exportCanvas(_board: Board, page: Page, maxSide = 4800): HTMLCanvasElement {
  // Exports show the page plus anything written beyond it, sharp (up to 3x).
  const r: Rect = pageRegion(page.els, pageRect(page));
  const k = Math.min(3, maxSide / Math.max(r.w, r.h), Math.sqrt(14_000_000 / (r.w * r.h)));
  return renderRegion(page, r, r.w * k, r.h * k);
}

export async function exportPng(board: Board): Promise<void> {
  await imagesReady(store.page); // pictures are fetched from the device when first drawn
  const c = exportCanvas(board, store.page);
  c.toBlob((b) => b && download(b, `${safeName(store.doc.title)}-page${store.index + 1}.png`), 'image/png');
}

/**
 * Screenshot: exactly what is on the screen now (the part of the board in view, with its background and everything
 * on it), as a sharp PNG. No buttons or menus are in it. Larger than the screen so it stays sharp when shown big.
 */
export async function exportScreenshot(board: Board): Promise<void> {
  await imagesReady(store.page);
  const r: Rect = board.viewRect();
  const k = Math.min(Math.max(window.devicePixelRatio || 1, 2) * board.cam.z, 4096 / Math.max(r.w, r.h), Math.sqrt(14_000_000 / (r.w * r.h)));
  const c = renderRegion(store.page, r, Math.round(r.w * k), Math.round(r.h * k));
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (blob) download(blob, `${safeName(store.doc.title)}-screenshot.png`);
}

/**
 * PDF of every page: small and sharp at any zoom. Writing, shapes and the
 * background go in as vector lines, pictures as they are stored, and pages
 * of an opened PDF as the original PDF pages (see io/pdfvector.ts).
 */
export async function exportPdf(_board: Board, r?: { from: number; to: number; small?: boolean }, onPage?: (done: number, total: number) => void): Promise<void> {
  const { makePdf } = await import('./pdfvector');
  const all = store.doc.pages;
  const from = r?.from ?? 1, to = r?.to ?? all.length;
  const { blob, pictures } = await makePdf(all.slice(from - 1, to), liteDevice() ? 2.25 : 3, { small: r?.small, onPage });
  const base = safeName(store.doc.title);
  sendPdf(blob, from === 1 && to === all.length ? `${base}.pdf` : `${base} pages ${from}-${to}.pdf`, !!r?.small);
  const mb = blob.size / 1048576;
  const size = mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(blob.size / 1024))} KB`;
  toast(
    pictures
      ? `PDF saved (${size}). ${pictures} book page${pictures === 1 ? ' was' : 's were'} opened in an older version and went in as pictures. Open that PDF again (Insert > PDF) for a much smaller file.`
      : `PDF saved (${size}).`,
    pictures ? 9000 : 3000,
  );
}

/**
 * Hands a finished PDF to the teacher. A small one (meant for WhatsApp / Telegram) opens the phone's or tablet's
 * share sheet where there is one, so it goes to the class in one more tap; otherwise it is saved like any file.
 */
export function sendPdf(blob: Blob, name: string, small: boolean): void {
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const file = new File([blob], name, { type: 'application/pdf' });
  if (small && !androidApp() && navigator.maxTouchPoints > 0 && nav.share && nav.canShare?.({ files: [file] })) {
    nav.share({ files: [file], title: name } as ShareData).catch((e: Error) => {
      if (e.name !== 'AbortError') download(blob, name);
    });
    return;
  }
  download(blob, name);
}

/** Paste handler: images from clipboard, or internal element clipboard. */
let elementClipboard: El[] = [];

/** The page the clipboard was copied from: pasting on another page keeps the same place. */
let copiedFrom = '';

/** Copy the selected things (they can be pasted on any page, also after the page changes). */
export function copySelection(): number {
  elementClipboard = store.selectedEls().map((e) => structuredClone(e));
  copiedFrom = store.page.id;
  clipListeners.forEach((fn) => fn());
  return elementClipboard.length;
}

export const hasClipboard = (): boolean => elementClipboard.length > 0;
export const clipboardCount = (): number => elementClipboard.length;

/** Told whenever something is copied (so a Paste button can show up). */
const clipListeners = new Set<() => void>();
export const onClipboardChange = (fn: () => void): void => void clipListeners.add(fn);

export function pasteElements(board: Board): boolean {
  if (!elementClipboard.length) return false;
  // Same page: a little to the side so the copy is visible; another page: exactly the same place.
  const off = copiedFrom === store.page.id ? 24 / board.cam.z : 0;
  const els = regroup(elementClipboard).map((e) => {
    const c = structuredClone(e) as El;
    c.id = uid();
    if (c.type === 'path') c.pts = c.pts.map((v, i) => (i % 3 === 2 ? v : v + off));
    else {
      c.x += off;
      c.y += off;
    }
    return c;
  });
  elementClipboard = els.map((e) => structuredClone(e));
  copiedFrom = store.page.id;
  store.addEls(els);
  store.setTool({ tool: 'select' });
  store.select(els.map((e) => e.id));
  return true;
}
