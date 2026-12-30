// The on-device database (IndexedDB) and the few things everything else
// needs from it. One store, plain keys:
//   folders                       the folders (a small list)
//   nm:<id>                       a notebook's entry in My notebooks (title, cover picture, folder)
//   nb:<id>                       the notebook itself; it lists its pages by key
//   pg:<id>:<page>                a page; the lines of a big one that no longer change are in parts of their own (library.ts)
//   rv:<id>                       the notebook's revision number (small: read on every save instead of the whole notebook)
//   el:<id>                       a kept drawing (My elements)
//   asset:<time>:<hash>           a picture of a page element (stored once, as a file)
//   src:… / pimg:…                an opened PDF and its page pictures
//   bak:<id>:v<n>                 the untouched original of a notebook that was migrated
//   clean                         there only when the app was put away in order (see freshJournal)

const DB = 'teachly';
const STORE = 'docs';

let dbp: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      // Another window upgrading or closing the database: reopen on next use.
      req.result.onclose = () => (dbp = null);
      req.result.onversionchange = () => {
        req.result.close();
        dbp = null;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      dbp = null;
      reject(req.error);
    };
  });
  return dbp;
}

type Work<T> = (os: IDBObjectStore, done: (v: T) => void, guard: (fn: () => void) => () => void) => void;
/** One transaction from its start to its end: settles on commit, and rejects on any error or abort, or when the device has not answered after `patience` ms (saving would stand still for good). */
async function run<T>(mode: IDBTransactionMode, work: Work<T>, patience: number): Promise<T> {
  let tx: IDBTransaction;
  try {
    tx = (await db()).transaction(STORE, mode, { durability: 'strict' });
  } catch {
    // a connection the browser closed meanwhile: open a fresh one
    dropConnection();
    tx = (await db()).transaction(STORE, mode, { durability: 'strict' });
  }
  return new Promise<T>((resolve, reject) => {
    let value: T;
    /** The first error thrown by the work itself (inside a request's handler it would only cancel the write). */
    let thrown: unknown = null;
    let over = false;
    const end = (failed: boolean, e?: unknown) => {
      if (over) return;
      over = true;
      clearTimeout(late);
      if (!failed) return resolve(value);
      // (a record that cannot be read is no fault of the connection)
      if (mode === 'readwrite' || (e as DOMException | null)?.name === 'TimeoutError') dropConnection();
      reject(thrown ?? e);
    };
    // (in two steps: an app that was put away for long first gets the answers that are waiting for it)
    let late = patience ? setTimeout(() => (late = setTimeout(() => end(true, new DOMException('The device did not answer', 'TimeoutError')), 1000)), patience) : undefined;
    const guard = (fn: () => void) => () => {
      try {
        fn();
      } catch (e) {
        thrown ??= e;
        try {
          tx.abort();
        } catch {
          /* already finished */
        }
      }
    };
    tx.oncomplete = () => end(false);
    // the request that failed holds the real reason (tx.error is still empty at this point)
    tx.onerror = (ev) => end(true, (ev.target as IDBRequest | null)?.error ?? tx.error ?? new Error('Storage error'));
    tx.onabort = () => end(true, tx.error ?? new DOMException('Storage write was cancelled', 'AbortError'));
    guard(() => {
      const os = tx.objectStore(STORE);
      if (mode === 'readwrite') os.delete(CLEAN);
      work(os, (v) => (value = v), guard);
    })();
  });
}

/**
 * Run several reads and writes as ONE transaction: all of them happen or
 * none do (a full disk aborts the transaction; the old data stays as it was).
 */
export const atomic = <T>(work: Work<T>, patience = 0): Promise<T> => run('readwrite', work, patience);
/** Several reads that belong together: everything as it is at one moment. */
export const look = <T>(work: Work<T>): Promise<T> => run('readonly', work, 30_000);

const ask = <T>(question: (os: IDBObjectStore) => IDBRequest): Promise<T> =>
  look((os, done) => {
    const r = question(os);
    r.onsuccess = () => done(r.result as T);
  });
