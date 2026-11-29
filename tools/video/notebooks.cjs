// "Notebooks" in about one minute (Hinglish captions): the library — new notebook (name, page shape, cover), search,
// favourites, folders, move, rename, cover, copy, list / grid, light / dark, trash and restore, backup.
//   node tools/video/notebooks.cjs OUTDIR
const { record } = require('./rig.cjs');

const OUT = process.argv[2] || '/tmp/v-notebooks';

// Before recording: two notebooks to work with (made through the same screens a teacher uses).
async function setup(p) {
  for (const [name, tab, cover] of [['Chemistry notes', 'che', null], ['Maths Class 10', 'mat', null]]) {
    await p.click('[data-pop=menu]');
    await p.waitForTimeout(400);
    await p.click('.pop-menu [data-act=library]');
    await p.waitForTimeout(900);
    await p.click('.lib-fab');
    await p.waitForTimeout(400);
    await p.click('[data-lib=new]');
    await p.waitForTimeout(700);
    await p.fill('.sv-input[name=t]', name);
    await p.click(`.cv-tab[data-cg="${tab}"]`);
    await p.waitForTimeout(200);
    await p.click(cover ? `.cv-opt[data-cv="${cover}"]` : '.cv-opt >> nth=1');
    await p.click('.dl-go');
    await p.waitForTimeout(900);
  }
}

record(OUT, { title: 'Notebooks', sub: 'Har subject ki alag notebook, sab ek jagah 📚', end: 'Aapki notebooks, aapke device par 💚' }, async (v) => {
  const { p, wait, cap, tap } = v;
  const card = (name) => `.nb-card:has(.nb-title:text-is("${name}"))`;
  const more = async (name, act) => {
    await tap(`${card(name)} .nb-more`);
    await wait(300);
    if (!(await p.$(`${card(name)}.menu`))) {
      await p.screenshot({ path: require('path').join(OUT, 'nomenu.png') });
      await tap(`${card(name)} .nb-more`);
      await wait(300);
    }
    await tap(`${card(name)} .nb-act[data-lib="${act}"]`);
    await wait(500);
  };
  const typeIn = async (sel, text) => {
    await p.waitForSelector(sel, { timeout: 4000 }).catch(async () => { await p.screenshot({ path: require('path').join(OUT, 'fail.png') }); });
    await p.click(sel, { clickCount: 3 });
    await p.keyboard.type(text, { delay: 45 });
  };

  await cap(1, 'Menu ▸ Notebooks 📚', 'Saari notebooks yahan milti hain');
  await tap('[data-pop=menu]');
  await wait(300);
  await tap('.pop-menu [data-act=library]');
  await wait(1200);

  await cap(2, 'Nayi notebook banao ➕', 'Naam, page ka shape aur cover chuno');
  await tap('.lib-fab');
  await tap('[data-lib=new]');
  await wait(400);
  await typeIn('.sv-input[name=t]', 'Physics Class 11');
  await tap('.nn-shape[data-shape="p"]');
  await tap('.cv-tab[data-cg="phy"]');
  await tap('.cv-opt >> nth=1');
  await wait(400);
  if (await p.$('.dl-go')) await tap('.dl-go');
  await wait(900);
  await v.stroke(v.arc(420, 200, 60, 40, 0, Math.PI * 2, 30), 8);
  await tap('[data-pop=menu]');
  await tap('.pop-menu [data-act=library]');
  await wait(900);

  await cap(3, 'Search se turant dhoondo 🔍', 'Naam ke 2-3 akshar hi kaafi');
  await tap('.lib-search');
  await p.keyboard.type('phy', { delay: 120 });
  await wait(1300);
  await p.fill('.lib-search', '');
  await p.$eval('.lib-search', (e) => e.dispatchEvent(new Event('input', { bubbles: true })));
  await wait(400);

  await cap(4, 'Star lagao, Favorites mein jaaye ⭐', 'Roz wali notebooks ek tap door');
  await tap(`${card('Physics Class 11')} .nb-star`);
  await wait(500);
  await tap('[data-lib=view][data-v="fav"]');
  await wait(1100);
  await tap('[data-lib=view][data-v="all"]');
  await wait(300);

  await cap(5, 'Folder banao, notebooks sajao 📁', 'Jaise: Class 11, Class 12');
  await tap('.lib-side [data-lib="new-folder"]');
  await wait(400);
  await typeIn('.sv-input', 'Class 11');
  await p.keyboard.press('Enter');
  await wait(900);
  await tap('[data-lib=view][data-v="all"]');
  await wait(300);
  await more('Physics Class 11', 'move');
  await tap('.sv-opt[data-sv="pick"]:has-text("Class 11")');
  await wait(800);

  await cap(6, 'Naam badlo ✏️', '⋯ dabao, Rename chuno');
  await more('Chemistry notes', 'rename');
  await typeIn('.sv-input', 'Chemistry Class 11');
  await p.keyboard.press('Enter');
  await wait(900);

  await cap(7, 'Cover badlo 🎨', 'Har subject ka apna sundar cover');
  await more('Maths Class 10', 'cover');
  await wait(300);
  await tap('.cv-opt >> nth=3');
  await wait(300);
  const ok = await p.$('.sv-box button[type=submit], .dl-go');
  if (ok) await tap('.sv-box button[type=submit], .dl-go');
  await wait(900);

  await cap(8, 'Copy banao 📄📄', 'Pichhle saal ki notebook se nayi shuru');
  await more('Maths Class 10', 'copy');
  await wait(1000);

  await cap(9, 'Grid ya list, light ya dark 🌗', 'Jaise dekhna pasand ho');
  await tap('[data-lib=layout]');
  await wait(1000);
  await tap('[data-lib=layout]');
  await wait(400);
  await tap('[data-lib=theme]');
  await wait(1000);
  await tap('[data-lib=theme]');
  await wait(400);

  await cap(10, 'Galti se delete? Trash se wapas lao 🗑️', 'Trash mein notebooks rukti hain');
  const copyName = await p.$$eval('.nb-card .nb-title', (t) => t.map((x) => x.textContent).find((x) => /copy/i.test(x)) || '');
  if (copyName) {
    await more(copyName, 'delete');
    await wait(700);
    await tap('[data-lib=view][data-v="trash"]');
    await wait(700);
    await tap('.nb-card .nb-cover');
    await wait(900);
    await tap('[data-lib=view][data-v="all"]');
    await wait(500);
  }

  await cap(11, 'Notebook kholo, aur Backup lo 💾', 'Sab notebooks ek file mein; Restore a backup se sab wapas');
  // a tap on a notebook opens it (and closes the list)
  await tap(`${card('Physics Class 11')} .nb-cover`);
  await wait(900);
  await tap('[data-pop=menu]');
  await wait(500);
  await tap('.pop-menu [data-act=backup]');
  await wait(2600);
}, setup);
