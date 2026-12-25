import { inlinePictures } from './assets';
import { androidApp, download, saveInPieces } from './files';
import { listOf, pack, type KeptPdf, type PdfList } from './bundle';
import { bringPdfs, keptPdfs, listFolders, listNotebooks, loadNotebook, lostPdfs, mergeFolders, saveNotebook, setCover, setFavorite } from './library';
import type { Folder } from './library';
import { migrateDoc } from './migrate';
import { get, put } from './idb';
import { backupAllowed, type AutoInfo } from './backuprule';
import type { Doc } from '../types';
import { whenQuiet } from '../board';
import { doing } from '../hangs';

// One file with every notebook (its pictures and the PDFs opened in it inside), so the teacher's work survives an uninstall or a
// new device: Menu ▸ Backup all notebooks makes it; opening it (Open file, or the offer on an empty library) brings
// every notebook back. In the Android app it is also written by itself once a day into Downloads/Physica Notes,
// which Android keeps when the app is removed. Nothing is sent anywhere.

export const BACKUP_EXT = '.pnbackup';
export const BACKUP_NAME = `Physica Notes backup${BACKUP_EXT}`;

interface BackupNotebook {
  meta: { id: string; title: string; folder?: string; cover?: string; fav?: boolean; updated: number };
  doc: Doc;
}
interface BackupFile {
  app: 'physica-notes';
  kind: 'backup';
  v: 1;
  made: number;
  folders: Folder[];
  notebooks: BackupNotebook[];
  /** The PDFs that follow the JSON (see bundle.ts), and those there was no room for in the daily file. */
  pdfs?: PdfList;
  left?: PdfList;
}

/** The daily file is written by itself, so it takes PDFs only up to this many bytes (the latest notebooks' first); Backup all takes every one. */
const AUTO_PDFS = 100 * 1024 * 1024;