/** Every key that begins with `prefix`. */
export const under = (prefix: string): IDBKeyRange => IDBKeyRange.bound(prefix, `${prefix}\uffff`);
export const get = <T>(key: string): Promise<T | undefined> => ask((os) => os.get(key));
export const has = (key: string): Promise<boolean> => ask((os) => os.getKey(key)).then((k) => k !== undefined);
/** The records / the keys that begin with `prefix` (never the keys of everything: the browser goes through all the pages on the device for those). */
export const getUnder = <T>(prefix: string): Promise<T[]> => ask((os) => os.getAll(under(prefix)));
export const keysUnder = (prefix: string): Promise<string[]> => ask<IDBValidKey[]>((os) => os.getAllKeys(under(prefix))).then((k) => k.map(String));

/**
 * Several records, each on its own. A record bigger than 64 KB is kept by the browser in a file of its own, and a power cut
 * can take that file: reading it then fails for good, and the browser ends the whole transaction with it, whatever we answer.
 * So when a read fails the rest is read without the bad ones: those come back as undefined and are named in `broken`
 * (only after two more tries, after these waits: a busy device may just have been slow. One that does not answer at all is
 * an error: that says nothing about the records).
 */
export async function getMany<T>(keys: string[], waits = [250, 750]): Promise<{ got: (T | undefined)[]; broken: string[] }> {
  const got = new Map<string, T | undefined>();
  await db(); // (no database at all: that is thrown, it is not about these records)
  const read = async (some: string[]): Promise<string[]> => {
    if (!some.length) return [];
    try {
      await look<void>((os) => {
        for (const k of some) {
          const r = os.get(k);
          r.onsuccess = () => got.set(k, r.result as T | undefined);
        }
      });
      return [];
    } catch (e) {
      if ((e as DOMException | null)?.name === 'TimeoutError') throw e;
      if (some.length === 1) return some;
      const half = some.length >> 1;
      return [...(await read(some.slice(0, half))), ...(await read(some.slice(half)))];
    }
  };
  let broken = await read(keys);
  for (const ms of waits) if (broken.length) {
    await new Promise((ok) => setTimeout(ok, ms));
    broken = await read(broken);
  }
  for (const k of broken) got.delete(k);
  return { got: keys.map((k) => got.get(k)), broken };
}

/** The last thing written when the app is put away; any other write takes it off. There at the next start = no write was cut off in the middle. */
const CLEAN = 'clean';
/** No half record is in the browser's journal (see freshJournal). */
let whole = false;
/** The app was put away with everything saved, or is in front again. */
export async function markClean(away: boolean): Promise<void> {
  if (!whole) return;
  await atomic<void>((os) => {
    if (away) os.put(1, CLEAN);
    os.transaction.commit?.(); // (goes through even if the page is gone in a moment)
  });
}
/**
 * A board switched off at the wall, or a power cut, can leave half a record at the end of the browser's journal of this
 * database. At the next start the browser reads up to there and goes on writing behind it; at the start after that it
 * finds the journal damaged and deletes the whole database: every notebook (owner, December: "light kat gaya, jitne
 * notebooks the sab delete ho gaye"; the same with Chromium 158 here). It begins a new journal once some 4 MB have been
 * written. So after a start that did not follow a proper end, that much is written and taken away again at once, a little
 * at a time while the teacher is not writing (`quiet`).
 */
export async function freshJournal(quiet: () => Promise<void>): Promise<void> {
  if (/Chrom/.test(navigator.userAgent) && !(await has(CLEAN)) && (await keysUnder('nb:')).length) {
    try {
      for (let i = 0; i < 10; i++) {
        await quiet();
        await put(Array.from({ length: 11 }, (_, k) => [`fill:${i}:${k}`, crypto.getRandomValues(new Uint8Array(48_000))]));
      }
    } finally {
      await put([], [under('fill:')]);
    }
  }
  whole = true;
  await markClean(document.visibilityState === 'hidden');
}

/** Forget the open connection after a failed write: the next use opens the database again. */
function dropConnection(): void {
  const old = dbp;
  dbp = null;
  old?.then((x) => x.close()).catch(() => undefined);
}

export async function put(entries: [string, unknown][], remove: (string | IDBKeyRange)[] = []): Promise<void> {
  await atomic<void>((os) => {
    for (const [k, v] of entries) os.put(v, k);
    for (const k of remove) os.delete(k);
  });
}

/** One queue for everything that changes the library list or a notebook: no two writes ever mix. */
let chain: Promise<unknown> = Promise.resolve();
export function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job);
  chain = run.catch(() => undefined);
  return run;
}
