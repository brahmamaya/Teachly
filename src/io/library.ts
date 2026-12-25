import { uid } from '../geometry';
import { dataPictures, storePictures, withKeys } from './assets';
import { allKeys, atomic, db, get, put, serial, STORE } from './idb';
import { migrateDoc, SCHEMA } from './migrate';
import { imagesReady, pageRegion, renderRegion } from '../renderer';
import { PAGE } from '../page';
import { newPage, pageRect } from '../store';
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
import type { Doc, ImageEl, Page } from '../types';
import { doing } from '../hangs';

// On-device notebook library (IndexedDB). Unlimited notebooks, each saved
// on its own, plus a small index with titles and cover pictures so the
// library opens instantly even with hundreds of notebooks.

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
}

export interface Folder {
  id: string;
  name: string;
  created: number;
}

const INDEX = 'library';
// (the second side of a split screen remembers its own last notebook)
const LAST = paneKey('teachly.lastNotebook');
const FOLDERS = 'folders';
/** Original PDF files kept for exports: key → ids of the notebooks using it. */
const SRCREFS = 'srcrefs';

/** Notebooks, newest first. Ones in the trash only when asked for. */
export async function listNotebooks(withTrash = false): Promise<NotebookMeta[]> {
  try {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    return list.filter((m) => withTrash || !m.trashed).sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

// Covers are only redrawn when the first page actually changed.
const covers = new WeakMap<object, string>();
/** While the teacher is writing, a changed first page keeps the old cover; the new one is drawn when the app is left or hidden, or a save is asked for (drawing it costs lag). */
export const coverMode = { final: false };
/** The notebook's cover does not show its first page as it is now. */
export function coverStale(doc: Doc): boolean {
  return !covers.has(doc.pages[0]);
}
async function coverThumb(doc: Doc): Promise<string> {
  const first = doc.pages[0];
  const known = covers.get(first);
  if (known !== undefined) return known;
  // never while the teacher works (a whole page drawn and encoded at once was a jolt every half minute while
  // writing on a full page); the old cover stays until the app is left, hidden or the notebook list is opened
  if (!coverMode.final) return '';
  try {
    // Pictures come from the device when first drawn: wait for them, or the cover would be blank.
    const ready = await imagesReady(first, 2500);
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

/** Notebooks that still have to be written although nothing was changed in them: repaired / converted when opened, or just opened from a file. */
export const pendingMigration = new Set<string>();
const migrationNotes = new Map<string, string[]>();
/** What happened to an old notebook when it was opened (shown once). */
export function takeMigrationNotes(id: string): string[] {
  const n = migrationNotes.get(id) ?? [];
  migrationNotes.delete(id);
  return n;
}

// ---------------------------------------------------------------------------
// Each page is stored on its own (pg:<notebook>:<page>), the notebook itself only lists them. A save writes just the
// pages that changed since the last save: writing the whole notebook every time took the app away for up to a second
// on a board once a lesson had grown to hundreds of pages, and the board began to hang during long lessons.
// A page also has a second place (the same key with "@" at its end), used when a save has to go in small parts.

/** The stored notebook: everything but the pages, which are listed by key. */
type StoredHead = Doc & { pageKeys?: string[] };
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
/** Read several keys in one go. */
async function getMany<T>(keys: string[]): Promise<(T | undefined)[]> {
  const out: (T | undefined)[] = new Array(keys.length);
  await atomic<void>((os) => {
    keys.forEach((k, i) => {
      const r = os.get(k);
      r.onsuccess = () => (out[i] = r.result as T | undefined);
    });
  });
  return out;
}
/** A stored notebook with its pages put back (stored either way: pages listed by key, or inside as before). */
async function readDoc(key: string): Promise<{ doc: Doc; keys?: string[] } | undefined> {
  const head = await get<StoredHead>(key);
  if (!head) return undefined;
  if (!Array.isArray(head.pageKeys)) return { doc: head };
  const got = await getMany<Page>(head.pageKeys);
  const keys = head.pageKeys.filter((_, i) => !!got[i]);
  const { pageKeys: _k, ...doc } = head;
  return { doc: { ...doc, pages: got.filter((p): p is Page => !!p) }, keys };
}
/** All page records of these notebooks (to remove them with the notebook). */
async function pageRecords(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  return (await allKeys()).filter((k) => ids.some((id) => k.startsWith(`pg:${id}:`)));
}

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

/** Records found unreadable while saving (shown in the save error, so a photo of it says what is wrong). */
export const unreadable = new Set<string>();

/**
 * One notebook write, all or nothing:
 *  1. its pictures are stored (own transaction; if that fails nothing else is touched),
 *  2. then the notebook, the library list and the list of what it uses are written in ONE
 *     transaction, and only if no newer revision of the notebook is already stored.
 * Writes run one after another, so an older save can never finish after a newer one.
 */
async function writeNotebook(input: Doc, folder?: string): Promise<{ doc: Doc; saved: boolean }> {
  const doc = input.id ? input : { ...input, id: uid() };
  const id = doc.id!;
  const keys = await storePictures(dataPictures(doc));
  const stored: Doc = { ...withKeys(doc, keys), schema: SCHEMA, rev: doc.rev ?? 0 };
  const thumb = await coverThumb(doc);
  const uses = usedKeys(stored);
  // only the pages that changed since the last save are written; the notebook lists its pages by key
  const known = onDevice.get(id);
  const keysNow = pageKeys(id, stored.pages).map((k, i) => (known?.get(doc.pages[i]) === `${k}@` ? `${k}@` : k));
  const changed = stored.pages.map((p, i): [string, Page, Page] => [keysNow[i], p, doc.pages[i]]).filter(([k, , original]) => known?.get(original) !== k);
  const { pages: _pages, ...rest } = stored;
  const head: StoredHead = { ...rest, pages: [], pageKeys: keysNow };
  const write = (pagesNow: [string, Page, Page][]) => atomic<boolean>((os, done, guard) => {
    // A record the device can no longer read (seen on a classroom board: every save failed with "Storage error")
    // must not stop the notebook from being saved: it is treated as missing, and a list that could not be read is
    // left as it is rather than replaced by a shorter one.
    const read = (key: string, ok: (v: unknown, readable: boolean) => void) => {
      const r = os.get(key);
      r.onsuccess = guard(() => ok(r.result, true));
      r.onerror = (ev) => {
        ev.preventDefault(); // keep the write going
        ev.stopPropagation();
        unreadable.add(`${key} (${r.error?.name ?? 'error'})`);
        guard(() => ok(undefined, false))();
      };
    };
    const proceed = (curRev: number | undefined) => {
      // A newer revision is already stored (another window, a slow older save): keep it.
      if (curRev !== undefined && curRev > (stored.rev ?? 0)) return done(false);
      read(INDEX, (listV, listOk) => {
        read(SRCREFS, (refsV, refsOk) => {
          const list = (listV as NotebookMeta[] | undefined) ?? [];
          const prev = list.find((m) => m.id === id);
          const meta: NotebookMeta = { id, title: doc.title, updated: Date.now(), pages: doc.pages.length, thumb: thumb || prev?.thumb || '', folder: folder ?? prev?.folder ?? '', portrait: isPortrait(doc) };
          if (prev?.trashed) meta.trashed = prev.trashed;
          if (prev?.cover) meta.cover = prev.cover;
          if (prev?.fav) meta.fav = true;
          const refs = (refsV as Record<string, string[]> | undefined) ?? {};
          for (const k of Object.keys(refs)) refs[k] = refs[k].filter((x) => x !== id);
          for (const k of uses) (refs[k] ??= []).push(id);
          for (const k of Object.keys(refs)) if (!refs[k].length) {
            delete refs[k];
            mayReturn.add(k);
          }
          for (const [k, page] of pagesNow) {
            os.put(page, k);
            os.delete(`${k}@`); // (also one left there by a save in parts that did not get to its end)
          }
          // pages taken out of the notebook since the last save are removed
          read(`nb:${id}`, (headV) => {
            const before = (headV as StoredHead | undefined)?.pageKeys ?? [];
            const now = new Set(keysNow);
            for (const k of before) if (!now.has(k)) os.delete(k);
            os.put(head, `nb:${id}`);
          });
          os.put(stored.rev ?? 0, `rv:${id}`);
          if (listOk) os.put([meta, ...list.filter((m) => m.id !== id)], INDEX);
          if (refsOk) os.put(refs, SRCREFS);
          done(true);
        });
      });
    };
    read(`rv:${id}`, (rv) => {
      if (typeof rv === 'number') return proceed(rv);
      // A notebook saved before revision notes existed: read it once.
      read(`nb:${id}`, (old) => proceed((old as Doc | undefined)?.rev === undefined ? (old ? 0 : undefined) : (old as Doc).rev));
    });
  });
  let saved: boolean;
  try {
    saved = await write(changed);
  } catch (e) {
    // Too much at once for this device (many new pages, e.g. a whole PDF): the pages go in small parts, each its
    // own write, then the notebook itself. A page written early is harmless: it goes beside the one it replaces, and
    // the notebook lists it only once saved. So the device always holds one whole state, also after a power cut.
    if (changed.length < 2) throw e;
    const listed = new Set((await get<StoredHead>(`nb:${id}`).catch(() => undefined))?.pageKeys);
    for (const c of changed) if (listed.has(c[0])) c[0] = keysNow[keysNow.indexOf(c[0])] = `${c[0]}@`;
    for (let i = 0; i < changed.length; i += 4) {
      const part = changed.slice(i, i + 4);
      await atomic<void>((os) => {
        for (const [k, page] of part) os.put(page, k);
      });
    }
    saved = await write([]);
  }
  if (saved) {
    // these pages are on the device as they are now: the next save skips them while they stay unchanged
    onDevice.set(id, new WeakMap(doc.pages.map((p, i) => [p, keysNow[i]])));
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
    const read = await readDoc(`nb:${id}`);
    const raw = read?.doc;
    if (!raw || !Array.isArray(raw.pages) || !raw.pages.length) return null;
    const m = migrateDoc(raw);
    const notes = [...m.notes];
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
    if (notes.length) migrationNotes.set(id, notes);
    const doc = { ...m.doc, id };
    // pages read exactly as stored (each on its own) need no writing until they change
    if (!m.changed && read?.keys && read.keys.length === doc.pages.length) {
      const { keys } = read;
      onDevice.set(id, new WeakMap(doc.pages.map((p, i) => [p, keys[i]])));
    } else onDevice.delete(id);
    return doc;
  } catch {
    return null;
  }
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
    if (id && (await listNotebooks()).some((m) => m.id === id)) {
      const doc = await loadNotebook(id);
      if (doc) return doc;
    }
    const old = await get<Doc>('current');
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
    const m = (await listNotebooks()).find((x) => !(other && x.id === other && (IS_PANE || readSplitOpen())));
    return m ? loadNotebook(m.id) : null;
  } catch {
    return null;
  }
}

/** Delete = move to the trash (nothing is lost until the trash is emptied). */
export async function trashNotebook(id: string): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.map((m) => (m.id === id ? { ...m, trashed: Date.now() } : m))]]);
  });
}

