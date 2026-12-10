import { makeAdder, type Comp } from './kit';

// Chapters for the school classes (8 to 12) are partly made of pieces already drawn for another chapter (a Class 10
// "Electricity" uses the Class 12 cell, resistor and meters) and partly of new ones. This puts both into one chapter.

export type Kit = { cats: string[]; comps: Comp[]; quick: string[] };
type Add = (id: string, name: string, make: Comp['make']) => void;
const BASIC = 'Basic pieces';

/** A chapter: the new pieces `fill` adds first, then the named pieces of other chapters (ids kept unique). */
export function compose(reuse: [Kit, string[]][], fill?: (add: Add) => void): Kit {
  const comps: Comp[] = [];
  const seen = new Set<string>();
  const put = (c: Comp): void => {
    let id = c.id;
    while (seen.has(id)) id += '-2';
    seen.add(id);
    comps.push({ ...c, id, cat: BASIC });
  };
  if (fill) {
    const { comps: fresh, add } = makeAdder();
    fill((id, name, make) => add(BASIC, id, name, make));
    fresh.forEach(put);
  }
  for (const [kit, ids] of reuse)
    for (const id of ids) {
      const c = kit.comps.find((x) => x.id === id);
      if (!c) throw new Error(`subject piece "${id}" not found`);
      put(c);
    }
  return { cats: [BASIC], comps, quick: comps.slice(0, 6).map((c) => c.id) };
}
