import { IS_PANE, splitHost } from '../pane';
import {
  createFolder,
  deleteFolder,
  deleteNotebook,
  emptyTrash,
  duplicateNotebook,
  type Folder,
  listFolders,
  listNotebooks,
  coverMode,
  loadNotebook,
  tappedNotebook,
  moveNotebook,
  type NotebookMeta,
  newNotebook,
  renameFolder,
  renameNotebook,
  restoreNotebook,
  saveNotebook,
  isPortrait,
  drawCover,
  setCover,
  setFavorite,
  setPortrait,
  trashNotebook,
} from '../io/library';
import { liteDevice, whenQuiet } from '../board';
import { COVER_GROUPS, coverById, coverHTML, coverTabsHTML, groupOfCover } from './covers';
import { newNotebookFlow } from './newnotebook';
import { askPdfRange } from './pdfrange';
import { store } from '../store';
import { icon } from './icons';
import { calmMotion, fadeOut, toast } from './panel';

// "My notebooks": every lesson saved on this device, as cover cards, sorted
// into folders the teacher makes. Unlimited notebooks and folders, all free.

const SORT_KEY = 'teachly.libSort';
/** How the notebooks are ordered: last changed first (as before), or by name. */
function libSort(): 'recent' | 'name' {
  try {
    return localStorage.getItem(SORT_KEY) === 'name' ? 'name' : 'recent';
  } catch {
    return 'recent';
  }
}
/** The notebooks in the chosen order (the stored list is already newest first). */
function sortNotebooks<T extends { title: string }>(list: T[]): T[] {
  return libSort() === 'name' ? list.slice().sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })) : list;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

function when(t: number): string {
  const d = new Date(t);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `Today ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** A small box over everything; resolves with what the form returns (null = cancelled). */
function modal<T>(host: HTMLElement, html: string, read: (box: HTMLElement) => T | null, tab?: (group: string, box: HTMLElement) => void): Promise<T | null> {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'sv-back';
    back.innerHTML = `<form class="sv-box ${html.includes('cv-grid') ? 'cv-box' : ''}" novalidate>${html}</form>`;
    host.appendChild(back);
    const box = back.querySelector('.sv-box') as HTMLFormElement;
    const done = (v: T | null) => {
      fadeOut(back, 220);
      resolve(v);
    };
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) done(null);
    });
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-sv]') as HTMLElement | null;
      if (b?.dataset.sv === 'cancel') done(null);
      else if (b?.dataset.sv === 'pick') done(b.dataset.v as unknown as T);
      else if (b?.dataset.sv === 'tab' && tab) tab(b.dataset.g ?? '', box);
    });
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = read(box);
      if (v !== null) done(v);
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(null);
    });
    (box.querySelector('input') as HTMLInputElement | null)?.select();
    box.querySelector<HTMLElement>('[autofocus]')?.focus();
  });
}

/** A question with two answers in the app's own look (the browser's own box shows a web address). False also when it is closed. */
export async function askYes(title: string, note: string, yes: string, no: string): Promise<boolean> {
  const v = await modal<string>(
    document.getElementById('app')!,
    `<h3>${esc(title)}</h3>
     <p class="sv-note">${esc(note)}</p>
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">${esc(no)}</button><button type="button" class="btn primary" data-sv="pick" data-v="yes" autofocus>${esc(yes)}</button></div>`,
    () => null,
  );
  return v === 'yes';
}

/** Ask for a folder name. */
export function askName(host: HTMLElement, title: string, value = '', placeholder = 'Folder name'): Promise<string | null> {
  return modal(
    host,
    `<h3>${esc(title)}</h3>
     <input class="sv-input" name="n" value="${esc(value)}" maxlength="60" placeholder="${esc(placeholder)}" aria-label="${esc(title)}">
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button><button type="submit" class="btn primary">OK</button></div>`,
    (box) => (box.querySelector('input') as HTMLInputElement).value.trim() || null,
  );
}

/** Choose a folder ('' = My notebooks, no folder). New folders can be made here too. */
async function chooseFolder(host: HTMLElement, current: string): Promise<string | null> {
  const folders = await listFolders();
  const opt = (id: string, name: string, ic: string) =>
    `<button type="button" class="sv-opt ${id === current ? 'on' : ''}" data-sv="pick" data-v="${id}">${icon(ic, 20)}<span>${esc(name)}</span></button>`;
  const v = await modal<string>(
    host,
    `<h3>Move to</h3>
     <div class="sv-list">${opt('', 'My notebooks', 'notebook')}${folders.map((f) => opt(f.id, f.name, 'folder')).join('')}${opt('__new', 'New folder…', 'folderPlus')}</div>
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button></div>`,
    () => null,
  );
  if (v !== '__new') return v;
  const name = await askName(host, 'New folder');
  return name ? (await createFolder(name)).id : null;
}

