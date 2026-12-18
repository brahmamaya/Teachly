// Notebook covers: 360 pictures, 30 for each of 12 subjects (coverpack.bin, made by tools/covers/import_covers.py).
// The pictures share their letter shapes, so the pack keeps each letter once (about 0.8 MB for all 360) and
// coverSVG() puts a picture back together when it is first shown. Each picture is 4 : 3 (1600 x 1200) and keeps its lower left empty (the
// "title zone", x 128-740, y 560-1110): the notebook's name is written there. A wide notebook shows the whole
// picture; a tall one shows the drawing (right part) over the cover colour, with the name below it.
// The pack is a file of the app itself: nothing is downloaded from anywhere else, and it is only opened when a
// cover is first shown (never while writing).

import { COVER_SUBJECTS } from './coverlist';
import PACK from './coverpack.bin?url';
import { esc } from './panel';

export interface Cover {
  id: string;
  name: string;
  /** The subject tab it belongs to (e.g. 'phy'). */
  group: string;
  /** First colour (shown while the picture loads). */
  bg: string;
  /** Colour under a tall cover's drawing. */
  base: string;
  /** Colour of the binding. */
  spine: string;
}

/** The covers by subject, for the picker: one tab per subject. */
export const COVER_GROUPS: { id: string; name: string; covers: Cover[] }[] = COVER_SUBJECTS.map((g) => ({
  id: g.id,
  name: g.name,
  covers: g.covers.map(([id, name, bg, base, spine]) => ({ id, name, group: g.id, bg, base, spine })),
}));

const BY_ID = new Map<string, Cover>(COVER_GROUPS.flatMap((g) => g.covers).map((c) => [c.id, c]));

/** Folder names of the subjects, as the ids use them ('soc' covers are social_science_NN). */
const SUBJECT_ID: Record<string, string> = Object.fromEntries(COVER_GROUPS.map((g) => [g.id, g.covers[0].id.replace(/_\d+$/, '')]));

/**
 * The covers of earlier versions were replaced (owner, 2026-12-18). A notebook that still names one gets the new
 * cover closest to it: a subject cover keeps its subject and number (phy-05 -> Physics 5), a first-set cover the
 * picture of the same thing.
 */
const OLD: Record<string, string> = {
  atom: 'physics_26', flask: 'chemistry_29', dna: 'zoology_03', orbit: 'physics_29', wave: 'physics_07', bloom: 'botany_11',
  lotus: 'botany_21', leaf: 'botany_04', magnet: 'physics_20', molecule: 'chemistry_04', prism: 'physics_15', paper: 'drawing_13',
  // names used before those
  ocean: 'physics_07', sunset: 'botany_21', royal: 'physics_26', forest: 'botany_04', ruby: 'physics_20', midnight: 'physics_29',
  graphite: 'chemistry_04', galaxy: 'physics_29', sunrise: 'botany_21', topo: 'botany_04', blueprint: 'physics_15', ink: 'physics_29',
  rose: 'botany_11', neon: 'zoology_03', mint: 'chemistry_29', aurora: 'chemistry_04',
};

/** The cover a saved id stands for. Any id that is not one of today's covers still gets a cover (never none). */
export function coverById(id: string | undefined): Cover | undefined {
  if (!id) return undefined;
  const now = BY_ID.get(id) ?? BY_ID.get(OLD[id] ?? '');
  if (now) return now;
  const m = /^([a-z]{3})-(\d{1,2})$/.exec(id);
  if (m && SUBJECT_ID[m[1]]) return BY_ID.get(`${SUBJECT_ID[m[1]]}_${m[2].padStart(2, '0')}`);
  return COVER_GROUPS[0].covers[0];
}

/** Which tab a cover belongs to. */
export const groupOfCover = (id: string | undefined): string => coverById(id)?.group ?? COVER_GROUPS[0].id;

/**
 * A cover's picture from its packed drawing: each {size y|n x,n x,...} is a line of letters (letter shape n at x),
 * and every letter shape used (#g<n>) is added once.
 */
export function coverSVG(body: string, glyphs: string[]): string {
  const d = body.replace(/\{([^ ]+) ([^|]+)\|([^}]+)\}/g, (_, k: string, y: string, run: string) =>
    run.split(',').map((u) => { const [n, x] = u.split(' '); return `<use xlink:href="#g${n}" transform="matrix(${k} 0 0 ${k} ${x} ${y})"/>`; }).join(''),
  );
  const used = [...new Set(d.match(/#g\d+(?=")/g))].map((r) => `<path id="${r.slice(1)}" d="${glyphs[+r.slice(2)]}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1600" height="1200" viewBox="0 0 1600 1200"><defs>${used.join('')}</defs>${d}</svg>`;
}

const drawings = new Map<string, string>();
let glyphs: string[] = [];
const urls = new Map<string, string>();
let opening: Promise<void> | undefined;

/** Opens the pack once (in the background, off the main thread where the browser can), then shows the covers waiting for it. */
function openPack(): void {
  opening ??= fetch(PACK)
    .then(async (r) => {
      let text: string;
      if (typeof DecompressionStream === 'function') text = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).text();
      else {
        const { gunzipSync, strFromU8 } = await import('fflate'); // older browsers (Safari before 16.4)
        text = strFromU8(gunzipSync(new Uint8Array(await r.arrayBuffer())));
      }
      const [g, ...rows] = text.split('\n');
      glyphs = g.split('\t');
      for (const row of rows) drawings.set(row.slice(0, row.indexOf('\t')), row.slice(row.indexOf('\t') + 1));
      document.querySelectorAll<HTMLImageElement>('img.nbc-img[data-cover]:not([src])').forEach((im) => (im.src = pictureURL(im.dataset.cover!)));
    })
    .catch(() => (opening = undefined));
}

/** The picture of a cover, made the first time it is asked for. */
function pictureURL(id: string): string {
  let u = urls.get(id);
  if (!u) urls.set(id, (u = URL.createObjectURL(new Blob([coverSVG(drawings.get(id) ?? '', glyphs)], { type: 'image/svg+xml' }))));
  return u;
}

/** The cover as HTML. `portrait`: a tall notebook (tall cover) or a wide one (wide cover). */
export function coverHTML(c: Cover, title: string, portrait: boolean): string {
  if (!drawings.size) openPack();
  const src = drawings.size ? ` src="${pictureURL(c.id)}"` : '';
  return `<span class="nbc nbc-pic" data-o="${portrait ? 'p' : 'l'}" style="--cv:${c.bg};--cb:${c.base};--cs:${c.spine}"><img class="nbc-img" data-cover="${c.id}"${src} alt="" loading="lazy" decoding="async" draggable="false"><span class="nbc-tw"><span class="nbc-t">${esc(title)}</span></span></span>`;
}

/** The subject tabs above the covers (the tab `active` is highlighted). */
export function coverTabsHTML(active: string, attr: string): string {
  return `<div class="cv-tabs" role="tablist">${COVER_GROUPS.map((g) => `<button type="button" role="tab" aria-selected="${g.id === active}" class="cv-tab ${g.id === active ? 'on' : ''}" ${attr}="${g.id}">${esc(g.name)}</button>`).join('')}</div>`;
}