/** Take a notebook out of the trash (back into its folder if that still exists). */
export async function restoreNotebook(id: string): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    const folders = new Set(((await get<Folder[]>(FOLDERS)) ?? []).map((f) => f.id));
    await put([
      [
        INDEX,
        list.map((m) => {
          if (m.id !== id) return m;
          const { trashed: _t, ...rest } = m;
          return { ...rest, folder: m.folder && folders.has(m.folder) ? m.folder : '' };
        }),
      ],
    ]);
  });
}

/** Remove a notebook for good. */
export async function deleteNotebook(id: string): Promise<void> {
  return serial(async () => {
    forget(id);
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.filter((m) => m.id !== id)]], [`nb:${id}`, `rv:${id}`, ...(await pageRecords([id]))]);
    onDevice.delete(id);
    await dropSources([id]);
  });
}

/** Empty the trash: every notebook in it is removed for good. */
export async function emptyTrash(): Promise<number> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    const gone = list.filter((m) => m.trashed);
    await put([[INDEX, list.filter((m) => !m.trashed)]], [...gone.flatMap((m) => [`nb:${m.id}`, `rv:${m.id}`]), ...(await pageRecords(gone.map((m) => m.id)))]);
    for (const m of gone) {
      onDevice.delete(m.id);
      forget(m.id);
    }
    await dropSources(gone.map((m) => m.id));
    return gone.length;
  });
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