/** Choose a notebook cover. '' = none (the first page is shown); null = cancelled. */
async function chooseCover(host: HTMLElement, m: NotebookMeta): Promise<string | null> {
  // Older notebooks do not know yet whether they are vertical: look once.
  let portrait = m.portrait;
  if (portrait === undefined) {
    const doc = await loadNotebook(m.id);
    portrait = doc ? isPortrait(doc) : false;
    await setPortrait(m.id, portrait);
  }
  const cur = coverById(m.cover)?.id ?? '';
  const cls = portrait ? 'tall' : 'wide';
  // The covers of one subject at a time (the tab that holds the current cover opens first).
  const panel = (g: string) => {
    const covers = (COVER_GROUPS.find((x) => x.id === g) ?? COVER_GROUPS[0]).covers;
    // "First page" (no cover) leads every tab.
    const first = `<button type="button" class="cv-opt ${cur === '' ? 'on' : ''}" data-sv="pick" data-v="">
         <span class="cv-none" data-o="${portrait ? 'p' : 'l'}">${m.thumb ? `<img src="${m.thumb}" alt="">` : ''}</span><span class="cv-name">First page</span></button>`;
    return first + covers.map((c) => `<button type="button" class="cv-opt ${cur === c.id ? 'on' : ''}" data-sv="pick" data-v="${c.id}">${coverHTML(c, m.title, portrait)}<span class="cv-name">${c.name}</span></button>`).join('');
  };
  const g0 = groupOfCover(cur);
  return modal<string>(
    host,
    `<h3>Notebook cover</h3>
     <div data-tabs>${coverTabsHTML(g0, 'data-g').replace(/<button /g, '<button data-sv="tab" ')}</div>
     <div class="cv-grid ${cls}" data-grid>${panel(g0)}</div>
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button></div>`,
    () => null,
    (g, box) => {
      (box.querySelector('[data-tabs]') as HTMLElement).innerHTML = coverTabsHTML(g, 'data-g').replace(/<button /g, '<button data-sv="tab" ');
      const grid = box.querySelector('[data-grid]') as HTMLElement;
      grid.innerHTML = panel(g);
      grid.scrollTop = 0;
    },
  );
}

/** Ask before deleting notebooks for good: shows their covers. */
async function confirmForever(host: HTMLElement, items: NotebookMeta[]): Promise<boolean> {
  const n = items.length;
  const covers = items
    .slice(0, 4)
    .map((m, i) => `<span class="cf-cover" style="--i:${i}">${m.thumb ? `<img src="${m.thumb}" alt="">` : ''}</span>`)
    .join('');
  const v = await modal<string>(
    host,
    `<div class="cf-covers" aria-hidden="true">${covers}</div>
     <h3>${n === 1 ? `Delete "${esc(items[0].title)}" for good?` : `Delete ${n} notebooks for good?`}</h3>
     <p class="sv-note">${n === 1 ? 'It' : 'They'} will be removed from this device and cannot be brought back.</p>
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button><button type="button" class="btn danger-solid" data-sv="pick" data-v="yes">${icon('trash', 18)} Delete forever</button></div>`,
    () => null,
  );
  return v === 'yes';
}

/** Something the teacher asked for could not be stored (the device is full, or its storage fails): without a word the tap would look dead. */
export function notStored(e: unknown): void {
  if (!(e instanceof DOMException)) throw e;
  toast(`This could not be done: the device storage is full or does not answer (${e.name}). Free some space, then try again.`, 6000);
}

/**
 * Menu → Save notebook: give it a name (and a folder) and it is kept in
 * My notebooks on this device.
 */
