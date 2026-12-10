import type { Page } from '../types';

// Search inside a notebook: page names (Outline), typed text, table cells and the text of PDF pages. Typed text is
// searched at once; PDF text is read from the kept PDF only when a search asks for it (page by page, cached for the
// session, never while writing), so opening a big book stays fast. Nothing leaves the device.

export type Hit = { page: number; where: 'name' | 'text' | 'pdf'; snip: string; at: number };

/** Short piece of text around a match (at most ~60 letters), with the match position inside it. */
function snippet(s: string, i: number, n: number): { snip: string; at: number } {
  const a = Math.max(0, i - 24), b = Math.min(s.length, i + n + 32);
  const snip = (a ? '…' : '') + s.slice(a, b).replace(/\s+/g, ' ') + (b < s.length ? '…' : '');
  return { snip, at: Math.max(0, i - a + (a ? 1 : 0)) };
}

function find(s: string, q: string): number {
  return s.toLowerCase().indexOf(q);
}

/** Matches on one page in what is typed on it (name, text boxes, tables). */
export function typedHits(p: Page, k: number, q: string): Hit[] {
  const out: Hit[] = [];
  if (p.tag && find(p.tag, q) >= 0) out.push({ page: k, where: 'name', ...snippet(p.tag, find(p.tag, q), q.length) });
  for (const e of p.els) {
    const s = e.type === 'text' ? e.text : e.type === 'table' ? e.cells.map((r) => r.join('  ')).join('  ') : '';
    const i = s ? find(s, q) : -1;
    if (i >= 0) {
      out.push({ page: k, where: 'text', ...snippet(s, i, q.length) });
      break;
    }
  }
  return out;
}

const pdfText = new Map<string, Promise<string>>();
/** The text of one PDF page (read once, then kept for the session). */
function textOf(pdf: { src: string; page: number }): Promise<string> {
  const key = `${pdf.src}:${pdf.page}`;
  let t = pdfText.get(key);
  if (!t) {
    t = (async () => {
      const { openSource } = await import('../io/pdfpages');
      const doc = await openSource(pdf.src);
      const page = await doc.getPage(pdf.page + 1);
      const c = await page.getTextContent();
      return c.items.map((it) => ('str' in it ? it.str : '')).join(' ');
    })().catch(() => '');
    pdfText.set(key, t);
  }
  return t;
}

/**
 * Search the PDF pages of a notebook. Calls `found` for each page with a match, `step` with how many PDF pages were
 * read so far. Stops when `stop()` says so (a new search was typed or the panel closed). Gives the browser a breath
 * between pages so the app stays responsive.
 */
export async function pdfHits(pages: Page[], q: string, found: (h: Hit) => void, step: (done: number, all: number) => void, stop: () => boolean): Promise<void> {
  const todo: [{ src: string; page: number }, number][] = [];
  pages.forEach((p, k) => {
    const e = p.els.find((x) => x.type === 'image' && x.pdf);
    if (e?.type === 'image' && e.pdf) todo.push([e.pdf, k]);
  });
  let done = 0;
  for (const [pdf, k] of todo) {
    if (stop()) return;
    const s = await textOf(pdf);
    if (stop()) return;
    const i = find(s, q);
    if (i >= 0) found({ page: k, where: 'pdf', ...snippet(s, i, q.length) });
    step(++done, todo.length);
    if (done % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }
}

/** Does this notebook have PDF pages (whose text can be searched)? */
export function hasPdf(pages: Page[]): boolean {
  return pages.some((p) => p.els.some((e) => e.type === 'image' && !!e.pdf));
}
