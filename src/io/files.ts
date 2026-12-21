import { type Board, liteDevice } from '../board';
import { regroup, uid } from '../geometry';
import { fitInPage, PAGE, pageRectFor } from '../page';
import { imagesReady, pageRegion, renderRegion } from '../renderer';
import { newPage, store, pageRect } from '../store';
import { inlinePictures } from './assets';
import { saveSource } from './library';
import { migrateDoc } from './migrate';
import type { Doc, El, ImageEl, Page, Rect } from '../types';
import { isAppleTouch } from '../ui/install';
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

export function readAsDataURL(blob: Blob): Promise<string> {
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

/** Android app: send a big file in 3 MB pieces, one after another, letting the screen breathe between them. */
export async function saveInPieces(app: AndroidBridge, blob: Blob, name: string, mime: string, quiet = false, pause?: () => Promise<void>): Promise<boolean> {
  const id = app.saveBegin?.(name, mime);
  if (!id) return false;
  const PIECE = 3 * 1024 * 1024;
  for (let at = 0; at < blob.size; at += PIECE) {
    await pause?.();
    if (!app.saveChunk!(id, await base64Of(blob.slice(at, at + PIECE)))) return false;
    await new Promise((r) => setTimeout(r, 0));
  }
  if (quiet) return app.backupEnd!(id);
  app.saveEnd!(id);
  return true;
}
export function androidApp(): AndroidBridge | null {
  return (window as unknown as { TeachlyAndroid?: AndroidBridge }).TeachlyAndroid ?? null;
}

export function download(blob: Blob, name: string): void {
  const app = androidApp();
  if (app) {
    // In the Android app: save straight into Downloads/Physica Notes (big files in pieces when the app can take them).
    if (app.saveBegin && blob.size > 8 * 1024 * 1024) {
      void saveInPieces(app, blob, name, blob.type || 'application/octet-stream').then((ok) => ok || toast('Could not save the file'));
      return;
    }
    const r = new FileReader();
    r.onload = () => app.saveFile(String(r.result).split(',')[1] ?? '', name, blob.type || 'application/octet-stream');
    r.readAsDataURL(blob);
    return;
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
      return;
    }
  }
  saveWithLink(blob, name);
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

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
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
  return { src: c.toDataURL('image/jpeg', 0.9), w, h };
}

function safeName(s: string): string {
  return s.replace(/[^\w\- ]+/g, '').trim() || 'teachly';
}

// ---------------------------------------------------------------------------
// Insert media

/** Place an image centred in the current view, scaled to fit nicely. */
export async function insertImageSrc(board: Board, dataUrl: string, at?: { x: number; y: number }): Promise<ImageEl> {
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
export async function importImagePage(board: Board, file: File): Promise<void> {
  const { src, w, h } = await normalizeImage(await readAsDataURL(file));
  store.setShape(h / w);
  const img: ImageEl = { id: uid(), type: 'image', src, ...fitInPage(w, h), rot: 0, locked: true };
  const p = newPage(store.page.bg, 'none');
  p.els = [img];
  store.commit([p], 0);
  board.fitPage();
}

export async function insertImages(board: Board, files?: File[]): Promise<void> {
  files ??= await pickFiles('image/*', true);
  const ids: string[] = [];
  let offset = 0;
  for (const f of files) {
    const v = board.viewRect();
    const el = await insertImageSrc(board, await readAsDataURL(f), { x: v.x + v.w / 2 + offset, y: v.y + v.h / 2 + offset });
    ids.push(el.id);
    offset += 30 / board.cam.z;
  }
  if (ids.length) {
    store.setTool({ tool: 'select' });
    store.select(ids);
  }
}

/** Import every PDF page as a new board page with the page locked as background. */
/** `at`: put the PDF's pages at this page position (0 = start, page count = end); left out: after this page. */
export async function importPdf(board: Board, file?: File, onProgress?: (done: number, total: number) => void, at?: number, fitShape = false): Promise<void> {
  file ??= (await pickFiles('application/pdf'))[0];
  if (!file) return;
  // Keep the original file on this device. Its pages are drawn only when
  // shown (see io/pdfpages.ts), so even a book of hundreds of MB opens in
  // seconds, and a saved PDF reuses the real pages (small and sharp).
  const source = await saveSource(file).catch(() => '');
  if (source) {
    const { openSource, pageSrc } = await import('./pdfpages');
    const pdf = await openSource(source, file);
    if (!fitShape && (await relinkBook(pdf, source))) return;
    // A new notebook made from this file: its pages take the shape of the file's first page.
    if (fitShape) {
      const first = await pdf.getPage(1);
      const v = first.getViewport({ scale: 1 });
      store.setShape(v.height / v.width);
    }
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
        const p = newPage(store.page.bg, 'none');
        p.shape = shape;
        p.els = [img];
        pages[i - 1] = p;
      });
      onProgress?.(nums[nums.length - 1], n);
      await new Promise((r) => setTimeout(r, 0));
    }
    void import('./pdfpages').then((m) => m.warmSmalls(source, Math.min(n, 40)));
    return addPdfPages(board, pages, at);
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
  if (fitShape) {
    const v = (await pdf.getPage(1)).getViewport({ scale: 1 });
    store.setShape(v.height / v.width);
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
    const p = newPage(store.page.bg, 'none');
    p.shape = base.height / base.width;
    p.els = [img];
    pages.push(p);
    onProgress?.(i, pdf.numPages);
  }
  await task.destroy();
  addPdfPages(board, pages, at);
}

