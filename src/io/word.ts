import { type Board, liteDevice } from '../board';
import { uid } from '../geometry';
import { pageRectFor } from '../page';
import { newPage, store } from '../store';
import type { ImageEl, Page } from '../types';

// Word (.docx) import: the document is laid out on A4 pages here on the device (headings, bold / italic, colours,
// lists, tables and pictures), and each page becomes a board page with that page as a locked picture, so the teacher
// writes on it like on a PDF. Read with JSZip (also used for backups); built with createElement and
// textContent only, so nothing in the file can run as code.

/** A4 at 96 dpi, and its margin (about 2 cm). */
const PW = 794, PH = 1123, PAD = 72;
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const FONT = 'Calibri, Carlito, "Segoe UI", Arial, sans-serif';

/** The child elements of `el` with this local name (any namespace). */
const kids = (el: Element, name: string) => [...el.children].filter((c) => c.localName === name);
const kid = (el: Element | null | undefined, name: string) => (el ? kids(el, name)[0] ?? null : null);
/** A w:val (or other w: attribute). */
const val = (el: Element | null, a = 'val') => el?.getAttributeNS(W, a) ?? el?.getAttribute(`w:${a}`) ?? null;
/** On/off properties (<w:b/>, <w:b w:val="0"/>). */
const on = (el: Element | null) => !!el && !['0', 'false', 'off'].includes(val(el) ?? '');

interface Ctx {
  imgs: Map<string, string>;
  /** numId → level → format (decimal, bullet, ...). */
  fmts: Map<string, string[]>;
  counters: Map<string, number[]>;
}

export async function importDocx(board: Board, file: File, onProgress?: (done: number, total: number) => void): Promise<void> {
  const [{ default: JSZip }, { default: html2canvas }] = await Promise.all([import('jszip'), import('html2canvas')]);
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const read = async (path: string) => {
    const f = zip.file(path);
    return f ? new DOMParser().parseFromString(await f.async('text'), 'application/xml') : null;
  };
  const doc = await read('word/document.xml');
  const body = doc && [...doc.getElementsByTagNameNS(W, 'body')][0];
  if (!body) throw new Error('This Word file could not be read');
  const ctx: Ctx = { imgs: await pictures(zip, await read('word/_rels/document.xml.rels')), fmts: numbering(await read('word/numbering.xml')), counters: new Map() };

  // Lay the document out off-screen, one A4 page box after another.
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;pointer-events:none;';
  document.body.appendChild(host);
  try {
    const sheets: HTMLElement[] = [];
    let inner!: HTMLElement;
    const sheet = () => {
      const s = document.createElement('div');
      s.style.cssText = `width:${PW}px;height:${PH}px;padding:${PAD}px;box-sizing:border-box;background:#fff;color:#000;overflow:hidden;font:15px/1.35 ${FONT};`;
      inner = document.createElement('div');
      s.appendChild(inner);
      host.appendChild(s);
      sheets.push(s);
    };
    sheet();
    const room = PH - 2 * PAD;
    const place = (block: HTMLElement) => {
      inner.appendChild(block);
      if (inner.offsetHeight <= room || inner.childElementCount === 1) return;
      // a table that does not fit goes on row by row; anything else moves to the next page whole
      if (block.tagName === 'TABLE') return splitTable(block as HTMLTableElement);
      block.remove();
      sheet();
      inner.appendChild(block);
    };
    const splitTable = (t: HTMLTableElement) => {
      const rows = [...t.rows];
      t.replaceChildren();
      let cur = t;
      for (const r of rows) {
        cur.appendChild(r);
        if (inner.offsetHeight > room && cur.rows.length > 1) {
          r.remove();
          sheet();
          cur = t.cloneNode(false) as HTMLTableElement;
          inner.appendChild(cur);
          cur.appendChild(r);
        }
      }
    };
    for (const el of body.children) {
      if (el.localName === 'p') {
        if (pageBreakBefore(el) && inner.childElementCount) sheet();
        place(paragraph(el, ctx));
      } else if (el.localName === 'tbl') place(table(el, ctx));
    }
    // let pictures load before the pages are drawn
    await Promise.all([...host.querySelectorAll('img')].map((i) => i.decode().catch(() => undefined)));

    const shape = PH / PW;
    const pages: Page[] = [];
    for (let i = 0; i < sheets.length; i++) {
      const canvas = await html2canvas(sheets[i], { backgroundColor: '#ffffff', scale: liteDevice() ? 2 : 2.6, logging: false });
      const img: ImageEl = { id: uid(), type: 'image', src: canvas.toDataURL('image/jpeg', 0.9), ...pageRectFor(shape), rot: 0, locked: true };
      canvas.width = canvas.height = 1;
      const p = newPage(store.page.bg, 'none');
      p.shape = shape;
      p.els = [img];
      pages.push(p);
      onProgress?.(i + 1, sheets.length);
      await new Promise((r) => setTimeout(r, 0));
    }
    addPages(pages);
    board.fitPage();
  } finally {
    host.remove();
  }
}

