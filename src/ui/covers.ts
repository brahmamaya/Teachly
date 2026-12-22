// Notebook covers: 120 pictures, 10 for each of 12 subjects (numbers 1 3 7 9 13 15 19 21 25 27 of the 30 made) (coverart/<id>.webp, made from the SVGs by tools/covers/to-webp.cjs; brought in with
// tools/covers/import_covers.py). Each picture is 4 : 3 (1600 x 1200) and keeps its lower left empty (the
// "title zone", x 128-740, y 560-1110): the notebook's name is written there. A wide notebook shows the whole
// picture; a tall one shows the drawing (right part) over the cover colour, with the name below it.
// The pictures are files of the app itself: nothing is downloaded from anywhere else, and a picture is only
// read when its cover is shown.

import { COVER_SUBJECTS } from './coverlist';

export interface Cover {
  id: string;
  name: string;
  /** The subject tab it belongs to (e.g. 'phy'). */
  group: string;
  /** The picture. */
  url: string;
  /** First colour (shown while the picture loads). */
  bg: string;
  /** Colour under a tall cover's drawing. */
  base: string;
  /** Colour of the binding. */
  spine: string;
}

const PICTURES = import.meta.glob('./coverart/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

/** The covers by subject, for the picker: one tab per subject. */
export const COVER_GROUPS: { id: string; name: string; covers: Cover[] }[] = COVER_SUBJECTS.map((g) => ({
  id: g.id,
  name: g.name,
  covers: g.covers.map(([id, name, bg, base, spine]) => ({ id, name, group: g.id, url: PICTURES[`./coverart/${id}.webp`] ?? '', bg, base, spine })),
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
  const m = /^([a-z]{3})-(\d{1,2})$/.exec(id);
  const want = BY_ID.has(id) ? id : OLD[id] ?? (m && SUBJECT_ID[m[1]] ? `${SUBJECT_ID[m[1]]}_${m[2].padStart(2, '0')}` : id);
  return BY_ID.get(want) ?? BY_ID.get(halved(want)) ?? COVER_GROUPS[0].covers[0];
}

/** Two thirds of the covers were taken out (owner, 21 Dec: the app was too big): a notebook that had one of them
 *  gets the nearest kept one before it, the same kind of picture in the same colours (physics_05 -> physics_03). */
function halved(id: string): string {
  const m = /^(.+)_(\d\d)$/.exec(id);
  if (!m) return id;
  for (let n = +m[2]; n > 0; n--) if (BY_ID.has(`${m[1]}_${String(n).padStart(2, '0')}`)) return `${m[1]}_${String(n).padStart(2, '0')}`;
  return id;
}

/** Which tab a cover belongs to. */
export const groupOfCover = (id: string | undefined): string => coverById(id)?.group ?? COVER_GROUPS[0].id;

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** The cover as HTML. `portrait`: a tall notebook (tall cover) or a wide one (wide cover). */
export function coverHTML(c: Cover, title: string, portrait: boolean): string {
  return `<span class="nbc nbc-pic" data-o="${portrait ? 'p' : 'l'}" style="--cv:${c.bg};--cb:${c.base};--cs:${c.spine}"><img class="nbc-img" src="${c.url}" alt="" loading="lazy" decoding="async" draggable="false"><span class="nbc-tw"><span class="nbc-t">${esc(title)}</span></span></span>`;
}

/** The subject tabs above the covers (the tab `active` is highlighted). */
export function coverTabsHTML(active: string, attr: string): string {
  return `<div class="cv-tabs" role="tablist">${COVER_GROUPS.map((g) => `<button type="button" role="tab" aria-selected="${g.id === active}" class="cv-tab ${g.id === active ? 'on' : ''}" ${attr}="${g.id}">${esc(g.name)}</button>`).join('')}</div>`;
}
