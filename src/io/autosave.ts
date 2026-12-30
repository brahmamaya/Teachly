import { store } from '../store';
import { coverMode, coverStale, newest, pendingMigration, saveNotebookChecked, unreadable, unsaved } from './library';
import { markClean } from './idb';
import { doing } from '../hangs';
import type { Doc } from '../types';


// Autosave. Rules:
//  - a change is saved about half a second after it is made (and never while a
//    pen or finger is writing), not only when the app is closed
//  - only one save runs at a time and it always saves the NEWEST document, so
//    an older state can never be written after a newer one
//  - when another notebook is opened, what was just written in the one before it
//    is saved first; until then it is kept here and opens from here
//  - a save that fails keeps the edits in memory, says so, and is tried again
//    (2 s, 4 s, 8 s … 30 s) until it works, without holding up another notebook;
//    a save that cannot go through because a newer revision is stored offers to
//    reload instead of overwriting
//  - the app being hidden or closed starts a save at once

export type SaveStatus = 'saved' | 'saving' | 'error' | 'conflict';
export interface SaveState {
  status: SaveStatus;
  /** What went wrong, in words for the teacher. */
  message: string;
  /** Failures in a row (0 when the last save worked). */
  failures: number;
}

type Listener = (s: SaveState) => void;
const listeners = new Set<Listener>();
let state: SaveState = { status: 'saved', message: '', failures: 0 };
function set(status: SaveStatus, message = '', failures = state.failures): void {
  state = { status, message, failures };
  for (const l of listeners) l(state);
}

export function onSaveState(fn: Listener): () => void {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}
export const saveState = (): SaveState => state;

let busy: () => boolean = () => false;
/** Revision of each notebook that is known to be on the device. */
const confirmed = new Map<string, number>();
let timer = 0;
let waited = 0;
let running: Promise<void> | null = null;
let failures = 0;
/** Notebooks whose last save failed: when to try each again. */
const again = new Map<string, number>();
/** How long the last write took: a big notebook is written less often, so writing is never interrupted. */
let lastWriteMs = 0;

/** Is there something in this notebook that is not on the device? */
const needs = (doc: Doc): boolean => !!doc.id && (pendingMigration.has(doc.id) || (doc.rev ?? 0) > (confirmed.get(doc.id) ?? -1));
const dirty = (): boolean => needs(store.doc);
/** What to write next, in its newest state: a notebook the teacher has left first, then the open one. */
const next = (skip?: Set<string>): Doc | undefined => [...unsaved.values(), ...(dirty() ? [store.doc] : [])].find((d) => !skip?.has(d.id!));

/** The open notebook was just opened (or written by whoever made it): what is on the device is current. */
function adopt(): void {
  if (store.doc.id) confirmed.set(store.doc.id, store.doc.rev ?? 0);
}

function describe(e: unknown): string {
  const name = (e as DOMException)?.name ?? '';
  const why = String((e as Error)?.message ?? '').slice(0, 70);
  const bad = unreadable.size ? ` · unreadable: ${[...unreadable].slice(0, 3).join(', ')}` : '';
  const code = ` (code: ${name || 'Error'}${why ? ` · ${why}` : ''}${bad}${storageNote})`;
  if (name === 'QuotaExceededError') return 'The device storage is full. Free some space or move old notebooks out.' + code;
  if (name === 'InvalidStateError' || name === 'SecurityError') return 'The browser would not open its storage (private window?).' + code;
  if (name === 'UnknownError' || name === 'AbortError') return 'The device storage may be full or busy. Your writing is kept; saving is tried again.' + code;
  return 'The notebook could not be written to the device.' + code;
}
/** How full the browser's storage is (looked up after a failed save, so the code above tells the whole story). */
let storageNote = '';
let lastError: unknown = null;
function noteStorage(): void {
  navigator.storage
    ?.estimate?.()
    .then(({ usage = 0, quota = 0 }) => {
      const mb = (n: number) => Math.round(n / 1048576);
      storageNote = quota ? ` · ${mb(usage)} of ${mb(quota)} MB used` : '';
      if (state.status === 'error') set('error', describe(lastError), state.failures);
    })
    .catch(() => undefined);
}

