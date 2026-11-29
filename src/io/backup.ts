import { inlinePictures } from './assets';
import { androidApp, download, saveInPieces } from './files';
import { listFolders, listNotebooks, loadNotebook, mergeFolders, saveNotebook, setCover, setFavorite } from './library';
import type { Folder } from './library';
import { migrateDoc } from './migrate';
import type { Doc } from '../types';

// One file with every notebook (pictures and PDF pages inside), so the teacher's work survives an uninstall or a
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
}

/** Every notebook (not the trash) in one file. Built a notebook at a time, so the board stays smooth meanwhile. */
export async function makeBackup(): Promise<{ blob: Blob; count: number }> {
  const head = JSON.stringify({ app: 'physica-notes', kind: 'backup', v: 1, made: Date.now(), folders: await listFolders() });
  const parts: BlobPart[] = [head.slice(0, -1) + ',"notebooks":['];
  let count = 0;
  for (const m of await listNotebooks(false)) {
    const doc = await loadNotebook(m.id);
    if (!doc) continue;
    const item: BackupNotebook = { meta: { id: m.id, title: m.title, folder: m.folder, cover: m.cover, fav: m.fav, updated: m.updated }, doc: { ...doc, pages: await inlinePictures(doc.pages) } };
    parts.push((count ? ',' : '') + JSON.stringify(item));
    count++;
    await new Promise((r) => setTimeout(r, 0));
  }
  parts.push(']}');
  return { blob: new Blob(parts, { type: 'application/octet-stream' }), count };
}

/** A parsed file that is a Physica Notes backup? */
export function isBackup(raw: unknown): raw is BackupFile {
  const r = raw as Partial<BackupFile> | null;
  return !!r && r.app === 'physica-notes' && r.kind === 'backup' && Array.isArray(r.notebooks);
}

/** Bring back every notebook of a backup that is not on this device yet (ones already here are left as they are). */
export async function restoreBackup(raw: BackupFile): Promise<{ added: number; kept: number }> {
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
  return { added, kept };
}

/** Menu ▸ Backup all notebooks: the file is saved / shared like any other (Android: Downloads/Physica Notes). */
export async function backupNow(): Promise<number> {
  const { blob, count } = await makeBackup();
  if (count) download(blob, BACKUP_NAME);
  return count;
}

const AUTO = 'pn.autoBackup';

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
  let last: { day?: string; sig?: string } = {};
  try {
    last = JSON.parse(localStorage.getItem(AUTO) ?? '{}');
  } catch {
    /* first time */
  }
  if (last.day === day) return false;
  const list = await listNotebooks(false);
  const sig = list.map((m) => `${m.id}:${m.updated}`).join('|');
  if (!list.length || sig === last.sig) return false;
  running = true;
  try {
    const { blob, count } = await makeBackup();
    if (!count || !(await saveInPieces(app, blob, BACKUP_NAME, 'application/octet-stream', true))) return false;
    try {
      localStorage.setItem(AUTO, JSON.stringify({ day, sig }));
    } catch {
      /* storage full: it simply runs again later */
    }
    return true;
  } finally {
    running = false;
  }
}
