import { uid } from '../geometry';
import { dataPictures, picturesOn, storePictures, withKeys } from './assets';
import { atomic, get, getMany, getUnder, has, keysUnder, look, put, serial, under } from './idb';
import { migrateDoc, SCHEMA } from './migrate';
import { forgetImage, imagesReady, pageRegion, renderRegion } from '../renderer';
import { PAGE } from '../page';
import { newPage, pageRect, store } from '../store';
import { IS_PANE, paneKey, splitHost } from '../pane';

/** A split screen is open (or comes back on start). */
const readSplitOpen = (): boolean => {
  try {
    return JSON.parse(localStorage.getItem('teachly.split') ?? 'null')?.open === true;
  } catch {
    return false;
  }
};
import type { KeptPdf } from './bundle';
import type { Doc, El, ImageEl, Page } from '../types';
import { doing } from '../hangs';

// On-device notebook library (IndexedDB). Unlimited notebooks, each saved
// on its own, with a small entry (title, cover picture) so the library opens
// instantly even with hundreds of notebooks.
//
// No record a save writes is shared by two notebooks, and none is bigger than about 60 KB. The browser keeps a bigger
// one in a file of its own, and a power cut at the wrong moment takes that file: the record can never be read again, and
// every transaction that touches it fails. The list of all notebooks with their covers was one such record, written at
// every save: once its file was gone nothing could be saved any more ("Not saved") and all notebooks seemed deleted
// (owner's board, 19 and 21 December).

export interface NotebookMeta {
  id: string;
  title: string;
  updated: number;
  pages: number;
  /** Small JPEG of the first page. */
  thumb: string;
  /** Folder id ('' or missing = not in a folder). */
  folder?: string;
  /** When it was put in the trash (missing = not in the trash). */
  trashed?: number;
  /** Chosen notebook cover (see ui/covers.ts); missing = show the first page. */
  cover?: string;
  /** A tall (vertical) notebook? Decides the shape of its cover. Missing = wide. */
  portrait?: boolean;
  /** Starred by the teacher (shows in Favorites). */
  fav?: boolean;
  /** The stored pictures and PDFs its pages use. Missing = last saved before 30 December: the one list of then (SRCREFS) tells it. '?' among them = not known. */
  uses?: string[];
}

export interface Folder {
  id: string;
  name: string;
  created: number;
}

/** A notebook's entry in My notebooks. */
const ENTRY = 'nm:';
/** The list of all entries in one record, as it was kept until 30 December. */
const OLD_LIST = 'library';
// (the second side of a split screen remembers its own last notebook)
const LAST = paneKey('teachly.lastNotebook');
const FOLDERS = 'folders';
/** Which notebooks use a stored picture or PDF (key → ids), kept in one record for all of them until 30 December. */
const SRCREFS = 'srcrefs';