/** Put the pages of an opened PDF into the notebook (in place of an empty page, or after this one). */
function addPdfPages(board: Board, pages: Page[], at?: number): void {
  if (!pages.length) return;
  const all = store.doc.pages.slice();
  if (at !== undefined) {
    // A chosen place (start, after this page, or after the last page); the first new page opens.
    const k = Math.max(0, Math.min(all.length, at));
    all.splice(k, 0, ...pages);
    store.commit(all, k);
    board.fitPage();
    return;
  }
  // Replace the current page if it is empty, otherwise insert after it.
  const replace = store.page.els.length === 0;
  all.splice(replace ? store.index : store.index + 1, replace ? 1 : 0, ...pages);
  store.commit(all, replace ? store.index : store.index + 1);
  board.fitPage();
}

/**
 * The same book was opened here before this version kept original files:
 * its pages are pictures with the teacher's writing on them. Offer to link
 * them to this file (nothing on the pages changes), so Save as PDF becomes
 * small. Matched by page count and page shapes. True if linked.
 */
async function relinkBook(pdf: { numPages: number; getPage(i: number): Promise<{ getViewport(o: { scale: number }): { width: number; height: number } }> }, source: string): Promise<boolean> {
  // Runs of book pages (a locked picture first on the page) without a kept original.
  const runs: number[][] = [];
  let run: number[] = [];
  store.doc.pages.forEach((p, i) => {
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
    const e = store.doc.pages[match[j]].els[0] as ImageEl;
    if (Math.abs(vp.width / vp.height - e.w / e.h) > 0.02 * (e.w / e.h)) return false;
  }
  if (!confirm(`This notebook already has these ${pdf.numPages} pages (opened earlier). Link them to this file so "Save as PDF" is much smaller? Your writing stays as it is.\n\nOK = link the pages · Cancel = add the PDF again as new pages`)) return false;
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

// ---------------------------------------------------------------------------
// Save / open lesson files

/** A .teachly file: the whole notebook, every picture written out in it (so it opens anywhere). */
export async function saveFile(): Promise<void> {
  const doc = store.doc;
  const whole = { ...doc, pages: await inlinePictures(doc.pages) };
  const blob = new Blob([JSON.stringify(whole)], { type: 'application/octet-stream' });
  download(blob, `${safeName(doc.title)}.teachly`);
}

export async function openFile(file?: File): Promise<void> {
  // iPad / iPhone do not know the .teachly type and would grey the file out.
  file ??= (await pickFiles(isAppleTouch() ? '' : '.teachly,.pnbackup,.json,application/json,application/octet-stream'))[0];
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text()) as Doc;
    // A backup of all notebooks: bring back every one that is not on this device yet.
    const bk = await import('./backup');
    if (bk.isBackup(raw)) {
      const { added, kept } = await bk.restoreBackup(raw);
      toast(added ? `${added} notebook${added === 1 ? '' : 's'} brought back${kept ? ` (${kept} already here)` : ''}. They are in My notebooks.` : 'Every notebook in this backup is already here', 5000);
      return;
    }
    if (!Array.isArray(raw.pages)) throw new Error('Not a Physica Notes file');
    // A file made by an older version is brought up to the current format the same safe way.
    const { doc } = migrateDoc({ ...raw, pages: raw.pages.length ? raw.pages : [newPage()] });
    store.loadDoc({ version: 1, schema: doc.schema, title: doc.title || file.name.replace(/\.\w+$/, ''), pages: doc.pages, ...(doc.orient === 'portrait' ? { orient: 'portrait' as const } : {}), ...(doc.shape ? { shape: doc.shape } : {}) });
  } catch (e) {
    // (a PDF or Word file never comes here: Open file sends those to PDF / Word)
    alert(e instanceof SyntaxError ? 'This is not a Physica Notes file (.teachly), so it could not be opened. PDFs open from ☰ menu → PDF.' : `Could not open file: ${(e as Error).message}`);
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