/** The document's pictures as data: URLs, by relationship id. */
async function pictures(zip: import('jszip'), rels: Document | null): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!rels) return out;
  for (const r of rels.getElementsByTagName('Relationship')) {
    const target = r.getAttribute('Target') ?? '', id = r.getAttribute('Id') ?? '';
    const ext = /\.(png|jpe?g|gif|bmp|webp)$/i.exec(target)?.[1].toLowerCase();
    if (!ext || r.getAttribute('TargetMode') === 'External') continue;
    const f = zip.file(target.startsWith('/') ? target.slice(1) : `word/${target}`);
    if (f) out.set(id, `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${await f.async('base64')}`);
  }
  return out;
}

/** List formats from numbering.xml: numId → [format of level 0, level 1, ...]. */
function numbering(xml: Document | null): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (!xml) return out;
  const abs = new Map<string, string[]>();
  for (const a of xml.getElementsByTagNameNS(W, 'abstractNum'))
    abs.set(val(a, 'abstractNumId') ?? '', kids(a, 'lvl').map((l) => val(kid(l, 'numFmt')) ?? 'bullet'));
  for (const n of xml.getElementsByTagNameNS(W, 'num')) out.set(val(n, 'numId') ?? '', abs.get(val(kid(n, 'abstractNumId')) ?? '') ?? []);
  return out;
}

function pageBreakBefore(p: Element): boolean {
  if (on(kid(kid(p, 'pPr'), 'pageBreakBefore'))) return true;
  const first = kid(p, 'r');
  return !!first && kids(first, 'br').some((b) => val(b, 'type') === 'page') && !(first.textContent ?? '').trim();
}

/** Heading sizes (px) by paragraph style. */
const HEAD: Record<string, number> = { Title: 34, Subtitle: 20, Heading1: 26, Heading2: 21, Heading3: 18, Heading4: 16 };

function paragraph(p: Element, ctx: Ctx): HTMLElement {
  const el = document.createElement('div');
  const pr = kid(p, 'pPr');
  const style = val(kid(pr, 'pStyle')) ?? '';
  const head = HEAD[style.replace(/\s/g, '')];
  el.style.cssText = `margin:0 0 ${head ? 8 : 6}px;min-height:1.35em;white-space:pre-wrap;overflow-wrap:anywhere;`;
  if (head) el.style.cssText += `font-size:${head}px;font-weight:700;margin-top:${head > 20 ? 14 : 10}px;`;
  const jc = val(kid(pr, 'jc'));
  if (jc) el.style.textAlign = jc === 'both' ? 'justify' : jc === 'end' ? 'right' : jc === 'start' ? 'left' : jc;
  const ind = kid(pr, 'ind');
  const left = Number(val(ind, 'left') ?? val(ind, 'start') ?? 0) / 15;
  if (left) el.style.paddingLeft = `${Math.min(left, 300)}px`;
  // a list item: its bullet or number in front
  const num = kid(pr, 'numPr');
  if (num) {
    const id = val(kid(num, 'numId')) ?? '', lvl = Number(val(kid(num, 'ilvl')) ?? 0);
    const fmt = ctx.fmts.get(id)?.[lvl] ?? 'bullet';
    if (fmt !== 'none' && id !== '0') {
      const c = ctx.counters.get(id) ?? [];
      c[lvl] = (c[lvl] ?? 0) + 1;
      c.length = lvl + 1;
      ctx.counters.set(id, c);
      const mark = document.createElement('span');
      mark.textContent = fmt === 'bullet' ? '•  ' : `${label(c[lvl], fmt)}.  `;
      el.appendChild(mark);
      if (!left) el.style.paddingLeft = `${24 + lvl * 24}px`;
      el.style.textIndent = '-18px';
    }
  }
  runs(p, el, ctx);
  return el;
}

/** 3 → "3", "c", "iii", "C" ... for a list format. */
function label(n: number, fmt: string): string {
  if (/letter/i.test(fmt)) {
    const s = String.fromCharCode(96 + (((n - 1) % 26) + 1));
    return fmt.startsWith('upper') ? s.toUpperCase() : s;
  }
  if (/roman/i.test(fmt)) {
    let r = '', x = n;
    for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as [number, string][])
      while (x >= v) (r += s), (x -= v);
    return fmt.startsWith('upper') ? r.toUpperCase() : r;
  }
  return String(n);
}