/** Notebooks, newest first. Ones in the trash only when asked for. */
export async function listNotebooks(withTrash = false): Promise<NotebookMeta[]> {
  try {
    return (await entries()).filter((m) => withTrash || !m.trashed).sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

/** Every notebook's entry. */
async function entries(): Promise<NotebookMeta[]> {
  const left = await oneEach();
  const list = await getUnder<NotebookMeta>(ENTRY).catch(async () => {
    const { broken } = await getMany(await keysUnder(ENTRY));
    left.push(...(await bringBack(broken)));
    return (await getMany<NotebookMeta>(await keysUnder(ENTRY))).got.filter((m): m is NotebookMeta => !!m);
  });
  const ids = new Set(list.map((m) => m.id));
  return [...list, ...left.filter((m) => !ids.has(m.id))];
}
/**
 * An entry for each notebook in the one list of all notebooks, if there is one (from before 30 December, or a window that
 * still runs that version). Returns the ones that could not be written (a full device): they are still only in that list.
 */
const oneEach = (): Promise<NotebookMeta[]> => (parting ??= takeOver().finally(() => (parting = null)));
/** (whoever asks meanwhile waits for the same one: making the list anew reads every notebook) */
let parting: Promise<NotebookMeta[]> | null = null;
async function takeOver(): Promise<NotebookMeta[]> {
  if (!(await has(OLD_LIST))) return [];
  const { got: [old], broken } = await getMany<NotebookMeta[]>([OLD_LIST]);
  if (broken.length) return bringBack(broken);
  const list = Array.isArray(old) ? old : [];
  try {
    await atomic<void>((os) => {
      for (const m of list) {
        const nb = os.getKey(`nb:${m.id}`), r = os.get(ENTRY + m.id);
        r.onsuccess = () => {
          const mine = r.result as NotebookMeta | undefined;
          // (what it uses is not taken over: that version may have saved it with other pictures since)
          if (nb.result !== undefined && (!mine || mine.updated < m.updated)) os.put({ ...m, thumb: m.thumb || mine?.thumb || '', folder: m.folder || mine?.folder || '' }, ENTRY + m.id);
        };
      }
      os.delete(OLD_LIST);
    });
    return [];
  } catch {
    return list;
  }
}
/** When an id was made (ids begin with the time), 0 if it does not say. */
const madeAt = (id: string): number => {
  const t = parseInt(id.slice(0, 8), 36);
  return t > 1.6e12 && t < Date.now() + 86_400_000 ? t : 0;
};
/**
 * Every notebook on the device that has no entry gets one, made from the notebook itself: title, pages and time are right,
 * its folder, star and cover were only in the entry. `broken`: entries, or the one list, that cannot be read any more; they
 * go in the same step. Returns the ones that could not be written (a full device).
 */
async function bringBack(broken: string[] = []): Promise<NotebookMeta[]> {
  for (const k of broken) unreadable.add(k);
  const have = new Set((await keysUnder(ENTRY)).filter((k) => !broken.includes(k)));
  const ids = (await keysUnder('nb:')).map((k) => k.slice(3)).filter((id) => !have.has(ENTRY + id));
  if (!ids.length && !broken.length) return [];
  const back: NotebookMeta[] = [], again: string[] = [];
  const add = async (id: string, head?: StoredHead) => {
    const pages = head?.pageKeys ?? (head ? [] : await pagesOf(id));
    const n = pages.length || head?.pages?.length;
    if (!n) return;
    const updated = Math.max(madeAt(id), ...(head?.pages ?? []).map((p) => madeAt(p.id ?? '')), ...pages.map((k) => madeAt(k.slice(4 + id.length)))) || Date.now();
    // (what it uses: seen here if it holds its pages itself; else the old record of all notebooks knows, as long as today's version has never saved on this device)
    const uses = head?.pages?.length && head.pages.every((p) => Array.isArray(p.els)) ? usedKeys(head) : broken.includes(OLD_LIST) && !have.size ? undefined : ['?'];
    back.push({ id, title: head?.title || 'Recovered notebook', updated, pages: n, thumb: '', folder: '', ...(uses && { uses }) });
  };
  // (one at a time: a notebook not saved since November holds all of its pages itself, and a board has little memory)
  for (const id of ids) {
    const { got: [head], broken: lost } = await getMany<StoredHead>([`nb:${id}`], []);
    if (lost.length) again.push(id);
    else await add(id, head);
  }
  const { got } = await getMany<StoredHead>(again.map((id) => `nb:${id}`));
  for (const [i, id] of again.entries()) await add(id, got[i]);
  try {
    let n = 0;
    await atomic<void>((os) => {
      for (const k of broken) os.delete(k);
      for (const m of back) {
        const r = os.getKey(ENTRY + m.id);
        r.onsuccess = () => r.result === undefined && (n++, os.put(m, ENTRY + m.id));
      }
    });
    if (n) listNotes.push(`${n} notebook${n === 1 ? ' was' : 's were'} missing from My notebooks (a power cut can damage the list) and ${n === 1 ? 'is' : 'are'} back.`);
    return [];
  } catch {
    return back;
  }
}
/** Change the entries of these notebooks (nothing in the notebooks themselves). */
async function change(ids: string[], to: (m: NotebookMeta) => NotebookMeta): Promise<void> {
  const left = await oneEach();
  await atomic<void>((os) => {
    for (const id of ids) {
      const r = os.get(ENTRY + id);
      r.onsuccess = () => {
        const m = (r.result as NotebookMeta | undefined) ?? left.find((x) => x.id === id);
        if (m) os.put(to(m), ENTRY + id);
      };
    }
  });
}

// Covers are only redrawn when the first page actually changed.
const covers = new WeakMap<object, string>();
/** While the teacher is writing, a changed first page keeps the old cover; the new one is drawn when the app is left or hidden, or a save is asked for (drawing it costs lag). */
export const coverMode = { final: false };
/** The notebook's cover does not show its first page as it is now. */
export function coverStale(doc: Doc): boolean {
  return !covers.has(doc.pages[0]);
}
async function coverThumb(doc: Doc, now = coverMode.final, wait = 2500): Promise<string> {
  const first = doc.pages[0];
  const known = covers.get(first);
  if (known !== undefined) return known;
  // never while the teacher works (a whole page drawn and encoded at once was a jolt every half minute while
  // writing on a full page); the old cover stays until the app is left, hidden or the notebook list is opened
  if (!now) return '';
  try {
    // Pictures come from the device when first drawn: wait for them, or the cover would be blank.
    const ready = await imagesReady(first, wait);
    // In the page's own shape (a tall A4 notebook gets a tall cover), at most 240 × 180.
    const r = pageRegion(first.els, pageRect(first, doc));
    const k = Math.min(240 / r.w, 180 / r.h);
    const img = renderRegion(first, r, Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))).toDataURL('image/jpeg', 0.7);
    if (ready) covers.set(first, img);
    return img;
  } catch {
    return '';
  }
}

/** A notebook that has no picture in the list (it came back from a backup, or its entry was lost) gets one from its first page. */
export async function drawCover(id: string): Promise<{ thumb: string; portrait: boolean } | null> {
  const raw = (await readDoc(id, 1).catch(() => undefined))?.doc;
  if (!raw?.pages?.length) return null;
  const { doc } = migrateDoc(raw);
  const thumb = await coverThumb(doc, true, 8000), portrait = isPortrait(doc);
  // (its pictures are let go of again: a page of a book takes 20 MB)
  const open = new Set(store.doc.pages.flatMap((p) => picturesOn(p).map((e) => e.src)));
  for (const e of picturesOn(doc.pages[0])) if (!open.has(e.src)) forgetImage(e.src);
  if (!thumb) return null;
  // (a picture that did not come in time: shown without it for now, and drawn again the next time)
  if (!coverStale(doc)) await serial(() => change([id], (m) => ({ ...m, thumb: m.thumb || thumb, portrait }))).catch(() => undefined);
  return { thumb, portrait };
}

/** Notebooks that still have to be written although nothing was changed in them: repaired / converted when opened, or just opened from a file. */
export const pendingMigration = new Set<string>();
const openNotes = new Map<string, string[]>(), listNotes: string[] = [];
/** What had to be repaired: in the list of notebooks, and in this notebook when it was opened (told once). */
export function takeNotes(id = ''): string[] {
  const n = [...listNotes.splice(0), ...(openNotes.get(id) ?? [])];
  openNotes.delete(id);
  return n;
}

