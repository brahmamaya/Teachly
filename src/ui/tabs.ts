import { listNotebooks, tappedNotebook, unsaved } from '../io/library';
import { IS_PANE, splitHost } from '../pane';
import { store } from '../store';
import { icon } from './icons';
import { esc, toast } from './panel';

// Notebook tabs: a slim strip at the top with the notebooks opened lately (up to 5), so the teacher can go back and
// forth between two classes' notebooks with one tap instead of the library. It shows only once two notebooks were
// opened, never touches the writing (nothing runs per pointer move), and can be turned off in Settings.

const KEY = 'teachly.tabs';
const MAX = 5;

/** Ids of the notebooks in the tab strip, newest first (kept on this device only). */
function readIds(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function writeIds(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* private mode: the tabs last until the app is closed */
  }
}

export class NotebookTabs {
  private el: HTMLElement;
  private ids = readIds();
  private titles = new Map<string, string>();
  private openId = '';
  private openTitle = '';

  constructor(
    host: HTMLElement,
    /** Shows the switch with the board's soft fade. */
    private turn: (change: () => void) => void = (change) => change(),
  ) {
    this.el = document.createElement('nav');
    this.el.className = 'nb-tabs';
    this.el.setAttribute('aria-label', 'Open notebooks');
    host.appendChild(this.el);
    this.el.addEventListener('click', (e) => void this.onClick(e));
    // cheap checks only: a new notebook opened, or its name changed
    const sync = () => {
      const d = store.doc;
      if (d.id && d.id !== this.openId) this.opened(d.id);
      else if (d.title !== this.openTitle) this.render();
    };
    store.on('page', sync);
    store.on('doc', sync);
    store.on('settings', () => this.render());
    void this.loadTitles();
    sync();
  }

  /** A notebook was opened: its tab moves to the front (an existing tab keeps its place, as in a browser). */
  private opened(id: string): void {
    this.openId = id;
    if (!this.ids.includes(id)) {
      this.ids = [id, ...this.ids].slice(0, MAX);
      writeIds(this.ids);
    }
    this.render(true);
    void this.loadTitles();
  }

  /** Names of the other notebooks (the open one's name comes from the notebook itself). Drops deleted ones. */
  private async loadTitles(): Promise<void> {
    const list = await listNotebooks();
    this.titles = new Map(list.map((m) => [m.id, m.title]));
    for (const [id, doc] of unsaved) this.titles.set(id, doc.title); // (one just opened from a file is on its way into the list)
    const keep = this.ids.filter((id) => id === store.doc.id || this.titles.has(id));
    if (keep.length !== this.ids.length) writeIds((this.ids = keep));
    this.render(false, true);
  }

  /** `show`: a notebook was opened just now, so its tab must be in sight (on a phone the strip is slid sideways). */
  private render(fresh = false, show = fresh): void {
    const on = store.settings.nbTabs !== false && this.ids.length > 1;
    this.el.hidden = !on;
    if (!on) return;
    const cur = store.doc.id;
    this.openTitle = store.doc.title;
    this.el.innerHTML = this.ids
      .map((id) => {
        const t = id === cur ? store.doc.title : (this.titles.get(id) ?? 'Notebook');
        return `<div class="nbt ${id === cur ? 'on' : ''} ${fresh && id === cur ? 'nbt-in' : ''}" data-id="${esc(id)}">
          <button class="nbt-go" data-tab="go" title="${esc(t)}"${id === cur ? ' aria-current="page"' : ''}>${esc(t)}</button>
          <button class="nbt-x" data-tab="close" aria-label="Close tab ${esc(t)}">${icon('close', 12)}</button></div>`;
      })
      .join('');
    const tab = show && (this.el.querySelector('.nbt.on') as HTMLElement | null);
    if (tab && this.el.scrollWidth > this.el.clientWidth) this.el.scrollLeft = tab.offsetLeft - (this.el.clientWidth - tab.offsetWidth) / 2;
  }

  private async onClick(e: MouseEvent): Promise<void> {
    const b = (e.target as HTMLElement).closest('[data-tab]') as HTMLElement | null;
    const tab = b?.closest('.nbt') as HTMLElement | null;
    if (!b || !tab) return;
    const id = tab.dataset.id ?? '';
    if (b.dataset.tab === 'close') {
      this.ids = this.ids.filter((x) => x !== id);
      writeIds(this.ids);
      if (id !== store.doc.id) {
        tab.classList.add('nbt-out');
        return void setTimeout(() => this.render(), 180);
      }
      // closing the open notebook's tab opens the next tab (the notebook itself stays in the library)
      return this.go(this.ids[0]);
    }
    if (id !== store.doc.id) await this.go(id);
  }

  private async go(id: string | undefined): Promise<void> {
    if (!id) return this.render();
    if (id === splitHost()?.otherId(IS_PANE ? 'b' : 'a')) return toast('This notebook is open on the other side');
    const doc = await tappedNotebook(id);
    if (doc === undefined) return;
    if (!doc) {
      this.ids = this.ids.filter((x) => x !== id);
      writeIds(this.ids);
      this.render();
      return toast('Could not open this notebook');
    }
    this.turn(() => store.loadDoc(doc));
    void this.loadTitles();
  }
}
