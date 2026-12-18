// Notebook covers: 12 subjects x 30 pictures, a tab per subject in both pickers, the choice is saved, old covers still show, and every card in My notebooks is the same box.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1194, height: 834 }, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1600);
  const info = await page.evaluate(async () => {
    const m = await import('/src/ui/covers.ts');
    const all = m.COVER_GROUPS.flatMap((g) => g.covers);
    // every cover is put back together from the pack and loads as a picture
    const box = document.createElement('div');
    box.style.display = 'none';
    box.innerHTML = all.map((c) => m.coverHTML(c, 'x', false)).join('');
    document.body.append(box);
    for (let t = 0; t < 50 && box.querySelector('img:not([src])'); t++) await new Promise((r) => setTimeout(r, 100));
    const srcs = [...box.querySelectorAll('img')].map((i) => i.getAttribute('src'));
    box.remove();
    const pic = await Promise.all(srcs.map((src) => new Promise((ok) => { if (!src) return ok(false); const i = new Image(); i.onload = () => ok(i.naturalWidth > 0); i.onerror = () => ok(false); i.src = src; })));
    return {
      subjects: m.COVER_GROUPS.map((g) => g.name),
      counts: m.COVER_GROUPS.map((g) => g.covers.length),
      ids: new Set(all.map((c) => c.id)).size,
      pictures: pic.filter(Boolean).length,
      old: ['mat-05', 'his-07', 'soc-12', 'atom', 'paper', 'ocean', 'phy-1', 'gone-away', ''].map((id) => m.coverById(id)?.id ?? null),
    };
  });
  check('12 subjects, in order', info.subjects.join(',') === 'Physics,Chemistry,Maths,History,Geography,Social science,Drawing,Zoology,Botany,English,Computer,Economics', info.subjects.join(','));
  check('30 covers in every subject (360), the old ones are gone', info.counts.every((n) => n === 30) && info.ids === 360, JSON.stringify([info.counts, info.ids]));
  check('every cover picture loads', info.pictures === 360, String(info.pictures));
  check('a notebook with an old cover gets the nearest new one', JSON.stringify(info.old) === JSON.stringify(['maths_05', 'history_07', 'social_science_12', 'physics_26', 'drawing_13', 'physics_07', 'physics_01', 'physics_01', null]), JSON.stringify(info.old));

  // the new-notebook dialog: tabs, a cover from another subject
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(300);
  await page.click('.gn-row[data-act=library]');
  await page.waitForTimeout(700);
  await page.click('.lib-new');
  await page.waitForTimeout(300);
  await page.click('.lib-addmenu [data-lib=new]'); // + opens a small menu: New notebook / Import files
  await page.waitForTimeout(700);
  check('the new-notebook dialog has a tab for every subject', (await page.$$('.cv-tab')).length === 12);
  await page.click('.cv-tab[data-cg="zoo"]');
  await page.waitForTimeout(200);
  check('a subject tab shows its 30 covers', (await page.$$('.cv-opt[data-cv^="zoology_"]')).length === 30 && (await page.$$('.cv-opt[data-cv^="physics_"]')).length === 0);
  await page.click('.cv-opt[data-cv="zoology_04"]');
  check('picking a cover marks only it', (await page.$$('.cv-opt.on')).length === 1 && (await page.$$('.cv-opt.on[data-cv="zoology_04"]')).length === 1);
  await page.fill('.nn-box input', 'Animals');
  await page.click('.dl-go');
  await page.waitForTimeout(1200);
  const meta = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('teachly'); r.onsuccess = () => { const g = r.result.transaction('docs').objectStore('docs').get('library'); g.onsuccess = () => res((g.result || []).map((m) => [m.title, m.cover])); }; }));
  check('the chosen subject cover is saved with the notebook', meta.some(([t, c]) => t === 'Animals' && c === 'zoology_04'), JSON.stringify(meta));

  // My notebooks: change a cover from the card menu, with tabs
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(300);
  await page.click('.gn-row[data-act=library]');
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    const L = await import('/src/io/library.ts');
    for (const [t, p, c] of [['Wide plain', false, ''], ['Tall maths', true, 'mat-05'], ['Wide history', false, 'his-07'], ['Tall botany', true, 'botany_21'], ['Tall plain', true, '']]) { const d = L.blankNotebook(t, '#000000', p ? 'portrait' : undefined); const s = await L.saveNotebook(d); if (c) await L.setCover(s.id, c); }
  });
  await page.reload();
  await page.waitForTimeout(1800);
  await page.click('[data-pop=menu]');
  await page.waitForTimeout(300);
  await page.click('.gn-row[data-act=library]');
  await page.waitForTimeout(1200);
  // like a bookshelf: every card is equally wide, every tall book has one size and every wide book another, and the books of a row stand on one line
  const cards = await page.$$eval('.lib-grid .nb-card:not(.nb-new)', (cs) => cs.map((c) => { const r = c.getBoundingClientRect(), v = c.querySelector('.nb-cover').getBoundingClientRect(); return { o: c.dataset.o, w: Math.round(r.width), top: Math.round(r.top), cw: Math.round(v.width), ch: Math.round(v.height), bot: Math.round(v.bottom) }; }));
  const same = (l, k) => l.every((x) => Math.abs(x[k] - l[0][k]) <= 1);
  check('every card in My notebooks is equally wide', cards.length >= 6 && same(cards, 'w'), JSON.stringify(cards));
  check('tall books share one size, wide books another', ['p', 'l'].every((o) => { const l = cards.filter((c) => c.o === o); return same(l, 'cw') && same(l, 'ch') && l.every((c) => c.ch > 60); }), JSON.stringify(cards));
  check('the books of a row stand on one line', cards.every((c) => cards.every((d) => d.top > c.bot || c.top > d.bot || Math.abs(d.bot - c.bot) <= 1)), JSON.stringify(cards.map((c) => c.bot)));
  const fits = await page.$$eval('.lib-grid .nb-card .nbc', (cs) => cs.every((c) => { const p = c.parentElement.getBoundingClientRect(), r = c.getBoundingClientRect(); return r.width > 20 && r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1; }));
  check('wide and tall covers sit whole inside the area', fits);

  await page.click('.nb-card:not(.nb-new) .nb-more');
  await page.waitForTimeout(300);
  await page.click('.nb-act[data-lib="cover"]');
  await page.waitForTimeout(500);
  check('the cover chooser in My notebooks has the subject tabs too', (await page.$$('.sv-box .cv-tab')).length === 12);
  await page.click('.sv-box .cv-tab[data-g="che"]');
  await page.waitForTimeout(250);
  check('and shows that subject\'s covers', (await page.$$('.sv-box .cv-opt[data-v^="chemistry_"]')).length === 30);
  await page.click('.sv-box .cv-opt[data-v="chemistry_09"]');
  await page.waitForTimeout(700);
  check('a cover picked there is applied', (await page.$$('.lib-grid .nbc img[data-cover="chemistry_09"][src]')).length >= 1);
  check('no page errors', errs.length === 0, errs.join('|'));
  await b.close();
  finish();
})();