// ---------------------------------------------------------------------------
// Each page is stored on its own (pg:<notebook>:<page>), the notebook itself only lists them. A save writes just the
// pages that changed since the last save: writing the whole notebook every time took the app away for up to a second
// on a board once a lesson had grown to hundreds of pages, and the board began to hang during long lessons.
// A page also has a second place (the same key with "@" at its end), used when a save has to go in small parts.
// The lines of a full page (often 200 to 500 KB) are in parts: each part is written once and then stays as it is; the page
// record lists them and holds only the last lines itself. So the next line written costs one small record, however full
// the page, and nothing is ever big enough for a file of its own (see the top).

/** The stored notebook: everything but the pages, which are listed by key. */
type StoredHead = Doc & { pageKeys?: string[] };
/** A stored page: the pieces in its parts come first, then its own. */
type StoredPage = Page & { parts?: string[] };
/** Between a page's key and the name of a part. */
const PART = '\u0001';
/** A part, or what the page record holds itself, is at most about this many bytes (the browser's limit is 65,536). */
const BIG = 52_000;
/** The most bytes a piece takes when it is stored (a number of a line: up to 13). */
const weight = (e: El): number =>
  e.type === 'path' ? 300 + e.pts.length * 13 + (e.rings || e.graph ? JSON.stringify([e.rings, e.graph]).length * 2 : 0) : e.type === 'image' ? 900 + (e.tex?.s.length ?? 0) * 2 : 400 + JSON.stringify(e).length * 2;
/** The page a page record or a part belongs to. */
const baseOf = (key: string): string => key.split(PART)[0].replace(/@$/, '');
/** A page's other place. */
const otherPlace = (key: string): string => (key.endsWith('@') ? key.slice(0, -1) : `${key}@`);
/** The pages of a notebook that are on the device, in the order they were made (one that is in both places: the later one). */
const pagesOf = async (id: string): Promise<string[]> => [...new Map((await keysUnder(`pg:${id}:`)).filter((k) => !k.includes(PART)).map((k) => [baseOf(k), k])).values()];

interface Part {
  key: string;
  els: El[];
  size: number;
}
/** The parts on the device, found by their first piece. Pieces never change (a changed one is a new object), so a part is still right as long as its pieces follow each other on the page. */
const partOf = new WeakMap<El, Part>();
/** How a page was cut last (a save that failed is tried again with the same parts). */
const cuts = new WeakMap<Page, { base: string; parts: Part[] }>();
/** Cut a page into parts, from its first piece on; the pieces after the last part stay in the page record. The parts already on the device are used again wherever they are still right. */
function cut(base: string, page: Page): Part[] {
  const last = cuts.get(page);
  if (last?.base === base) return last.parts;
  const { els } = page, parts: Part[] = [];
  /** The part on the device that begins with piece i, if all of it is still on the page like that. */
  const there = (i: number): Part | undefined => {
    const p = partOf.get(els[i]);
    return p?.key.startsWith(base + PART) && p.els.every((e, k) => e === els[i + k]) ? p : undefined;
  };
  let from = 0, size = 0;
  const end = (to: number) => {
    if (to > from) {
      const p = there(from);
      parts.push(p?.els.length === to - from ? p : { key: `${base}${PART}${uid()}`, els: els.slice(from, to), size });
    }
    from = to;
    size = 0;
  };
  for (let i = 0; i < els.length; ) {
    const p = there(i);
    // (what fits together goes into one part, or a page rubbed out here and there would end in crumbs)
    if (p && p.size > BIG / 4 && (!size || size + p.size > BIG)) {
      end(i);
      size = p.size;
      end((i += p.els.length));
      continue;
    }
    const w = weight(els[i]);
    if (size && size + w > BIG) end(i);
    size += w;
    i++;
  }
  if (size > BIG) end(els.length); // (one very long line: the page record itself stays small)
  cuts.set(page, { base, parts });
  return parts;
}

/**
 * Pages of each notebook that are on the device exactly as they are now (page object → the key it is stored under): only
 * those of the last save. A page as it was before (Undo brings back that very object) is not there any more, and is written again.
 */