/** Put a notebook into a folder ('' = out of every folder). Its pages are not touched. */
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
export async function setPortrait(id: string, portrait: boolean): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.map((m) => (m.id === id ? { ...m, portrait } : m))]]);
  });
}

/** Choose a notebook's cover ('' = none: the first page is shown). */
export async function setCover(id: string, cover: string): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.map((m) => (m.id === id ? { ...m, cover: cover || undefined } : m))]]);
  });
}

/** Star / un-star a notebook. */
export async function setFavorite(id: string, fav: boolean): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.map((m) => (m.id === id ? { ...m, fav: fav || undefined } : m))]]);
  });
}

export async function moveNotebook(id: string, folder: string): Promise<void> {
  return serial(async () => {
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([[INDEX, list.map((m) => (m.id === id ? { ...m, folder } : m))]]);
  });
}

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
    const all = (await get<Folder[]>(FOLDERS)) ?? [];
    const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
    await put([
      [FOLDERS, all.filter((f) => f.id !== id)],
      [INDEX, list.map((m) => (m.folder === id ? { ...m, folder: '' } : m))],
    ]);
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
 * list (for example if the list itself was damaged) is put back into it.
 * Nothing is ever deleted here.
 */
export async function recoverOrphans(): Promise<number> {
  return serial(async () => {
    try {
      const d = await db();
      const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
        const req = d.transaction(STORE).objectStore(STORE).getAllKeys();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const list = (await get<NotebookMeta[]>(INDEX)) ?? [];
      const known = new Set(list.map((m) => `nb:${m.id}`));
      const back: NotebookMeta[] = [];
      for (const k of keys.map(String)) {
        if (!k.startsWith('nb:') || known.has(k)) continue;
        const doc = await get<StoredHead>(k);
        const pages = doc ? (Array.isArray(doc.pageKeys) ? doc.pageKeys.length : Array.isArray(doc.pages) ? doc.pages.length : 0) : 0;
        if (!doc || !pages) continue;
        back.push({ id: k.slice(3), title: doc.title || 'Recovered notebook', updated: Date.now(), pages, thumb: '', folder: '' });
      }
      if (back.length) await put([[INDEX, [...back, ...list]]]);
      return back.length;
    } catch {
      return 0;
    }
  });
}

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
  const keys = new Set<string>();
  for (const p of doc.pages) for (const e of p.els) if (e.type === 'image' && e.pdf) keys.add(e.pdf.src);
  return [...keys].sort();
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
  const here = new Set(await allKeys());
  for (const { key, file } of pdfs) if (!here.has(key)) await put([[key, file]]);
}