/** The runs of a paragraph (also inside links and fields) as styled spans, pictures and line breaks. */
function runs(parent: Element, into: HTMLElement, ctx: Ctx): void {
  for (const c of parent.children) {
    if (c.localName === 'r') run(c, into, ctx);
    else if (['hyperlink', 'smartTag', 'ins', 'fldSimple', 'sdt', 'sdtContent'].includes(c.localName)) runs(c, into, ctx);
    else if (c.localName === 'oMath' || c.localName === 'oMathPara') {
      // an equation: its text, in italics (good enough to read and write beside)
      const m = document.createElement('i');
      m.style.fontFamily = 'Cambria Math, "Times New Roman", serif';
      m.textContent = [...c.getElementsByTagName('*')].filter((t) => t.localName === 't').map((t) => t.textContent).join('');
      into.appendChild(m);
    }
  }
}

function run(r: Element, into: HTMLElement, ctx: Ctx): void {
  const pr = kid(r, 'rPr');
  const span = document.createElement('span');
  if (on(kid(pr, 'b'))) span.style.fontWeight = '700';
  if (on(kid(pr, 'i'))) span.style.fontStyle = 'italic';
  const deco = [kid(pr, 'u') && val(kid(pr, 'u')) !== 'none' ? 'underline' : '', on(kid(pr, 'strike')) ? 'line-through' : ''].filter(Boolean).join(' ');
  if (deco) span.style.textDecoration = deco;
  const sz = Number(val(kid(pr, 'sz')));
  if (sz) span.style.fontSize = `${Math.round(((sz / 2) * 4) / 3)}px`;
  const color = val(kid(pr, 'color'));
  if (color && /^[0-9a-f]{6}$/i.test(color)) span.style.color = `#${color}`;
  const hl = val(kid(pr, 'highlight'));
  if (hl && hl !== 'none') span.style.background = hl.toLowerCase();
  const va = val(kid(pr, 'vertAlign'));
  if (va === 'superscript' || va === 'subscript') {
    span.style.verticalAlign = va === 'superscript' ? 'super' : 'sub';
    span.style.fontSize = '0.75em';
  }
  for (const c of r.children) {
    if (c.localName === 't') span.append(c.textContent ?? '');
    else if (c.localName === 'tab') span.append('\t');
    else if (c.localName === 'br' || c.localName === 'cr') span.append('\n');
    else if (c.localName === 'drawing' || c.localName === 'pict') {
      const blip = [...c.getElementsByTagName('*')].find((x) => x.localName === 'blip' || x.localName === 'imagedata');
      const id = blip?.getAttribute('r:embed') ?? blip?.getAttribute('r:id') ?? '';
      const src = ctx.imgs.get(id);
      if (!src) continue;
      const img = document.createElement('img');
      img.src = src;
      const ext = [...c.getElementsByTagName('*')].find((x) => x.localName === 'extent');
      const w = Number(ext?.getAttribute('cx') ?? 0) / 9525;
      img.style.cssText = `max-width:100%;vertical-align:bottom;${w ? `width:${Math.min(w, PW - 2 * PAD)}px;` : ''}`;
      span.appendChild(img);
    }
  }
  if (span.childNodes.length) into.appendChild(span);
}

function table(t: Element, ctx: Ctx): HTMLTableElement {
  const out = document.createElement('table');
  out.style.cssText = 'border-collapse:collapse;width:100%;margin:4px 0 10px;table-layout:fixed;';
  const borders = !!kid(kid(t, 'tblPr'), 'tblBorders') || !!kid(kid(t, 'tblPr'), 'tblStyle');
  for (const tr of kids(t, 'tr')) {
    const row = out.insertRow();
    for (const tc of kids(tr, 'tc')) {
      const cell = row.insertCell();
      const span = Number(val(kid(kid(tc, 'tcPr'), 'gridSpan')) ?? 1);
      if (span > 1) cell.colSpan = span;
      const fill = val(kid(kid(tc, 'tcPr'), 'shd'), 'fill');
      cell.style.cssText = `vertical-align:top;padding:4px 6px;${borders ? 'border:1px solid #444;' : ''}${fill && /^[0-9a-f]{6}$/i.test(fill) ? `background:#${fill};` : ''}`;
      for (const c of tc.children) {
        if (c.localName === 'p') cell.appendChild(paragraph(c, ctx));
        else if (c.localName === 'tbl') cell.appendChild(table(c, ctx));
      }
    }
  }
  return out;
}

/** Insert pages after the current one (or replace it when it is empty). */
export function addPages(pages: Page[]): void {
  const all = store.doc.pages.slice();
  const replace = store.page.els.length === 0;
  all.splice(replace ? store.index : store.index + 1, replace ? 1 : 0, ...pages);
  store.commit(all, replace ? store.index : store.index + 1);
}