const onDevice = new Map<string, WeakMap<Page, string>>();
/** The key of every page of a notebook (a page id used twice gets a numbered key). */
function pageKeys(id: string, pages: Page[]): string[] {
  const seen = new Map<string, number>();
  return pages.map((p) => {
    const n = seen.get(p.id) ?? 0;
    seen.set(p.id, n + 1);
    return `pg:${id}:${p.id}${n ? `~${n}` : ''}`;
  });
}
/** Pages shown in the place of one that could not be read. Its record stays as it is until something is written on the page (the device may only have been slow). */
const standIn = new WeakSet<Page>();
/** A stored notebook with its pages put back, and the key of each (stored either way: pages listed by key, or inside as before). `first`: only so many pages. */
async function readDoc(id: string, first = Infinity): Promise<{ doc: Doc; keys?: string[] } | undefined> {
  const got = new Map<string, unknown>();
  const partsIn = (k: string) => (got.get(k) as StoredPage | undefined)?.parts ?? [];
  let head: StoredHead | undefined, keys: string[] = [];
  try {
    await look<void>((os) => {
      const read = (k: string, then?: () => void) => {
        const r = os.get(k);
        r.onsuccess = () => (got.set(k, r.result), then?.());
      };
      read(`nb:${id}`, () => {
        head = got.get(`nb:${id}`) as StoredHead | undefined;
        keys = head?.pageKeys?.slice(0, first) ?? [];
        for (const k of keys) read(k, () => partsIn(k).forEach((x) => read(x)));
      });
    });
  } catch {
    // one of them cannot be read (see getMany): the others, one by one
    const some = async (list: string[]) => {
      const { got: values, broken } = await getMany(list);
      list.forEach((k, i) => got.set(k, values[i]));
      for (const k of broken) unreadable.add(k);
      return broken.length > 0;
    };
    const noHead = await some([`nb:${id}`]);
    head = got.get(`nb:${id}`) as StoredHead | undefined;
    // (the notebook's own record is gone: its pages are still there)
    keys = (head?.pageKeys ?? (noHead ? await pagesOf(id) : [])).slice(0, first);
    await some(keys);
    await some(keys.flatMap(partsIn));
    if (noHead && keys.length) {
      await some([ENTRY + id, `rv:${id}`]);
      head = { version: 1, title: (got.get(ENTRY + id) as NotebookMeta | undefined)?.title ?? 'Recovered notebook', schema: SCHEMA, rev: got.get(`rv:${id}`) as number | undefined, pages: [], pageKeys: keys };
    }
  }
  if (!head) return undefined;
  if (!Array.isArray(head.pageKeys)) return { doc: head };
  const pages = keys.map((k): Page | undefined => {
    const p = got.get(k) as StoredPage | undefined;
    if (!p?.parts) return p;
    const { parts, ...page } = p;
    const mine = parts.map((key) => ({ key, els: got.get(key) })).filter((x): x is Part => !!(x.els as El[] | undefined)?.length);
    for (const x of mine) partOf.set(x.els[0], { ...x, size: x.els.reduce((n, e) => n + weight(e), 0) });
    const whole: Page = { ...page, els: [...mine.flatMap((x) => x.els), ...page.els] };
    if (mine.length < parts.length) standIn.add(whole);
    return whole;
  });
  const { pageKeys: _k, ...rest } = head;
  return { doc: { ...rest, pages: fillGaps(pages, keys) }, keys };
}
/**
 * An empty page in the place of each one that could not be read, so every other page keeps its number. Between two pages
 * of one PDF it is certain which of its pages was there: that one is shown again (only the writing on it is gone).
 */
function fillGaps(pages: (Page | undefined)[], keys: string[]): Page[] {
  const sheet = (p?: Page) => p && picturesOn(p).find((e) => e.pdf);
  return pages.map((p, i) => {
    if (p) return p;
    let a = i, b = i;
    while (a > 0 && !pages[a]) a--;
    while (b < pages.length - 1 && !pages[b]) b++;
    const near = pages[a] ?? pages[b], before = sheet(pages[a]), after = sheet(pages[b]);
    const page: Page = { id: baseOf(keys[i]).replace(/^pg:[^:]*:|~\d+$/g, ''), bg: near?.bg ?? '#000000', pattern: near?.pattern ?? 'none', els: [], ...(near?.shape ? { shape: near.shape } : {}) };
    if (before?.pdf && after?.pdf && before.pdf.src === after.pdf.src && after.pdf.page - before.pdf.page === b - a) {
      const pdf = { src: before.pdf.src, page: before.pdf.page + i - a };
      page.els.push({ ...before, id: uid(), src: `pdfp:${pdf.src}:${pdf.page}`, pdf });
    }
    standIn.add(page);
    return page;
  });
}
/** Everything of a notebook but what others may use too (pictures, PDFs). */
const recordsOf = (id: string): (string | IDBKeyRange)[] => [ENTRY + id, `nb:${id}`, `rv:${id}`, under(`pg:${id}:`), under(`bak:${id}:`)];

/** Original notebook data of every notebook that was converted: bak:<id>:v<format>. */
const backupKey = (id: string, v: number) => `bak:${id}:v${v}`;

/**
 * Notebooks the teacher has left whose last writing is not on the device yet (put here by the autosave, taken out once it
 * is written). Opening one gives this newest state, never the older one on the device: a wrong tab tapped and straight
 * back must not lose the last lines.
 */
export const unsaved = new Map<string, Doc>();
/** The same list of the other side of a split screen. */
const theirs = () => splitHost()?.unsaved(IS_PANE ? 'b' : 'a');
/**
 * `doc` is the newest state of its notebook now: it was opened here, or changed (a new name, a PDF's pages). If a state
 * from before still waits, here or on the other side, this one waits here instead. So a notebook never waits twice (it
 * did, with the device full, and opened without the writing of the other side).
 */
export function newest(doc: Doc): void {
  const id = doc.id!, was = unsaved.get(id) ?? theirs()?.get(id);
  if (!was || (was.rev ?? 0) > (doc.rev ?? 0)) return;
  theirs()?.delete(id);
  unsaved.set(id, doc);
}
/** A notebook deleted for good: nothing of it waits any more. */
const forget = (id: string) => [unsaved, theirs()].forEach((m) => m?.delete(id));

/** Records found unreadable (shown in the save error, so a photo of it says what is wrong). */
export const unreadable = new Set<string>();
/** A save the device has not answered after so long is given up and tried again (ms). */
const PATIENCE = 30_000;

/**
 * One notebook write, all or nothing:
 *  1. its pictures are stored (own transaction; if that fails nothing else is touched),
 *  2. then the notebook, its changed pages and its entry in the list are written in ONE
 *     transaction, and only if no newer revision of the notebook is already stored.
 * Writes run one after another, so an older save can never finish after a newer one.
 */