/** Which of a notebook's PDFs are not on this device (brought back from a file that did not hold them). */
export async function lostPdfs(doc: Doc): Promise<string[]> {
  const keys = sourcesOf(doc);
  if (!keys.length) return [];
  const here = new Set(await allKeys());
  return keys.filter((k) => !here.has(k));
}

/** Everything stored apart from the notebook that it uses: opened PDFs and picture assets. */
function usedKeys(doc: Doc): string[] {
  const keys = new Set(sourcesOf(doc));
  for (const p of doc.pages) for (const e of p.els) if (e.type === 'image' && e.src.startsWith('asset:')) keys.add(e.src);
  return [...keys];
}

/** Notebooks deleted for good: their original PDFs go too, unless another notebook uses them. */
async function dropSources(ids: string[]): Promise<void> {
  try {
    const refs = (await get<Record<string, string[]>>(SRCREFS)) ?? {};
    const gone: string[] = [];
    for (const k of Object.keys(refs)) {
      refs[k] = refs[k].filter((id) => !ids.includes(id));
      if (!refs[k].length) {
        delete refs[k];
        gone.push(k);
      }
    }
    // The pages drawn from those files go too. Picture assets stay until the next
    // start-up tidy (a copied element may still point at one); the kept original
    // copies of converted notebooks go with their notebook.
    const keys = gone.length || ids.length ? await allKeys() : [];
    const pics = keys.filter((k) => k.startsWith('pimg:') && gone.includes(pictureSource(k)));
    const baks = keys.filter((k) => ids.some((id) => k.startsWith(`bak:${id}:`)));
    await put([[SRCREFS, refs]], [...gone.filter((k) => !k.startsWith('asset:')), ...pics, ...baks]);
  } catch {
    /* tidied up at the next start */
  }
}

/** At start: remove kept PDFs that no notebook uses (older than a day, so a fresh one is never touched). */
export async function dropUnusedSources(): Promise<void> {
  return serial(async () => {
    try {
      const keys = await allKeys();
      const refs = (await get<Record<string, string[]>>(SRCREFS)) ?? {};
      const dayAgo = Date.now() - 86_400_000;
      const old = (src: string) => !refs[src] && !mayReturn.has(src) && parseInt(src.split(':')[1], 36) < dayAgo;
      const unused = keys.filter((k) => ((k.startsWith('src:') || k.startsWith('asset:')) && old(k)) || (k.startsWith('pimg:') && old(pictureSource(k))));
      if (unused.length) await put([], unused);
    } catch {
      /* try again next start */
    }
  });
}
