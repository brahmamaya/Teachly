// "Toolbar settings" in about one minute (Hinglish captions): Menu ▸ Edit toolbar — position (top / bottom), middle or
// sides, height, stick to the edge, pen colour bar, which buttons show, simple / all, and the floating hexagon.
// Each change is shown on the board (panel closed), then undone at the start of the next step.
//   node tools/video/toolbar.cjs OUTDIR
const { record } = require('./rig.cjs');

const OUT = process.argv[2] || '/tmp/v-toolbar';
record(OUT, { title: 'Toolbar settings', sub: 'Toolbar ko apni marzi se sajao 🧰', end: 'Jaisa aap chaho, waisa toolbar 💚', size: 'roomy' }, async (v) => {
  const { p, wait, cap, tap } = v;
  // close the panel with a tap on an empty part of the board (the select tool is on, so the tap draws nothing)
  const done = async (ms = 1300) => {
    await v.move(160, 330, 8);
    await p.mouse.down(); await p.mouse.up();
    await wait(ms);
  };
  const openEdit = async () => {
    if (await p.$('.popover.pop-tbedit:not(.leaving)')) return;
    await tap('[data-pop=menu]');
    await wait(300);
    await tap('.pop-menu [data-act=tbedit]');
    await wait(500);
  };
  await v.store(() => window.__teachly.store.setTool({ tool: 'select' }));

  await cap(1, 'Menu ▸ Edit toolbar 🧰', 'Yahin se toolbar badalte hain');
  await openEdit();
  await wait(700);

  await cap(2, 'Toolbar upar ya neeche ↕️', 'Jo aapke haath ke liye aasaan ho');
  await tap('[data-tbpos="top"]');
  await done(1500);

  await openEdit();
  await tap('[data-tbpos="bottom"]');
  await cap(3, 'Buttons beech mein ya kinaron par ↔️', 'Middle: ek saath · Sides: dono kone');
  await tap('[data-tbalign="sides"]');
  await done(1500);

  await openEdit();
  await tap('[data-tbalign="middle"]');
  await cap(4, 'Height: toolbar ko kahin bhi rakho 🎚️', '"Stick to the edge" se wapas kinare par');
  await v.slide('[data-tby]', 0.55);
  // (if the drag did not move the slider, set the same value the way a drag would)
  await p.$eval('[data-tby]', (e) => { if (+e.value > 80) { e.value = '55'; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } });
  await done(1800);

  await openEdit();
  await tap('[data-tbstick]');
  await cap(5, 'Pen colour bar 🎨', 'Colours aur moti-patli line, toolbar ke bagal mein');
  await tap('label:has([data-quickbar])');
  await wait(1800);

  await openEdit();
  await tap('label:has([data-quickbar])');
  await cap(6, 'Kaun se buttons dikhen, aap chuno ✅', 'Tap karke chhupao ya wapas laao');
  for (const k of ['graph', 'poll', 'timer']) await tap(`label:has([data-tbitem="${k}"])`);
  await done(1300);

  await openEdit();
  for (const k of ['graph', 'poll', 'timer']) await tap(`label:has([data-tbitem="${k}"])`);
  await cap(7, 'Simple toolbar ya saare buttons 🧹', 'Ek tap mein saaf-suthra toolbar');
  await tap('[data-tbsimple]');
  await done(1400);

  await openEdit();
  await tap('[data-tbreset]');
  await cap(8, 'Floating hexagon ⬡', '6 tak buttons, screen par kahin bhi rakho');
  for (const k of ['pen', 'eraser', 'undo']) {
    const on = await p.$eval(`[data-hexitem="${k}"]`, (e) => e.checked).catch(() => false);
    if (!on) await tap(`label:has([data-hexitem="${k}"])`);
  }
  await v.slide('[data-hexsize]', 0.8);
  await v.slide('[data-hexop]', 0.3);
  await done(900);

  await cap(9, 'Hexagon ko pakad ke kahin bhi le jao 👆', 'Kona, beech, jahan likhna aasaan ho');
  const grip = await p.$eval('.hexdock .hx-move', (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }).catch(() => null);
  if (grip) {
    await v.move(grip[0], grip[1], 10);
    await p.mouse.down();
    for (let i = 1; i <= 30; i++) { await p.mouse.move(grip[0] + i * 14, grip[1] - i * 5); await wait(16); }
    await p.mouse.up();
  }
  await wait(1300);
});