async function writeNotebook(input: Doc, folder?: string): Promise<{ doc: Doc; saved: boolean }> {
  const doc = input.id ? input : { ...input, id: uid() };
  const id = doc.id!;
  const pics = await storePictures(dataPictures(doc));
  const stored: Doc = { ...withKeys(doc, pics), schema: SCHEMA, rev: doc.rev ?? 0 };
  const thumb = await coverThumb(doc);
  const uses = usedKeys(stored);
  for (const k of uses) mayReturn.add(k);
  const left = await oneEach();
  // only the pages that changed since the last save are written; the notebook lists its pages by key
  const known = onDevice.get(id);
  const bases = pageKeys(id, stored.pages);
  const keys = bases.map((k, i) => (known?.get(doc.pages[i]) === `${k}@` ? `${k}@` : k));
  const changed = doc.pages.flatMap((p, i) => {
    if (known?.get(p) === keys[i]) return [];
    const { els } = stored.pages[i], parts = cut(bases[i], p);
    let at = 0;
    const puts = parts.map((x): [string, El[]] => [x.key, els.slice(at, (at += x.els.length))]);
    const page: StoredPage = at ? { ...stored.pages[i], els: els.slice(at), parts: parts.map((x) => x.key) } : stored.pages[i];
    return [{ i, page, parts, puts }];
  });
  const { pages: _pages, ...rest } = stored;
  const head: StoredHead = { ...rest, pages: [], pageKeys: keys };
  /** Records of this notebook that can no longer be read: they are written new without being asked for (that would end the whole write). */
  const bad = new Set<string>();
  const write = (withPages = true) => atomic<boolean>((os, done, guard) => {
    const read = <T>(key: string, then: (v?: T) => void) => {
      if (bad.has(key)) return then();
      const r = os.get(key);
      r.onsuccess = guard(() => then(r.result as T | undefined));
    };
    const keysIn = (prefix: string, then: (keys: string[]) => void) => {
      const r = os.getAllKeys(under(prefix));
      r.onsuccess = guard(() => then(r.result.map(String)));
    };
    const proceed = (curRev?: number) => {
      // A newer revision is already stored (another window, a slow older save): keep it.
      if (curRev !== undefined && curRev > (stored.rev ?? 0)) return done(false);
      read<NotebookMeta>(ENTRY + id, (mine) => {
        const prev = mine ?? left.find((m) => m.id === id);
        const meta: NotebookMeta = { id, title: doc.title, updated: Date.now(), pages: doc.pages.length, thumb: thumb || prev?.thumb || '', folder: folder ?? prev?.folder ?? '', portrait: isPortrait(doc), uses };
        // (a page that could not be read is still listed: so is what it uses)
        if (doc.pages.some((p) => standIn.has(p) && known?.has(p))) meta.uses = [...new Set([...uses, ...(prev?.uses ?? ['?'])])];
        if (prev?.trashed) meta.trashed = prev.trashed;
        if (prev?.cover) meta.cover = prev.cover;
        if (prev?.fav) meta.fav = true;
        os.put(meta, ENTRY + id);
      });
      // A page's parts: the new ones are written, and any that is not there any more (after Undo); of what else is there of the
      // page, all goes (also a page left in its other place by a save in small parts that did not get to its end).
      const around = ({ i, puts }: (typeof changed)[number], there: string[]) => {
        const old = new Set(there);
        old.delete(keys[i]);
        for (const [k, els] of puts) if (!old.delete(k)) os.put(els, k);
        for (const k of old) os.delete(k);
      };
      // (many pages at once, a whole PDF: one question for all of them, or the board stands still for a moment)
      if (changed.length > 20)
        keysIn(`pg:${id}:`, (all) => {
          const of = new Map<string, string[]>(bases.map((b) => [b, []]));
          for (const k of all) of.get(baseOf(k))?.push(k);
          for (const c of changed) around(c, of.get(bases[c.i])!);
        });
      for (const c of changed) {
        if (withPages) os.put(c.page, keys[c.i]);
        if (changed.length > 20) continue;
        os.delete(otherPlace(keys[c.i]));
        keysIn(bases[c.i] + PART, (there) => around(c, there));
      }
      // pages taken out of the notebook since the last save are removed
      read<StoredHead>(`nb:${id}`, (before) => {
        const now = new Set(keys), pages = new Set(bases);
        const clear = (was: string[]) => {
          for (const k of was) if (!pages.has(baseOf(k))) os.delete(under(baseOf(k) + PART));
          for (const k of was) if (!now.has(k) && !k.includes(PART)) os.delete(k);
        };
        if (before) clear(before.pageKeys ?? []);
        else keysIn(`pg:${id}:`, clear);
        os.put(head, `nb:${id}`);
      });
      os.put(stored.rev ?? 0, `rv:${id}`);
      done(true);
    };
    read<number>(`rv:${id}`, (rv) => {
      if (typeof rv === 'number') return proceed(rv);
      // A notebook saved before revision notes existed: read it once.
      read<Doc>(`nb:${id}`, (old) => proceed(old && (old.rev ?? 0)));
    });
  }, PATIENCE);
  let saved: boolean;
  try {
    saved = await write().catch(async (e) => {
      const { broken } = await getMany([`rv:${id}`, `nb:${id}`, ENTRY + id]);
      if (!broken.length) throw e;
      for (const k of broken) unreadable.add(k), bad.add(k);
      return write();
    });
  } catch (e) {
    // Too much at once for this device (many new pages, e.g. a whole PDF): the pages go in small parts, each its
    // own write, then the notebook itself. A page written early is harmless: it goes beside the one it replaces, and
    // the notebook lists it only once saved. So the device always holds one whole state, also after a power cut.
    const listed = new Set((await get<StoredHead>(`nb:${id}`).catch(() => undefined))?.pageKeys);
    for (const { i } of changed) if (listed.has(keys[i])) keys[i] = otherPlace(keys[i]);
    const puts = changed.flatMap(({ i, page, puts }): [string, unknown][] => [...puts, [keys[i], page]]);
    if (puts.length < 2) throw e;
    for (let i = 0; i < puts.length; i += 4) await put(puts.slice(i, i + 4));
    saved = await write(false);
  }
  if (saved) {
    // these pages are on the device as they are now: the next save skips them while they stay unchanged
    onDevice.set(id, new WeakMap(doc.pages.map((p, i) => [p, keys[i]])));
    for (const { parts } of changed) for (const x of parts) partOf.set(x.els[0], x);
    pendingMigration.delete(id);
    if (unsaved.get(id) === input) unsaved.delete(id);
    try {
      localStorage.setItem(LAST, id);
    } catch {
      /* ignore */
    }
  }
  return { doc, saved };
}