/** Write everything that waits (`all`: also a notebook the teacher has left whose last save failed a moment ago). */
async function run(all = true): Promise<void> {
  if (running) return running;
  running = (async () => {
    // One that cannot be written must not hold up the others (or slow down the writing): each is tried once in a round.
    const skip = new Set<string>();
    if (!all) for (const [id, at] of again) if (at > Date.now() && id !== store.doc.id) skip.add(id);
    const wait = Math.min(30_000, 2000 * 2 ** Math.min(failures + 1, 4));
    let failed = false, clash = false;
    for (let doc = next(skip); doc; doc = next(skip)) {
      const now = doc, id = now.id!;
      set('saving');
      try {
        const t0 = performance.now();
        const written = await doing('saving', () => saveNotebookChecked(now));
        lastWriteMs = performance.now() - t0;
        again.delete(id);
        if (written) confirmed.set(id, Math.max(confirmed.get(id) ?? 0, now.rev ?? 0));
        else if (unsaved.get(id) === now) unsaved.delete(id); // (not open any more: another window has written it since, which stays)
        else if (now === store.doc) {
          clash = true;
          skip.add(id);
        } // (else the other side of a split screen has opened it meanwhile, and saves it)
      } catch (e) {
        failed = true;
        lastError = e;
        again.set(id, Date.now() + wait);
        skip.add(id);
      }
    }
    // (one deleted meanwhile needs no more tries)
    for (const id of [...again.keys()]) if (!unsaved.has(id) && !(id === store.doc.id && dirty())) again.delete(id);
    if (again.size) {
      if (failed) failures++;
      set('error', describe(lastError), failures);
      if (failed) noteStorage();
      schedule(Math.max(500, Math.min(...again.values()) - Date.now())); // through schedule(), so a retry also waits until the pen is lifted
    } else if (clash) set('conflict', 'A newer version of this notebook is already saved (another window?). Reload to see it.');
    else {
      failures = 0;
      set('saved');
    }
  })().finally(() => {
    running = null;
    if (state.status === 'saved' && next()) void run(); // (something came in just as it ended)
  });
  return running;
}

/** The notebooks that are not on the device as they are now: the open one, or one the teacher has left. */
export function notSaved(): Doc[] {
  return [...[...unsaved.values()].filter((d) => d.id !== store.doc.id), ...(dirty() ? [store.doc] : [])];
}

/** Save soon (and again a bit later if a pen is down). */
function schedule(ms = 900): void {
  clearTimeout(timer);
  ms = Math.min(30_000, Math.max(ms, Math.min(10_000, lastWriteMs * 12)));
  timer = window.setTimeout(function kick() {
    // Never write in the middle of a line: wait until the pen or finger is lifted (at most 20 s).
    if (busy() && waited < 20_000) {
      waited += 300;
      timer = window.setTimeout(kick, 300);
      return;
    }
    waited = 0;
    void run(false);
  }, ms);
}

/** Write now (the app is going away, or the teacher asked). Resolves when everything is on the device. */
export async function saveNow(): Promise<boolean> {
  clearTimeout(timer);
  coverMode.final = true;
  try {
    await run();
    // nothing new to write, but the cover is old (covers are not drawn while writing): one cheap save for it
    // (only the meta is written: pages already on the device are skipped)
    if (state.status === 'saved' && store.doc.id && coverStale(store.doc)) await saveNotebookChecked(store.doc).catch(() => false);
  } finally {
    coverMode.final = false;
  }
  return state.status === 'saved';
}

/** Try again after a failure (the pill's Retry). */
export function retrySave(): void {
  failures = Math.max(0, failures - 1);
  void saveNow();
}

/** Start watching the notebook. `isBusy`: a pen or finger is on the board. */
export function startAutosave(isBusy: () => boolean): void {
  busy = isBusy;
  adopt();
  let last = store.doc;
  store.on('doc', () => {
    const doc = store.doc;
    if (doc.id !== last.id) {
      // Another notebook was opened. The one just left may hold writing that is not on the device yet (typed text is put
      // on its page only now; a save may still be running, or may have failed): that is written first, whatever comes.
      if (needs(last)) {
        unsaved.set(last.id!, last);
        void saveNow();
      }
      // The new one is what is on the device, unless its own last writing still waits: here, or on the other side of a
      // split screen (it waits here from now on).
      if (doc.id) newest(doc);
      if (doc.id && !unsaved.has(doc.id)) adopt();
    }
    last = doc;
    if (dirty()) schedule();
  });
  // Another page is about to open: write what is unsaved now (without drawing the cover, which would make the turn stutter).
  store.on('leave', () => {
    if (!dirty()) return;
    clearTimeout(timer);
    void run(false);
  });
  // When the app is hidden or closed: write right now (a tablet may stop the page any moment after), and last of all
  // the note that it was put away in order (see freshJournal in idb.ts).
  const flush = () => {
    void (unsaved.size || dirty() || running ? saveNow() : Promise.resolve(true)).then((ok) => (ok && document.visibilityState === 'hidden' ? markClean(true) : undefined)).catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? flush() : void markClean(false).catch(() => undefined)));
  window.addEventListener('pagehide', flush);
  window.addEventListener('freeze', flush);
  // A converted old notebook is written once as soon as it is open.
  if (dirty()) schedule(1500);
}

/** For tests: the revision of the open notebook that is confirmed on the device. */
export const confirmedRev = (): number => confirmed.get(store.doc.id ?? '') ?? -1;
