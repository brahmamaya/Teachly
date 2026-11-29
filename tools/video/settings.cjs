// "Settings" in about one minute (Hinglish captions): every switch in Menu ▸ Settings, the board colours and page
// styles, writing speed check, privacy.   node tools/video/settings.cjs OUTDIR
const { record } = require('./rig.cjs');

const OUT = process.argv[2] || '/tmp/v-settings';
record(OUT, { title: 'Settings', sub: 'Physica Notes ko apne hisaab se set karo ⚙️', end: 'Aapka board, aapke rules 💚', size: 'roomy' }, async (v) => {
  const { p, wait, cap, tap, stroke } = v;
  const sw = (k) => `label.mt-switch:has(input[data-set="${k}"])`;
  // the menu, with its Settings part open and in view (the first time it is opened by a tap on "Settings")
  const openSettings = async (first = false) => {
    if (!(await p.$('.pop-menu:not(.leaving)'))) await tap('[data-pop=menu]');
    await wait(400);
    if (first) await tap('.mt-settings > summary');
    else await p.$eval('.mt-settings', (d) => { d.open = true; });
    await wait(300);
    await p.$eval('.mt-settings', (d) => d.scrollIntoView({ block: 'end' }));
    await wait(300);
  };
  const close = async () => { await p.keyboard.press('Escape'); await wait(400); };

  await cap(1, 'Menu kholo, Settings dabao ⚙️', 'Neeche right ☰ button');
  await openSettings(true);
  await wait(800);

  await cap(2, 'Stylus only ✏️', 'Sirf pen se likhega, ungli se page khiskao');
  await tap(sw('penOnly'));
  await wait(1000);
  await tap(sw('penOnly'));
  await wait(300);

  await cap(3, 'Erase with palm 🖐️', 'Hatheli se rub karo, likhawat mit jaaye');
  await tap(sw('palmErase'));
  await wait(1000);
  await tap(sw('palmErase'));
  await wait(300);

  await cap(4, 'Scribble to erase 🌀', 'Likhe hue par jaldi se ghisso, mit jaata hai');
  await close();
  await v.store(() => window.__teachly.store.setTool({ tool: 'pen' }));
  await stroke([[380, 260], [410, 220], [440, 260], [470, 220], [500, 260], [530, 220]]);
  await wait(500);
  // a quick back-and-forth rub (it must be fast to count as a scribble)
  await v.move(400, 228, 6);
  await p.mouse.down();
  for (let i = 0; i < 12; i++) { await p.mouse.move(i % 2 ? 400 : 520, 230 + i * 2, { steps: 2 }); }
  await p.mouse.up();
  await wait(1100);

  await cap(5, 'Hold pen to make a shape ⭕', 'Gol banao, pen rok ke rakho: perfect circle!');
  await openSettings();
  await tap(sw('holdShapes'));
  await wait(600);
  await close();
  const circ = v.arc(760, 330, 80, 70, 0, Math.PI * 2, 40);
  await v.move(circ[0][0], circ[0][1], 8);
  await p.mouse.down();
  for (const [x, y] of circ.slice(1)) { await p.mouse.move(x + Math.sin(x) * 3, y); await wait(10); }
  await wait(1000);
  await p.mouse.up();
  await wait(1100);

  await cap(6, 'Ink ahead of the pen 🚀', 'Purane / slow board par likhawat aur tez lage');
  await openSettings();
  await tap(sw('inkPredict'));
  await wait(1200);
  await tap(sw('inkPredict'));
  await wait(300);

  await cap(7, 'Large buttons 👆', 'Bade board aur ungli ke liye bade buttons');
  await tap(sw('bigControls'));
  await wait(1400);
  await openSettings().catch(() => {});
  await tap(sw('bigControls')).catch(() => {});
  await wait(600);

  await cap(8, 'Check writing speed ⚡', 'Aapka device kitna smooth likhta hai, dekh lo');
  await openSettings();
  await tap('[data-act=speedcheck]');
  await wait(400);
  // write for the few seconds it measures, then read the result and close it
  for (let k = 0; k < 4; k++) await stroke(v.arc(420 + k * 110, 380, 40, 30, 0, Math.PI * 1.8, 18), 12);
  await wait(1600);
  await tap('.speed-card button');
  await wait(300);

  await cap(9, 'Board ka rang aur page style 🎨', 'Kaala, safed, hara + lines, grid, dots');
  await tap('[data-pop=menu]');
  await wait(400);
  await tap('[data-bg="#000000"]');
  await wait(700);
  await tap('[data-pattern="grid"]');
  await wait(900);
  await tap('[data-bg="#cdebd3"]');
  await wait(700);
  await tap('[data-pattern="dots"]');
  await wait(900);
  await tap('[data-bg="#ffffff"]');
  await tap('[data-pattern="lines"]');
  await wait(500);

  await cap(10, 'Privacy: aapka data sirf aapke paas 🔒', 'Na login, na tracking');
  await tap('[data-act=privacy]');
  await wait(2600);
  await close();
});