/** Save a notebook (gives it an id first if it has none). It stays in its folder unless `folder` is given ('' = no folder). */
export async function saveNotebook(doc: Doc, folder?: string): Promise<Doc> {
  if (doc.id) newest(doc);
  return (await serial(() => writeNotebook(doc, folder))).doc;
}

/** The same, but says whether it was written (false: a newer revision is already stored). Errors are thrown. */
export async function saveNotebookChecked(doc: Doc): Promise<boolean> {
  return (await serial(() => writeNotebook(doc))).saved;
}

export function loadNotebook(id: string): Promise<Doc | null> {
  const waiting = unsaved.get(id) ?? theirs()?.get(id);
  if (waiting) return Promise.resolve(waiting);
  return doing('opening a notebook', () => loadNotebookNow(id));
}
let tapped = '';
/**
 * The notebook the teacher tapped. A big one takes a slow board a moment, and is tapped again meanwhile, or another one is:
 * only the last one tapped opens, and once (opened a second time it was back to how it was before the first lines written
 * in it). undefined: nothing to open for this tap.
 */
export async function tappedNotebook(id: string): Promise<Doc | null | undefined> {
  if (id === tapped) return undefined;
  tapped = id;
  const doc = await loadNotebook(id);
  if (id !== tapped) return undefined;
  tapped = '';
  return doc;
}
async function loadNotebookNow(id: string): Promise<Doc | null> {
  try {
    const read = await readDoc(id);
    const raw = read?.doc;
    if (!raw || !Array.isArray(raw.pages) || !raw.pages.length) return null;
    const m = migrateDoc(raw);
    const notes = m.from < SCHEMA ? [...m.notes] : []; // (a small repair in today's format needs no words)
    // An older format: keep the untouched original before anything is rewritten.
    if (m.from < SCHEMA) {
      try {
        await serial(async () => {
          if (!(await get(backupKey(id, m.from)))) await put([[backupKey(id, m.from), raw]]);
        });
      } catch {
        notes.push('A copy of the original could not be kept (the device storage is nearly full).');
      }
    }
    if (m.changed) pendingMigration.add(id);
    const doc = { ...m.doc, id };
    if (notes.length) notes.unshift('This notebook was saved by an older version and updated safely (the original is kept).');
    const lost = doc.pages.flatMap((p, i) => (standIn.has(p) ? [i + 1] : []));
    if (lost.length)
      notes.push(`${lost.length > 1 ? `${lost.length} pages (${lost.slice(0, 8).join(', ')}${lost.length > 8 ? '…' : ''})` : `Page ${lost[0]}`} could not be read from this device (a power cut can damage a page). All the other pages are here.`);
    if (notes.length) openNotes.set(id, notes);
    for (const k of usedKeys(doc)) mayReturn.add(k);
    // pages read exactly as stored (each on its own) need no writing until they change
    const keys = read.keys?.length === doc.pages.length ? read.keys : [];
    onDevice.set(id, new WeakMap(doc.pages.flatMap((p, i): [Page, string][] => (keys[i] && (!m.changed || standIn.has(p)) ? [[p, keys[i]]] : []))));
    return doc;
  } catch {
    return null;
  }
}

/** It is on the device and not in the trash (asked at the start: not of the whole list, which may first have to be made anew). */
async function live(id: string): Promise<boolean> {
  const mine = await get<NotebookMeta>(ENTRY + id).catch(() => undefined);
  if (mine) return !mine.trashed;
  const old = await get<NotebookMeta[]>(OLD_LIST).then((l) => l ?? [], () => null);
  return old ? old.some((m) => m.id === id && !m.trashed) : has(`nb:${id}`);
}
/** The notebook that was open last time (moves an old single autosave into the library). */
export async function loadLastNotebook(): Promise<Doc | null> {
  try {
    let id: string | null = null;
    try {
      id = localStorage.getItem(LAST);
    } catch {
      /* ignore */
    }
    if (id && (await live(id))) {
      const doc = await loadNotebook(id);
      if (doc) return doc;
    }
    const old = await get<Doc>('current').catch(() => undefined);
    if (old && Array.isArray(old.pages) && old.pages.length) {
      const doc = await saveNotebook({ ...old, title: old.title || 'My first notebook' });
      await put([], ['current']);
      return doc;
    }
    // the latest notebook, but not the one the other side of a split screen keeps open
    let other: string | null = null;
    try {
      other = localStorage.getItem(IS_PANE ? 'teachly.lastNotebook' : 'teachly.lastNotebook.b');
    } catch {
      /* ignore */
    }
    // (one that does not open does not keep the next ones closed)
    const list = (await listNotebooks()).filter((x) => x.id !== id && !(x.id === other && (IS_PANE || readSplitOpen())));
    for (const m of list.slice(0, 5)) {
      const doc = await loadNotebook(m.id);
      if (doc) return doc;
    }
    return null;
  } catch {
    return null;
  }
}

/** Delete = move to the trash (nothing is lost until the trash is emptied). */
export const trashNotebook = (id: string): Promise<void> => serial(() => change([id], (m) => ({ ...m, trashed: Date.now() })));