/** Every notebook (not the trash) in one file. Built a notebook at a time, so the board stays smooth meanwhile. */
export async function makeBackup(pause: () => Promise<void> = async () => {}, room = Infinity, step?: (done: number, all: number) => void): Promise<{ blob: Blob; count: number }> {
  const head = JSON.stringify({ app: 'physica-notes', kind: 'backup', v: 1, made: Date.now(), folders: await listFolders() });
  const parts: BlobPart[] = [head.slice(0, -1) + ',"notebooks":['];
  const pdfs: KeptPdf[] = [], left: KeptPdf[] = [], seen = new Set<string>();
  let count = 0;
  const list = await listNotebooks(false);
  for (const m of list) {
    await pause();
    const doc = await loadNotebook(m.id);
    if (!doc) continue;
    const item: BackupNotebook = { meta: { id: m.id, title: m.title, folder: m.folder, cover: m.cover, fav: m.fav, updated: m.updated }, doc: { ...doc, pages: await inlinePictures(doc.pages) } };
    parts.push(new Blob([(count ? ',' : '') + JSON.stringify(item)])); // (out of the app's memory at once)
    count++;
    for (const p of await keptPdfs(doc, seen)) {
      seen.add(p.key);
      if (p.file.size > room) left.push(p);
      else {
        room -= p.file.size;
        pdfs.push(p);
      }
    }
    step?.(count, list.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  parts.push(`],"pdfs":${JSON.stringify(listOf(pdfs))},"left":${JSON.stringify(listOf(left))}}`);
  return { blob: pack(new Blob(parts), pdfs), count };
}

/** A parsed file that is a Physica Notes backup? */
export function isBackup(raw: unknown): raw is BackupFile {
  const r = raw as Partial<BackupFile> | null;
  return !!r && r.app === 'physica-notes' && r.kind === 'backup' && Array.isArray(r.notebooks);
}

/**
 * Bring back every notebook of a backup that is not on this device yet (ones already here are left as they are), then
 * the PDFs their pages come from. `full`: no room for all the PDFs. `lost`: how many PDFs are neither in the file nor here.
 */
export async function restoreBackup(raw: BackupFile, pdfs: KeptPdf[] = []): Promise<{ added: number; kept: number; full: boolean; lost: number }> {
  const here = new Set((await listNotebooks(true)).map((m) => m.id));
  await mergeFolders(Array.isArray(raw.folders) ? raw.folders : []);
  let added = 0, kept = 0;
  for (const nb of raw.notebooks) {
    if (!nb?.meta?.id || !Array.isArray(nb.doc?.pages) || !nb.doc.pages.length) continue;
    if (here.has(nb.meta.id)) {
      kept++;
      continue;
    }
    const { doc } = migrateDoc(nb.doc);
    await saveNotebook({ ...doc, id: nb.meta.id, title: nb.meta.title || doc.title, rev: 0 }, nb.meta.folder ?? '');
    if (nb.meta.cover) await setCover(nb.meta.id, nb.meta.cover);
    if (nb.meta.fav) await setFavorite(nb.meta.id, true);
    added++;
    await new Promise((r) => setTimeout(r, 0));
  }
  const full = await bringPdfs(pdfs).then(() => false, () => true);
  const lost = new Set<string>();
  for (const nb of raw.notebooks) if (Array.isArray(nb?.doc?.pages)) for (const k of await lostPdfs(nb.doc)) lost.add(k);
  return { added, kept, full, lost: lost.size };
}

/** Menu ▸ Backup all notebooks: the file is saved / shared like any other (Android: Downloads/Physica Notes). How many notebooks it holds; -1 = not saved. */
export async function backupNow(step?: (done: number, all: number) => void): Promise<number> {
  const { blob, count } = await makeBackup(undefined, Infinity, step);
  return count && (await download(blob, BACKUP_NAME, step)) ? count : count ? -1 : 0;
}

const AUTO = 'pn.autoBackup';
/** The same record kept in the notebook storage too, so either one surviving is enough. */
const AUTO_DB = 'bkinfo';

/** The backup record: the fuller of the two copies (browser storage, notebook storage). */
async function readAuto(): Promise<AutoInfo> {
  let a: AutoInfo = {};
  try {
    a = JSON.parse(localStorage.getItem(AUTO) ?? '{}') as AutoInfo;
  } catch {
    /* none */
  }
  const b = ((await get<AutoInfo>(AUTO_DB).catch(() => undefined)) ?? {}) as AutoInfo;
  return { ...b, ...a, max: Math.max(a.max ?? 0, b.max ?? 0) || undefined, first: Math.min(a.first ?? Infinity, b.first ?? Infinity) < Infinity ? Math.min(a.first ?? Infinity, b.first ?? Infinity) : undefined };
}
async function writeAuto(a: AutoInfo): Promise<void> {
  try {
    localStorage.setItem(AUTO, JSON.stringify(a));
  } catch {
    /* storage full: it simply runs again later */
  }
  await put([[AUTO_DB, a]]).catch(() => undefined);
}


/**
 * Android app (version 3+): once a day, when something changed and the board has been quiet for a while, the backup
 * file in Downloads/Physica Notes is rewritten by itself (one file, no message). Never while the teacher writes.
 */
export function startAutoBackup(quiet: () => boolean): void {
  if (!androidApp()?.backupEnd) return;
  window.setInterval(() => void autoBackupOnce(quiet), 5 * 60 * 1000);
  window.setTimeout(() => void autoBackupOnce(quiet), 90 * 1000);
}

let running = false;
/** One check: writes the backup file if today's is not made yet, something changed and the board is quiet. */
export async function autoBackupOnce(quiet: () => boolean): Promise<boolean> {
  const app = androidApp();
  if (!app?.backupEnd || !app.saveBegin || running || !quiet()) return false;
  const day = new Date().toISOString().slice(0, 10);
  const last = await readAuto();
  if (!last.day && !last.max && !last.first) await writeAuto({ ...last, first: Date.now() });
  if (last.day === day) return false;
  // a backup that could not be finished is tried again after 3 hours, not every 5 minutes (each try reads everything)
  if (last.tried && Date.now() - last.tried < 3 * 3600_000) return false;
  const list = await listNotebooks(false);
  const sig = `pdf|${list.map((m) => `${m.id}:${m.updated}`).join('|')}`; // ("pdf": files made before the PDFs went in are made again)
  if (!list.length || sig === last.sig) return false;
  // notebooks in the trash still count (deleting on purpose is not losing them)
  const count0 = (await listNotebooks(true)).length;
  const info = await readAuto();
  if (!backupAllowed(info, count0)) {
    if (!info.shrunk && (info.max || info.sig)) await writeAuto({ ...info, shrunk: Date.now() });
    return false;
  }
  running = true;
  try {
    await writeAuto({ ...(await readAuto()), tried: Date.now() });
    // made in small steps that wait while the teacher writes, so writing never lags because of it
    const { blob, count } = await doing('backup', () => makeBackup(() => whenQuiet(4000), AUTO_PDFS));
    if (!count || !(await doing('backup', () => saveInPieces(app, blob, BACKUP_NAME, 'application/octet-stream', true, () => whenQuiet(4000))))) return false;
    await writeAuto({ ...(await readAuto()), day, sig, max: count0, shrunk: undefined });
    return true;
  } finally {
    running = false;
  }
}