export async function saveNotebookDialog(host: HTMLElement): Promise<void> {
  const folders = await listFolders();
  const metas = await listNotebooks();
  const inFolder = metas.find((m) => m.id === store.doc.id)?.folder ?? '';
  const res = await modal<{ title: string; folder: string }>(
    host,
    `<h3>Save notebook</h3>
     <label class="sv-label">Name<input class="sv-input" name="t" value="${esc(store.doc.title)}" maxlength="80" placeholder="Notebook name"></label>
     <label class="sv-label">Folder<select class="sv-input" name="f">
       <option value="">My notebooks</option>
       ${folders.map((f) => `<option value="${f.id}" ${f.id === inFolder ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
       <option value="__new">+ New folder…</option>
     </select></label>
     <div class="sv-row"><button type="button" class="btn" data-sv="cancel">Cancel</button><button type="submit" class="btn primary">Save</button></div>`,
    (box) => {
      const title = (box.querySelector('[name=t]') as HTMLInputElement).value.trim();
      if (!title) {
        toast('Give the notebook a name');
        return null;
      }
      return { title, folder: (box.querySelector('[name=f]') as HTMLSelectElement).value };
    },
  );
  if (!res) return;
  let folder = res.folder;
  let where = 'My notebooks';
  if (folder === '__new') {
    const name = await askName(host, 'New folder');
    if (!name) return;
    folder = (await createFolder(name)).id;
    where = name;
  } else if (folder) where = folders.find((f) => f.id === folder)?.name ?? where;
  store.setTitle(res.title);
  await saveNotebook(store.doc, folder);
  toast(`Saved in ${where}`);
}

/** Which list is shown: every notebook, the ones in no folder, one folder, or the trash. */
type View = 'all' | 'fav' | 'unfiled' | 'trash' | `f:${string}`;

/** The side list's own icons: a soft tinted fill under a round 1.7 px line, one colour each (set in CSS), so the
 *  list reads at a glance and looks like Physica's own, not a generic icon set. */
function sideIcon(kind: string): string {
  const d: Record<string, string> = {
    notebook: '<path class="si-f" d="M8 4.5h9.5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8z"/><path d="M8 4.5h9.5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8M8 4.5H6.5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2H8M8 4.5v16M11.5 9h4.5"/>',
    fav: '<path class="si-f" d="M12 3.8l2.4 4.9 5.3.8-3.85 3.75.9 5.3L12 16.05 7.25 18.55l.9-5.3L4.3 9.5l5.3-.8z"/><path d="M12 3.8l2.4 4.9 5.3.8-3.85 3.75.9 5.3L12 16.05 7.25 18.55l.9-5.3L4.3 9.5l5.3-.8z"/><path class="si-a" transform="translate(12 11.4) scale(0.42) translate(-12 -11.4)" d="M12 3.8l2.4 4.9 5.3.8-3.85 3.75.9 5.3L12 16.05 7.25 18.55l.9-5.3L4.3 9.5l5.3-.8z"/>',
    tray: '<path class="si-f" d="M4 13.5h4.2l1.3 2.5h5l1.3-2.5H20v4a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 13.5l2.2-7.2A2 2 0 0 1 8.1 5h7.8a2 2 0 0 1 1.9 1.3L20 13.5v4a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5zM4 13.5h4.2l1.3 2.5h5l1.3-2.5H20"/>',
    folder: '<path class="si-f" d="M3.8 9h16.4v8.5a2.5 2.5 0 0 1-2.5 2.5H6.3a2.5 2.5 0 0 1-2.5-2.5z"/><path d="M3.8 7.5A2.5 2.5 0 0 1 6.3 5h3.4l2 2.2h6a2.5 2.5 0 0 1 2.5 2.5v7.8a2.5 2.5 0 0 1-2.5 2.5H6.3a2.5 2.5 0 0 1-2.5-2.5zM3.8 9.6h16.4"/>',
    trash: '<path class="si-f" d="M6.2 8h11.6l-.85 10.3A2 2 0 0 1 14.96 20H9.04a2 2 0 0 1-1.99-1.7z"/><path d="M4.5 7.5h15M9.5 7.5V5.6a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.9M6.2 8l.85 10.3A2 2 0 0 0 9.04 20h5.92a2 2 0 0 0 1.99-1.7L17.8 8M10.3 11.2v5.3M13.7 11.2v5.3"/>',
  };
  return `<svg class="si si-${kind}" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d[kind] ?? d.folder}</svg>`;
}

export class Library {
  private el: HTMLElement | null = null;
  /** Every notebook, the trashed ones too. */
  private list: NotebookMeta[] = [];
  private folders: Folder[] = [];
  private view: View = 'all';
  /** The list the side last showed: only a change of list plays the soft select animation. */
  private sideView = '';
  /** The Folders part of the side list is open (tap its name to fold it away). */
  private foldersOpen = true;
  private query = '';
  private armed = '';
  /** The notebook whose ⋯ menu is open. */
  private menuFor = '';

  constructor(
    private host: HTMLElement,
    private importFiles: (files: File[]) => Promise<string[]> = async () => [],
  ) {}

  get open(): boolean {
    return !!this.el;
  }

  /** Light or dark look (the sun / moon switch at the top). */
  private applyTheme(el: HTMLElement): void {
    const light = store.settings.libTheme === 'light';
    el.dataset.theme = light ? 'light' : 'dark';
    el.querySelector('.lib-theme')?.setAttribute('aria-checked', String(!light));
  }

  /**
   * The sun / moon switch: the whole page fades softly into the other look (no sudden flash) while the knob slides.
   * Uses the browser's own cross-fade where there is one (a cheap picture fade), else a short colour fade.
   */
  private switchTheme(el: HTMLElement): void {
    const flip = () => {
      store.setSettings({ libTheme: store.settings.libTheme === 'light' ? 'dark' : 'light' });
      this.applyTheme(el);
    };
    if (calmMotion()) return flip();
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition) {
      document.documentElement.classList.add('vt-theme');
      const vt = doc.startViewTransition(flip) as { finished?: Promise<void> };
      void vt.finished?.finally(() => document.documentElement.classList.remove('vt-theme'));
      return;
    }
    el.classList.add('theme-fade');
    flip();
    window.setTimeout(() => el.classList.remove('theme-fade'), 450);
  }

  async show(): Promise<void> {
    if (this.el) return;
    // Save what is on the board so its cover is up to date, drawing the cover picture now (never while writing).
    // It runs beside the opening (owner, 22 Dec: "board pe kholne pe atak rahe hain, kabhi blank"): the window no
    // longer waits for it, and the open notebook's card is refreshed when it is done.
    coverMode.final = true;
    const saved = saveNotebook(store.doc)
      .catch(() => undefined) // (the autosave says it, and tries again)
      .finally(() => (coverMode.final = false));
    // the list is read before the window appears, so it never opens empty
    [this.list, this.folders] = await Promise.all([listNotebooks(true), listFolders()]);
    // a notebook never saved yet has no card: then (only then) the window waits for its first save
    if (!this.list.some((m) => m.id === store.doc.id)) {
      await saved;
      this.list = await listNotebooks(true);
    }
    if (this.el) return;
    const el = document.createElement('section');
    el.className = 'library v2';
    this.applyTheme(el);
    el.setAttribute('aria-label', 'My notebooks');
    el.innerHTML = `
      <nav class="lib-side" aria-label="Notebook lists"></nav>
      <div class="lib-main">
        <header class="lib-head">
          <button class="icon-btn lib-showside" data-lib="side" title="Show the list" aria-label="Show the list of notebooks">${icon('sidebar', 24)}</button>
          <span class="lib-gap"></span>
          <div class="lib-caps">
          <label class="lib-find">${icon('magnifier', 18)}<input class="lib-search" type="search" placeholder="Search" aria-label="Search notebooks"></label>
          <button class="lib-theme" data-lib="theme" role="switch" aria-label="Light or dark look" title="Light / Dark">
            <svg class="lt-sun" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="4.4" fill="#fbbf24"/><g stroke="#f59e0b" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7"/></g></svg>
            <svg class="lt-moon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2z" fill="#c7d2fe"/><circle cx="16.5" cy="6" r="1" fill="#e0e7ff"/><circle cx="19.2" cy="9.2" r="0.7" fill="#e0e7ff"/></svg>
            <i class="lt-thumb"></i>
          </button>
          <button class="icon-btn lib-x" data-lib="close" title="Back to board" aria-label="Back to board">${icon('close', 22)}</button>
          </div>
        </header>
        <h2 class="lib-title"></h2>
        <div class="lib-tools">
          <button class="lib-sort" data-lib="sort" title="Order of the notebooks"></button>
          <span class="lib-gap"></span>
          <button class="lib-new" data-lib="add" aria-haspopup="menu" aria-expanded="false" title="New notebook or import files">${icon('plus', 20)}<span>New</span></button>
          <button class="icon-btn lib-layout" data-lib="layout" title="Grid or list" aria-label="Show as a list" aria-pressed="false">${icon('list', 24)}</button>
          <button class="icon-btn" data-lib="new-folder" title="New folder" aria-label="New folder">${icon('folderPlus', 24)}</button>
        </div>
        <div class="lib-bar"></div>
        <div class="lib-grid"></div>
      </div>
`;
    this.host.appendChild(el);
    this.el = el;
    el.addEventListener('click', (e) => void this.onClick(e).catch((err) => (void this.refresh().catch(() => undefined), notStored(err))));
    (el.querySelector('.lib-search') as HTMLInputElement).addEventListener('input', (e) => {
      this.query = (e.target as HTMLInputElement).value.trim().toLowerCase();
      this.render();
    });
    this.render();
    this.backInto();
    await saved;
    if (this.el !== el) return;
    // only the open notebook changed (its cover and date): draw again only if it did, so nothing flickers
    const fresh = await listNotebooks(true);
    const key = (l: NotebookMeta[]) => JSON.stringify(l.find((m) => m.id === store.doc.id) ?? null);
    if (this.el === el && key(fresh) !== key(this.list)) {
      this.list = fresh;
      this.render();
    }
    // older notebooks that do not know yet if their cover is tall: refresh() looks once
    if (this.el === el && this.list.some((m) => m.cover && m.portrait === undefined)) await this.refresh();
    else void this.drawCovers();
  }

  /**
   * Back from a notebook to the library: the page shrinks into its own cover while the library settles in around
   * it (the reverse of opening). A copy of the cover flies, the real one shows when it lands; only transform and
   * opacity animate. Skipped on classroom boards and with calm motion.
   */
  private backInto(): void {
    const el = this.el;
    const cover = el?.querySelector<HTMLElement>('.nb-card.current .nb-cover');
    const r = cover?.getBoundingClientRect();
    if (!el || !cover || !r?.width || r.bottom < 0 || r.top > innerHeight || calmMotion() || liteDevice() || !el.animate) return;
    const ghost = cover.cloneNode(true) as HTMLElement;
    ghost.querySelectorAll('.nb-age').forEach((x) => x.remove());
    ghost.classList.add('nb-zoom');
    Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '9999', pointerEvents: 'none' });
    document.body.appendChild(ghost);
    const s = Math.max(innerWidth / r.width, innerHeight / r.height);
    const tx = innerWidth / 2 - (r.left + r.width / 2), ty = innerHeight / 2 - (r.top + r.height / 2);
    const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
    cover.style.visibility = 'hidden';
    ghost.animate(
      [
        { transform: `translate(${tx}px, ${ty}px) scale(${s})`, opacity: 0 },
        { opacity: 1, offset: 0.3 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 420, easing: ease },
    ).onfinish = () => {
      cover.style.visibility = '';
      ghost.remove();
    };
    el.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
    el.animate([{ transform: 'scale(1.08)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: ease });
  }

  close(): void {
    if (this.el) fadeOut(this.el, 180);
    this.el = null;
  }

  /**
   * Opening a notebook: its cover grows to fill the screen while the library fades behind it, as if the copy were
   * opened. Only transform and opacity animate (cheap); a plain fade on classroom boards and with calm motion.
   */
  private closeInto(cover: HTMLElement | null): void {
    const el = this.el;
    const r = cover?.getBoundingClientRect();
    if (!el || !cover || !r?.width || calmMotion() || liteDevice() || !el.animate) return this.close();
    this.el = null;
    const ghost = cover.cloneNode(true) as HTMLElement;
    ghost.querySelectorAll('.nb-age').forEach((x) => x.remove());
    ghost.classList.add('nb-zoom');
    Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', zIndex: '9999', pointerEvents: 'none' });
    document.body.appendChild(ghost);
    const vw = innerWidth, vh = innerHeight;
    const s = Math.max(vw / r.width, vh / r.height);
    const tx = vw / 2 - (r.left + r.width / 2), ty = vh / 2 - (r.top + r.height / 2);
    const ease = 'cubic-bezier(0.3, 0.7, 0.2, 1)';
    ghost.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${tx * 0.75}px, ${ty * 0.75}px) scale(${1 + (s - 1) * 0.6})`, opacity: 0.9, offset: 0.6 },
        { transform: `translate(${tx}px, ${ty}px) scale(${s})`, opacity: 0 },
      ],
      { duration: 380, easing: ease },
    ).onfinish = () => ghost.remove();
    el.style.transformOrigin = `${r.left + r.width / 2}px ${r.top + r.height / 2}px`;
    el.style.pointerEvents = 'none';
    el.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.12)', opacity: 0 }], { duration: 260, easing: ease, fill: 'forwards' }).onfinish = () => el.remove();
  }

  private async refresh(): Promise<void> {
    [this.list, this.folders] = await Promise.all([listNotebooks(true), listFolders()]);
    if (this.view.startsWith('f:') && !this.folders.some((f) => `f:${f.id}` === this.view)) this.view = 'all';
    this.render();
    // Notebooks with a cover that do not know yet if they are vertical (saved
    // before): look once, then show the cover in the right shape.
    const unknown = this.list.filter((m) => m.cover && m.portrait === undefined);
    if (unknown.length) {
      for (const m of unknown) {
        const doc = await loadNotebook(m.id);
        await setPortrait(m.id, doc ? isPortrait(doc) : false);
      }
      this.list = await listNotebooks(true);
      this.render();
    }
    void this.drawCovers();
  }

  private drawing = false;
  /** Notebooks without a picture (back from a backup file, or from a list a power cut had damaged) get theirs one after the other while the list is open. */
  private async drawCovers(): Promise<void> {
    if (this.drawing) return;
    this.drawing = true;
    for (const m of this.list.filter((x) => !x.thumb && !x.trashed && !coverById(x.cover) && x.id !== store.doc.id)) {
      await whenQuiet(500);
      if (!this.el) break;
      const got = await drawCover(m.id).catch(() => null);
      if (!got) continue;
      Object.assign(m, got);
      const card = this.el?.querySelector<HTMLElement>(`.nb-card[data-id="${m.id}"]`), cover = card?.querySelector('.nb-cover.bare');
      if (!card || !cover) continue;
      card.dataset.o = got.portrait ? 'p' : 'l';
      cover.classList.remove('bare');
      cover.insertAdjacentHTML('afterbegin', `<img src="${got.thumb}" alt="">`);
    }
    this.drawing = false;
  }

  private folderOf(m: NotebookMeta): string {
    return m.folder && this.folders.some((f) => f.id === m.folder) ? m.folder : '';
  }

  private render(): void {
    const el = this.el;
    if (!el) return;
    const live = this.list.filter((m) => !m.trashed);
    const trash = this.list.filter((m) => m.trashed);
    const count = (n: number) => `<span class="ls-n">${n}</span>`;
    const just = this.sideView !== '' && this.sideView !== this.view;
    this.sideView = this.view;
    const item = (v: View, ic: string, label: string, n: number) =>
      `<button class="ls-item ${this.view === v ? 'on' + (just ? ' just' : '') : ''}" data-lib="view" data-v="${esc(v)}">${sideIcon(ic)}<span class="ls-l">${esc(label)}</span>${count(n)}</button>`;
    (el.querySelector('.lib-side') as HTMLElement).innerHTML = `
      <button class="ls-toggle" data-lib="side" title="Hide the list" aria-label="Hide the list of notebooks">${icon('sidebar', 24)}</button>
      ${item('all', 'notebook', 'All notebooks', live.length)}
      ${item('fav', 'fav', 'Favorites', live.filter((m) => m.fav).length)}
      ${item('unfiled', 'tray', 'Not in a folder', live.filter((m) => !this.folderOf(m)).length)}
      <div class="ls-head"><button class="ls-fold" data-lib="fold" aria-expanded="${this.foldersOpen}"><span>Folders</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><button class="icon-btn" data-lib="new-folder" title="New folder" aria-label="New folder">${icon('plus', 18)}</button></div>
      <div class="ls-folders"${this.foldersOpen ? '' : ' hidden'}>${this.folders.map((f) => item(`f:${f.id}`, 'folder', f.name, live.filter((m) => m.folder === f.id).length)).join('') || '<p class="ls-empty">No folders yet</p>'}</div>
      <div class="ls-sep"></div>
      ${item('trash', 'trash', 'Trash', trash.length)}
      <p class="ls-foot">${icon('lock', 14)}<span>Your notebooks stay on this device</span></p>`;

    const folder = this.view.startsWith('f:') ? this.folders.find((f) => `f:${f.id}` === this.view) : undefined;
    const title = this.view === 'all' ? 'All notebooks' : this.view === 'fav' ? 'Favorites' : this.view === 'unfiled' ? 'Not in a folder' : this.view === 'trash' ? 'Trash' : (folder?.name ?? '');
    (el.querySelector('.lib-title') as HTMLElement).textContent = title;
    // Cards glide in only when the list is opened or another list is chosen
    // (not after every rename or move).
    const grid = el.querySelector('.lib-grid') as HTMLElement;
    const asList = !!store.settings.libList;
    grid.classList.toggle('as-list', asList);
    const lb = el.querySelector('.lib-layout') as HTMLElement;
    lb.classList.toggle('on', asList);
    lb.setAttribute('aria-pressed', String(asList));
    lb.innerHTML = icon(asList ? 'grid' : 'list', 24);
    lb.setAttribute('aria-label', asList ? 'Show as covers' : 'Show as a list');
    const sb = el.querySelector('.lib-sort') as HTMLElement;
    sb.innerHTML = `${icon('sort', 18)}<span>${libSort() === 'name' ? 'A–Z' : 'Recent'}</span>`;
    sb.setAttribute('aria-label', `Order: ${libSort() === 'name' ? 'by name' : 'last changed first'} (tap to change)`);
    grid.classList.toggle('fresh', grid.dataset.shown !== this.view);
    grid.dataset.shown = this.view;

    // The bar under the title: folder tools, or the trash tools.
    const bar = el.querySelector('.lib-bar') as HTMLElement;
    if (this.view === 'trash')
      bar.innerHTML = trash.length
        ? `<p>Deleted notebooks wait here. Restore them, or empty the trash to remove them for good.</p><button class="trash-btn" data-lib="empty">${icon('bin', 20)}<span>Empty trash</span><b class="trash-n">${trash.length}</b></button>`
        : '<p>The trash is empty.</p>';
    else if (folder)
      bar.innerHTML = `<button class="lib-chip" data-lib="rename-folder">${icon('text', 18)}Rename folder</button><button class="lib-chip ${this.armed === folder.id ? 'armed' : ''}" data-lib="delete-folder">${icon('trash', 18)}Delete folder</button>`;
    else bar.innerHTML = '';

    const q = this.query;
    const pool = this.view === 'trash' ? trash : live;
    const items = sortNotebooks(pool).filter((m) => {
      if (q) return m.title.toLowerCase().includes(q);
      if (this.view === 'fav') return !!m.fav;
      if (this.view === 'unfiled') return !this.folderOf(m);
      if (folder) return m.folder === folder.id;
      return true;
    });
    const inTrash = this.view === 'trash';
    (el.querySelector('.lib-grid') as HTMLElement).innerHTML =
      items
        .map((m, n) => {
          const where = this.folders.find((f) => f.id === this.folderOf(m))?.name;
          // The card's buttons stay tucked behind ⋯ until it is tapped.
          const act = (a: string, ic: string, label: string) => `<button class="nb-act" data-lib="${a}">${icon(ic, 17)}<span>${label}</span></button>`;
          const actions = inTrash
            ? act('restore', 'undo', 'Restore') + act('purge', 'trash', 'Delete for good')
            : act('rename', 'text', 'Rename') + act('cover', 'palette', 'Cover') + act('move', 'folder', 'Move to folder') + act('copy', 'copy', 'Make a copy') + act('download', 'download', 'Download') + act('delete', 'trash', 'Move to trash');
          return `
        <div class="nb-card ${m.id === store.doc.id && !inTrash ? 'current' : ''} ${this.menuFor === m.id ? 'menu' : ''} ${coverById(m.cover) ? 'has-cv' : ''}" data-o="${m.portrait ? 'p' : 'l'}" data-id="${m.id}" style="--n:${n + 1}">
          <button class="nb-cover ${coverById(m.cover) || m.thumb ? '' : 'bare'}" data-lib="${inTrash ? 'restore' : 'open'}" aria-label="${inTrash ? 'Restore' : 'Open'} ${esc(m.title)}">${coverById(m.cover) ? coverHTML(coverById(m.cover)!, m.title, !!m.portrait) : m.thumb ? `<img src="${m.thumb}" alt="">` : ''}<span class="nb-age">${m.pages}p</span></button>
          ${inTrash ? '' : `<button class="nb-star ${m.fav ? 'on' : ''}" data-lib="star" aria-label="${m.fav ? 'Remove from' : 'Add to'} Favorites" aria-pressed="${!!m.fav}">${icon('star', 18)}</button>`}
          <span class="nb-row">
            <span class="nb-text">
              <span class="nb-title">${esc(m.title)}</span>
              <span class="nb-meta">${inTrash ? `Deleted ${when(m.trashed!)}` : when(m.updated)} · ${m.pages}p${where && this.view === 'all' ? ` · ${esc(where)}` : ''}</span>
            </span>
            <button class="nb-more" data-lib="more" title="More" aria-label="More for ${esc(m.title)}" aria-expanded="${this.menuFor === m.id}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
          </span>
          ${this.menuFor === m.id ? `<span class="nb-menu" role="menu">${actions}</span>` : ''}
        </div>`;
        })
        .join('') +
      (items.length ? '' : `<p class="lib-empty">${q ? 'No notebook with that name.' : this.view === 'fav' ? 'Tap the star on a notebook to keep it here.' : this.view === 'trash' ? '' : folder ? 'Move a notebook here with its ▾ button.' : 'No notebooks yet. Tap New to start one.'}</p>`) +
      // Almost nothing here (a new device, or notebooks lost with the device's storage): bring them back from a backup
      // file in one tap (the Android app keeps one by itself in Downloads / Physica Notes).
      (this.view === 'all' && !q && items.length <= 1
        ? `<div class="nb-restore"><p>Notebooks missing? A backup file brings them all back.<small>Android: Downloads ▸ Physica Notes ▸ Physica Notes backup</small></p><button data-lib="restore-backup">${icon('download', 20)}<span>Restore a backup</span></button></div>`
        : '');    this.placeCardMenu();
  }

  /** A notebook's ▾ menu opens under its button and stays inside the list: it grows out to whichever side has room. */
  private placeCardMenu(): void {
    const m = this.el?.querySelector<HTMLElement>('.nb-menu');
    const grid = this.el?.querySelector<HTMLElement>('.lib-grid');
    if (!m || !grid) return;
    // measured from the card (the menu itself is still growing, so its own box is not its size yet)
    const g = grid.getBoundingClientRect(), card = (m.parentElement as HTMLElement).getBoundingClientRect();
    if (card.right - m.offsetWidth < g.left + 4) {
      m.style.left = '0';
      m.style.right = 'auto';
      m.style.transformOrigin = '0 0';
    }
  }

  /** The + menu: a new notebook, or files (PDF, pictures, Word) that each become a notebook. */
  private addMenu(anchor: HTMLElement): void {
    if (!this.el) return;
    if (this.closeAddMenu()) return;
    const m = document.createElement('div');
    m.className = 'lib-addmenu';
    m.setAttribute('role', 'menu');
    m.innerHTML = `<button role="menuitem" data-lib="new">${icon('notebook', 22)}<span>New notebook</span></button>
      <button role="menuitem" data-lib="import">${icon('open', 22)}<span>Import files<small>PDF, pictures, Word</small></span></button>
      <button role="menuitem" data-lib="restore-backup">${icon('download', 22)}<span>Restore a backup</span></button>`;
    this.el.appendChild(m);
    const r = anchor.getBoundingClientRect(), host = this.el.getBoundingClientRect();
    const w = 260;
    m.style.left = `${Math.max(8, Math.min(r.right - host.left - w, r.left - host.left))}px`;
    // The round + sits at the bottom: the menu opens above it; from a card it opens below.
    const up = r.top - host.top > host.height / 2;
    if (up) {
      m.style.bottom = `${host.bottom - r.top + 10}px`;
      m.style.transformOrigin = '100% 100%';
    } else m.style.top = `${r.bottom - host.top + 8}px`;
    this.el.querySelectorAll('[data-lib=add]').forEach((x) => x.setAttribute('aria-expanded', String(x === anchor)));
    const off = (e: PointerEvent) => {
      if (!m.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-lib=add]')) this.closeAddMenu();
    };
    window.setTimeout(() => this.el?.addEventListener('pointerdown', off), 0);
    this.offAdd = () => this.el?.removeEventListener('pointerdown', off);
  }

  private offAdd: (() => void) | null = null;

  /** Close the + menu (with a short fade). True if it was open. */
  private closeAddMenu(): boolean {
    const m = this.el?.querySelector('.lib-addmenu') as HTMLElement | null;
    this.offAdd?.();
    this.offAdd = null;
    this.el?.querySelectorAll('[data-lib=add]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
    if (!m || m.classList.contains('closing')) return false;
    m.classList.add('closing');
    fadeOut(m, 140);
    return true;
  }

  /** Cards shrink and fade away one after another before the list changes. */
  private animateOut(ids: string[]): Promise<void> {
    if (!this.el || calmMotion()) return Promise.resolve();
    let i = 0;
    for (const id of ids) {
      const card = this.el.querySelector(`.nb-card[data-id="${id}"]`) as HTMLElement | null;
      if (!card) continue;
      card.style.animationDelay = `${Math.min(i++, 8) * 45}ms`;
      card.classList.add('nb-out');
    }
    return new Promise((r) => window.setTimeout(r, 260 + Math.min(i, 8) * 45));
  }

  private async onClick(e: MouseEvent): Promise<void> {
    const b = (e.target as HTMLElement).closest('[data-lib]') as HTMLElement | null;
    // Any tap closes an open ⋯ menu (a tap on ⋯ itself toggles it below).
    const hadMenu = this.menuFor;
    this.menuFor = '';
    if (!b || !this.el) {
      if (hadMenu && this.el) this.render();
      return;
    }
    const id = (b.closest('[data-id]') as HTMLElement | null)?.dataset.id ?? '';
    const folderId = this.view.startsWith('f:') ? this.view.slice(2) : '';
    const act = b.dataset.lib;
    const wasArmed = this.armed;
    this.armed = '';
    if (hadMenu && act !== 'more') this.render();
    switch (act) {
      case 'star': {
        const m = this.list.find((x) => x.id === id);
        if (m) await setFavorite(id, !m.fav);
        return this.refresh();
      }
      case 'more':
        this.menuFor = hadMenu === id ? '' : id;
        return this.render();
      case 'close':
        return this.close();
      case 'side':
        this.el.classList.toggle('side-off');
        return;
      case 'fold':
        this.foldersOpen = !this.foldersOpen;
        return this.render();
      case 'sort':
        try {
          localStorage.setItem(SORT_KEY, libSort() === 'name' ? 'recent' : 'name');
        } catch {}
        (this.el.querySelector('.lib-grid') as HTMLElement).dataset.shown = '';
        return this.render();
      case 'layout': {
        store.setSettings({ libList: !store.settings.libList });
        const grid = this.el.querySelector('.lib-grid') as HTMLElement;
        grid.dataset.shown = ''; // the cards glide in again in their new layout
        return this.render();
      }
      case 'add':
        return this.addMenu(b);
      case 'import': {
        this.closeAddMenu();
        const { pickFiles } = await import('../io/files');
        const files = await pickFiles('application/pdf,.pdf,image/*,.docx,.teachly,.pnbackup,.json', true);
        if (!files.length) return;
        const bad = await this.importFiles(files), n = files.length - bad.length;
        if (n && !/\.pnbackup$/i.test(files[0].name)) { // (a backup says itself what came back; a single file that did not open has said why)
          const made = files.length === 1 ? `"${files[0].name.replace(/\.\w+$/, '')}" is now a notebook` : n === 1 ? 'One file is now a notebook' : `${n} files are now notebooks`;
          toast(bad.length ? `${made}. Not opened: ${bad.join(', ')}` : made, bad.length ? 9000 : 3500);
        }
        return this.refresh();
      }
      case 'restore-backup': {
        this.closeAddMenu();
        const { pickFiles, openFile } = await import('../io/files');
        const [file] = await pickFiles('');
        if (!file) return;
        await openFile(file);
        return this.refresh();
      }
      case 'theme':
        return this.switchTheme(this.el);
      case 'view':
        this.view = (b.dataset.v ?? 'all') as View;
        this.query = '';
        (this.el.querySelector('.lib-search') as HTMLInputElement).value = '';
        return this.render();
      case 'new-folder': {
        const name = await askName(this.el, 'New folder');
        if (!name) return;
        const f = await createFolder(name);
        this.view = `f:${f.id}`;
        toast(`Folder "${name}" made`);
        return this.refresh();
      }
      case 'rename-folder': {
        const f = this.folders.find((x) => x.id === folderId);
        const name = await askName(this.el, 'Rename folder', f?.name ?? '');
        if (!name) return;
        await renameFolder(folderId, name);
        return this.refresh();
      }
      case 'delete-folder':
        if (wasArmed !== folderId) {
          this.armed = folderId;
          this.render();
          return toast('Tap again to delete the folder (its notebooks are kept)', 3000);
        }
        await deleteFolder(folderId);
        this.view = 'all';
        return this.refresh();
      case 'new': {
        this.closeAddMenu();
        // Name, shape and (if wanted) a cover first.
        const doc = await newNotebookFlow(this.el, { name: `Notebook ${this.list.length + 1}`, bg: store.page.bg, folder: folderId });
        if (!doc) return;
        store.loadDoc(doc);
        this.close();
        return toast('New notebook');
      }
      case 'open': {
        // split screen: one notebook is never open on both sides (two copies would save over each other)
        if (id !== store.doc.id && id === splitHost()?.otherId(IS_PANE ? 'b' : 'a')) return toast('This notebook is open on the other side');
        if (id !== store.doc.id) {
          const doc = await tappedNotebook(id);
          if (doc === undefined) return;
          if (!doc) return toast('Could not open this notebook');
          store.loadDoc(doc);
        }
        return this.closeInto(b.closest('.nb-card')?.querySelector<HTMLElement>('.nb-cover') ?? null);
      }
      case 'rename': {
        const m = this.list.find((x) => x.id === id);
        // the app's own name box (as for folders): the browser's prompt looked foreign on an iPad and in the Android app
        const title = (await askName(this.el, 'Rename notebook', m?.title ?? '', 'Notebook name'))?.trim();
        if (!title) return;
        if (id === store.doc.id) {
          store.setTitle(title);
          await saveNotebook(store.doc);
        } else await renameNotebook(id, title);
        return this.refresh();
      }
      case 'download': {
        const m = this.list.find((x) => x.id === id);
        const doc = m ? await loadNotebook(id) : null;
        if (!m || !doc) return toast('Could not open that notebook');
        const total = doc.pages.length;
        const r = await askPdfRange(this.el, { total, current: id === store.doc.id ? Math.min(total, store.index + 1) : 0, title: m.title, pages: doc.pages });
        if (!r) return;
        toast('Making the PDF…', 2500);
        try {
          const [{ makePdf }, { safeName, sendPdf }] = await Promise.all([import('../io/pdfvector'), import('../io/files')]);
          const { blob } = await makePdf(doc.pages.slice(r.from - 1, r.to), liteDevice() ? 2.25 : 3, { small: r.small });
          const base = safeName(m.title);
          sendPdf(blob, r.from === 1 && r.to === total ? `${base}.pdf` : `${base} pages ${r.from}-${r.to}.pdf`, !!r.small);
          const kb = blob.size / 1024;
          toast(`PDF ready (${kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(kb))} KB`})`);
        } catch {
          toast('Could not make the PDF');
        }
        return;
      }
      case 'cover': {
        const m = this.list.find((x) => x.id === id);
        if (!m) return;
        const v = await chooseCover(this.el, m);
        if (v === null) return;
        await setCover(id, v);
        toast(v ? 'Cover changed' : 'Showing the first page again');
        return this.refresh();
      }
      case 'move': {
        const m = this.list.find((x) => x.id === id);
        const to = await chooseFolder(this.el, m?.folder ?? '');
        if (to === null) return;
        await moveNotebook(id, to);
        toast(`Moved to ${to ? ((await listFolders()).find((f) => f.id === to)?.name ?? 'folder') : 'Not in a folder'}`);
        return this.refresh();
      }
      case 'copy':
        await duplicateNotebook(id);
        return this.refresh();
      case 'delete': {
        await this.animateOut([id]);
        await trashNotebook(id);
        if (id === store.doc.id) {
          // The open notebook went to the trash: open the newest other one.
          const rest = await listNotebooks();
          const next = rest.length ? await loadNotebook(rest[0].id) : null;
          store.loadDoc(next ?? (await newNotebook('Notebook 1', store.page.bg)));
        }
        toast('Moved to Trash');
        return this.refresh();
      }
      case 'restore':
        await this.animateOut([id]);
        await restoreNotebook(id);
        toast('Notebook restored');
        return this.refresh();
      case 'purge': {
        const m = this.list.find((x) => x.id === id);
        if (!m || !(await confirmForever(this.el, [m]))) return;
        await this.animateOut([id]);
        await deleteNotebook(id);
        toast('Deleted for good');
        return this.refresh();
      }
      case 'empty': {
        const trash = this.list.filter((m) => m.trashed);
        if (!trash.length || !(await confirmForever(this.el, trash))) return;
        await this.animateOut(trash.map((m) => m.id));
        const n = await emptyTrash();
        toast(`${n} notebook${n === 1 ? '' : 's'} removed for good`);
        return this.refresh();
      }
    }
  }
}