/** Take a notebook out of the trash (back into its folder if that still exists). */
export async function restoreNotebook(id: string): Promise<void> {
  return serial(async () => {
    const folders = new Set((await listFolders()).map((f) => f.id));
    await change([id], ({ trashed: _t, ...m }) => ({ ...m, folder: m.folder && folders.has(m.folder) ? m.folder : '' }));
  });
}

/** Remove a notebook for good. */
export const deleteNotebook = (id: string): Promise<void> => serial(async () => removeForGood([(await entries()).find((m) => m.id === id) ?? { id, title: '', updated: 0, pages: 0, thumb: '', uses: [] }]));

/** Empty the trash: every notebook in it is removed for good. */
export async function emptyTrash(): Promise<number> {
  return serial(async () => {
    const gone = (await entries()).filter((m) => m.trashed);
    await removeForGood(gone);
    return gone.length;
  });
}
async function removeForGood(gone: NotebookMeta[]): Promise<void> {
  const ids = gone.map((m) => m.id);
  ids.forEach(forget);
  const mine = await usedBy(gone).catch(() => new Set<string>());
  const left = await oneEach();
  await put(left.length ? [[OLD_LIST, left.filter((m) => !ids.includes(m.id))]] : [], ids.flatMap(recordsOf));
  for (const id of ids) onDevice.delete(id);
  await dropSources(mine);
}

export async function renameNotebook(id: string, title: string): Promise<void> {
  const doc = await loadNotebook(id);
  if (doc) await saveNotebook({ ...doc, title });
}

export async function duplicateNotebook(id: string): Promise<void> {
  const doc = await loadNotebook(id);
  const folder = (await listNotebooks()).find((m) => m.id === id)?.folder ?? '';
  if (!doc) return;
  const copy = await saveNotebook({ ...doc, id: uid(), title: `${doc.title} (copy)` }, folder);
  const cover = (await listNotebooks()).find((m) => m.id === id)?.cover;
  if (cover) await setCover(copy.id!, cover);
}

/** A vertical notebook: its first page is a tall book page, or the screen is held upright. */
export function isPortrait(doc: Doc): boolean {
  if (doc.shape) return doc.shape > 1.1;
  if (doc.orient === 'portrait') return true;
  const first = doc.pages[0];
  const book = first?.els.find((e): e is ImageEl => e.type === 'image' && !!e.locked);
  if (book) return book.h > book.w * 1.1;
  return PAGE.h > PAGE.w * 1.1;
}

/** Remember whether a notebook is vertical (for notebooks saved before this was known). */
export const setPortrait = (id: string, portrait: boolean): Promise<void> => serial(() => change([id], (m) => ({ ...m, portrait })));
/** Choose a notebook's cover ('' = none: the first page is shown). */
export const setCover = (id: string, cover: string): Promise<void> => serial(() => change([id], (m) => ({ ...m, cover: cover || undefined })));
/** Star / un-star a notebook. */
export const setFavorite = (id: string, fav: boolean): Promise<void> => serial(() => change([id], (m) => ({ ...m, fav: fav || undefined })));
/** Put a notebook into a folder ('' = out of every folder). Its pages are not touched. */
export const moveNotebook = (id: string, folder: string): Promise<void> => serial(() => change([id], (m) => ({ ...m, folder })));

// ---- folders -------------------------------------------------------------

export async function listFolders(): Promise<Folder[]> {
  try {
    return ((await get<Folder[]>(FOLDERS)) ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function createFolder(name: string): Promise<Folder> {
  return serial(async () => {
    const f: Folder = { id: uid(), name, created: Date.now() };
    await put([[FOLDERS, [...((await get<Folder[]>(FOLDERS)) ?? []), f]]]);
    return f;
  });
}

export async function renameFolder(id: string, name: string): Promise<void> {
  return serial(async () => {
    const all = (await get<Folder[]>(FOLDERS)) ?? [];
    await put([[FOLDERS, all.map((f) => (f.id === id ? { ...f, name } : f))]]);
  });
}

/** Add folders (from a backup) that are not here yet, keeping their ids so notebooks find them again. */
export async function mergeFolders(add: Folder[]): Promise<void> {
  return serial(async () => {
    const all = (await get<Folder[]>(FOLDERS)) ?? [];
    const ids = new Set(all.map((f) => f.id));
    const extra = add.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string' && !ids.has(f.id));
    if (extra.length) await put([[FOLDERS, [...all, ...extra]]]);
  });
}

/** Remove a folder. Its notebooks are kept: they go back to My notebooks. */
export async function deleteFolder(id: string): Promise<void> {
  return serial(async () => {
    await change((await entries()).filter((m) => m.folder === id).map((m) => m.id), (m) => ({ ...m, folder: '' }));
    await put([[FOLDERS, ((await get<Folder[]>(FOLDERS)) ?? []).filter((f) => f.id !== id)]]);
  });
}

export function blankNotebook(title: string, bg = '#000000', orient?: 'portrait'): Doc {
  return { version: 1, id: uid(), title, pages: [newPage(bg)], ...(orient ? { orient } : {}) };
}
/** A new notebook, saved. If the device cannot save it just now it waits like any other (the autosave tries again and says so): the lesson can start all the same. */
export async function newNotebook(title: string, bg?: string, orient?: 'portrait', folder?: string): Promise<Doc> {
  const nb = blankNotebook(title, bg, orient);
  return saveNotebook(nb, folder).catch(() => (unsaved.set(nb.id!, nb), nb));
}

/**
 * Never lose a notebook: any saved notebook that is missing from the library
 * list (for example if its entry was damaged) is put back into it.
 * Nothing is ever deleted here.
 */
export const recoverOrphans = (): Promise<unknown> => serial(() => bringBack()).catch(() => undefined);

// ---------------------------------------------------------------------------
// Original PDF files (so a saved PDF reuses the real pages: small and sharp)

/** Keep a copy of an opened PDF file on the device; returns its key. */
export async function saveSource(file: Blob): Promise<string> {
  const key = `src:${Date.now().toString(36)}:${uid()}`;
  // Stored as a file (no copy in memory), so even very big PDFs fit.
  await put([[key, file]]);
  return key;
}

/** The kept original as a file (older notebooks kept it as bytes). */
export async function loadSourceBlob(key: string): Promise<Blob | null> {
  try {
    const v = await get<Blob | ArrayBuffer>(key);
    if (!v) return null;
    return v instanceof Blob ? v : new Blob([v], { type: 'application/pdf' });
  } catch {
    return null;
  }
}

export async function loadSource(key: string): Promise<ArrayBuffer | null> {
  return (await loadSourceBlob(key))?.arrayBuffer() ?? null;
}

/** A page of a kept PDF, drawn once and stored (`pimg:<source>:<page>`). */
export async function getPagePicture(key: string): Promise<Blob | null> {
  try {
    return (await get<Blob>(key)) ?? null;
  } catch {
    return null;
  }
}

export async function putPagePicture(key: string, pic: Blob): Promise<void> {
  await put([[key, pic]]);
}

/** The source key a stored page picture belongs to. */
function pictureSource(k: string): string {
  return k.slice(5, k.lastIndexOf(':'));
}


function sourcesOf(doc: Doc): string[] {
  return [...new Set(doc.pages.flatMap((p) => picturesOn(p).flatMap((e) => (e.pdf ? [e.pdf.src] : []))))].sort();
}

/** The PDFs a notebook's pages come from, to go into a saved file (`skip`: already in it). One that cannot be read is left out: it must not spoil the file. */
export async function keptPdfs(doc: Doc, skip?: Set<string>): Promise<KeptPdf[]> {
  const out: KeptPdf[] = [];
  for (const key of sourcesOf(doc)) {
    if (skip?.has(key)) continue;
    const file = await loadSourceBlob(key);
    if (file?.size && (await file.slice(-1).arrayBuffer().catch(() => null))) out.push({ key, file });
  }
  return out;
}

/**
 * Pictures and PDFs no notebook on the device uses, but one may in a moment: taken off a page since the app started (Undo
 * brings them back), or put back from a saved file whose notebook is not saved yet. The tidy at a later start removes
 * them if nothing does.
 */
const mayReturn = new Set<string>();

/** PDFs from a saved file back on the device under their own keys (the ones already here stay as they are). */
export async function bringPdfs(pdfs: KeptPdf[]): Promise<void> {
  if (!pdfs.length) return;
  for (const { key } of pdfs) mayReturn.add(key);
  const here = new Set(await keysUnder('src:'));
  for (const { key, file } of pdfs) if (!here.has(key)) await put([[key, file]]);
}

/** Which of a notebook's PDFs are not on this device (brought back from a file that did not hold them). */
export async function lostPdfs(doc: Doc): Promise<string[]> {
  const keys = sourcesOf(doc);
  if (!keys.length) return [];
  const here = new Set(await keysUnder('src:'));
  return keys.filter((k) => !here.has(k));
}

/** Everything stored apart from the notebook that it uses: opened PDFs and picture assets. */
const usedKeys = (doc: Doc): string[] => [...new Set([...sourcesOf(doc), ...doc.pages.flatMap((p) => picturesOn(p).flatMap((e) => (e.src.startsWith('asset:') ? [e.src] : [])))])];

/** What these notebooks use, by their entries. '?' among it: not known for one of them. */
async function usedBy(list: NotebookMeta[]): Promise<Set<string>> {
  const used = new Set(list.flatMap((m) => m.uses ?? []));
  const older = new Set(list.filter((m) => !m.uses).map((m) => m.id));
  if (older.size) {
    const { got: [refs], broken } = await getMany<Record<string, string[]>>([SRCREFS]);
    if (broken.length || !refs) used.add('?');
    for (const [k, ids] of Object.entries(refs ?? {})) if (ids.some((id) => older.has(id))) used.add(k);
  }
  return used;
}

/** Notebooks deleted for good: their original PDFs go too, with the pages drawn from them, unless another notebook uses them. (Picture assets stay until the next start-up tidy: a copied element may still point at one.) */
async function dropSources(mine: Set<string>): Promise<void> {
  try {
    const rest = await usedBy(await entries());
    const gone = rest.has('?') ? [] : [...mine].filter((k) => k.startsWith('src:') && !rest.has(k));
    if (gone.length) await put([], gone.flatMap((k) => [k, under(`pimg:${k}:`)]));
  } catch {
    /* tidied up at the next start */
  }
}

/** At start: remove kept PDFs and pictures that no notebook uses (older than a day, so a fresh one is never touched). */
export async function dropUnusedSources(): Promise<void> {
  return serial(async () => {
    try {
      const list = await entries(), ids = new Set(list.map((m) => m.id));
      const used = await usedBy(list);
      // while it is not certain what every notebook on the device uses, nothing is removed
      if (used.has('?') || (await keysUnder('nb:')).some((k) => !ids.has(k.slice(3)))) return;
      const dayAgo = Date.now() - 86_400_000;
      const old = (src: string) => !used.has(src) && !mayReturn.has(src) && parseInt(src.split(':')[1], 36) < dayAgo;
      const keys = (await Promise.all(['src:', 'asset:', 'pimg:'].map(keysUnder))).flat();
      const unused = keys.filter((k) => old(k.startsWith('pimg:') ? pictureSource(k) : k));
      if (list.every((m) => m.uses) && (await has(SRCREFS))) unused.push(SRCREFS);
      if (unused.length) await put([], unused);
    } catch {
      /* try again next start */
    }
  });
}
