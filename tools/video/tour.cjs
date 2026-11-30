// "Physica Notes: poora tour" (about 2 minutes, Hinglish captions): every main feature on the board. Recorded with the
// shared rig (white cards, captions that fly in, 4K).   node tools/video/tour.cjs OUTDIR
const { record } = require('./rig.cjs');

const OUT = process.argv[2] || '/tmp/v-tour';
record(OUT, { title: 'Physica Notes', sub: 'Smooth notes aur digital board ✨', end: 'Na login · Na ads · Offline bhi chale 💚' }, async (v) => {
  const { p, wait, tap, stroke, move, arc } = v;
  const cap = (n, t) => v.cap(n, t);
  const hello = async (x, y, s, c) => {
    await stroke([[x, y], [x + 2, y + s]]);
    await stroke([[x + s * 0.55, y], [x + s * 0.57, y + s]]);
    await stroke([[x + 2, y + s * 0.5], [x + s * 0.56, y + s * 0.48]]);
    const ex = x + s * 0.95, ey = y + s * 0.68;
    await stroke([[ex - s * 0.22, ey], [ex + s * 0.22, ey], ...arc(ex, ey, s * 0.22, s * 0.3, 0, -Math.PI * 1.75, 20)]);
    await stroke([[x + s * 1.38, y], [x + s * 1.4, y + s]]);
    await stroke([[x + s * 1.62, y], [x + s * 1.64, y + s]]);
    await stroke(arc(x + s * 2.02, y + s * 0.68, s * 0.24, s * 0.31, -Math.PI / 2, Math.PI * 1.55, 26));
  };

  // 1. write (≈9 s)
  await cap(1, 'Pen chuno aur likhna shuru ✍️');
  await wait(700);
  await tap('.tb-left [data-tool=pen]');
  await wait(500);
  await hello(250, 130, 56, '#111827');
  await wait(300);
  await cap(2, 'Apne 3 favourite colours, bas ek tap 🎨');
  await tap('.pr-dot[data-slot="1"]');
  await stroke(Array.from({ length: 30 }, (_, i) => [250 + i * 5, 214 + Math.sin(i / 3) * 4]), 4);
  await tap('.pr-dot[data-slot="2"]');
  await stroke([[460, 160], [520, 160], [508, 150], [520, 160], [508, 170]]);
  await tap('.pr-dot[data-slot="0"]');
  await wait(400);

  // 2. shapes (≈7 s)
  await cap(3, 'Circle, rectangle, line: ek tap mein ⭕');
  await tap('.tb-left [data-tool=shape]');
  await p.keyboard.press('Escape');
  await wait(300);
  const deselect = () => p.evaluate(() => window.__teachly.store.clearSelection());
  await tap('.ps-btn[data-qshape="circle"]');
  await stroke([[600, 110], [680, 180]], 8);
  await deselect();
  await tap('.ps-btn[data-qshape="rect"]');
  await stroke([[720, 110], [840, 180]], 8);
  await deselect();
  await tap('.ps-btn[data-qshape="line"]');
  await stroke([[600, 220], [840, 220]], 6);
  await deselect();
  await wait(500);

  // 3. text with size (≈7 s)
  await cap(4, 'Text likho, A+ se bada karo 🔠');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'text' }));
  await wait(300);
  await move(250, 280);
  await p.mouse.down(); await p.mouse.up();
  await wait(400);
  await p.keyboard.type('Plan for the week', { delay: 55 });
  await tap('.text-sizebar [data-ts="1"]');
  await tap('.text-sizebar [data-ts="1"]');
  await wait(400);
  await p.keyboard.press('Escape');
  await wait(400);

  // 4. pages (≈7 s)
  await cap(5, 'Naye pages banao, aaram se 📄');
  await tap('[data-act=pages]');
  await wait(600);
  await tap('[data-pg="add"]');
  await wait(900);
  await tap('.page-thumb[data-i="0"]');
  await wait(700);
  await tap('[data-act=pages]');
  await wait(400);

  // 5. graph (≈6 s)
  await cap(6, 'Equation likho, graph ready 📈');
  await p.evaluate(() => { localStorage.setItem('teachly.graphBg', 'light'); window.vact('graph'); });
  await wait(900);
  await tap('.gx-ex >> nth=1');
  await wait(2200);
  await tap('.panel.g-panel .panel-head .icon-btn');
  await wait(400);

  // 6. ruler and protractor (≈5 s)
  await cap(7, 'Ruler ke saath line ekdum seedhi 📏');
  // the ruler in the empty lower part of the page; a wobbly line along its top edge comes out straight
  const top = await p.evaluate(() => {
    const bd = window.teachly.board, ins = bd.instruments;
    ins.toggle('ruler');
    const r = ins.list[0];
    const r0 = bd.el.getBoundingClientRect();
    [r.x, r.y] = bd.toWorld(150, 430);
    bd.invalidate('overlay');
    const [sx, sy] = bd.toScreen(r.x, r.y);
    return [sx + r0.left, sy + r0.top];
  });
  await wait(600);
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' }));
  await stroke(Array.from({ length: 40 }, (_, i) => [top[0] + 30 + i * 12, top[1] - 6 + (i % 2 ? -4 : 3)]), 5);
  await wait(800);
  await p.evaluate(() => { window.teachly.board.instruments.list.length = 0; window.teachly.board.invalidate('overlay'); });

  // protractor and compass (≈7 s)
  await cap(7, 'Protractor aur compass bhi hai 📐');
  await p.evaluate(() => {
    const bd = window.teachly.board, ins = bd.instruments;
    ins.toggle('protractor');
    const pr = ins.list.find((x) => x.kind === 'protractor');
    [pr.x, pr.y] = bd.toWorld(560, 330);
    pr.needle = Math.PI / 3;
    bd.invalidate('overlay');
  });
  await wait(2000);
  await p.evaluate(() => { const bd = window.teachly.board; bd.instruments.list.length = 0; bd.invalidate('overlay'); window.__teachly.store.setTool({ tool: 'compass' }); });
  await wait(300);
  await stroke([[880, 400], [940, 400]], 12);
  await wait(200);
  await stroke(arc(880, 400, 60, 60, 0, Math.PI * 2, 48), 14);
  await wait(900);

  // 7. classroom tools (≈5 s)
  await cap(8, 'Class ke liye timer aur poll ⏱️');
  await p.evaluate(() => window.vact('timer'));
  await wait(500);
  await p.evaluate(() => window.vact('poll'));
  await wait(400);
  await p.evaluate(() => { const t = document.querySelectorAll('.qtimer'); if (t[0]) Object.assign(t[0].style, { left: '520px', top: '90px' }); if (t[1]) Object.assign(t[1].style, { left: '760px', top: '90px' }); });
  await wait(2600);
  await p.evaluate(() => document.querySelectorAll('.qtimer').forEach((e) => e.remove()));

  // 9. highlighter (≈4 s)
  await cap(9, 'Highlighter se important cheez chamkao ✨');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'pen', penStyle: 'highlighter', hlColor: '#fde047' }));
  await wait(400);
  await stroke([[246, 292], [420, 292]], 6);
  await wait(900);
  await p.evaluate(() => window.__teachly.store.setTool({ penStyle: 'pen' }));

  // 10. eraser (≈4 s)
  await cap(10, 'Galti ho gayi? Eraser hai na 😄');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'eraser' }));
  await wait(500);
  await stroke(Array.from({ length: 24 }, (_, i) => [250 + i * 6, 214 + (i % 2 ? -7 : 7)]), 12);
  await wait(900);

  // 11. select and move (≈5 s)
  await cap(11, 'Select karo aur kahin bhi khiskao 👆');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'select' }));
  await wait(500);
  // grab the circle by its line (an unfilled shape is picked up by its outline)
  await move(601, 145, 12);
  await p.mouse.down();
  for (let i = 1; i <= 30; i++) { await p.mouse.move(601 + i * 2, 145 + i * 5); await wait(14); }
  await p.mouse.up();
  await wait(900);

  // 12. undo / redo (≈4 s)
  await cap(12, 'Undo, redo: koi tension nahi 🔄');
  await tap('[data-act=undo]');
  await wait(800);
  await tap('[data-act=redo]');
  await wait(800);
  await p.evaluate(() => window.__teachly.store.clearSelection());

  // 13. laser (≈4 s)
  await cap(13, 'Laser se point karo, apne aap gayab 🔴');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'laser' }));
  await wait(300);
  await stroke(arc(310, 155, 95, 45, 0, Math.PI * 2, 40), 10);
  await wait(1600);

  // 14. tape (≈5 s)
  await cap(14, 'Answer chhupao tape se, tap karo toh dikhe 🙈');
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'tape' }));
  await wait(300);
  await stroke([[240, 292], [430, 292]], 8);
  await wait(900);
  await move(335, 292, 8);
  await p.mouse.down(); await wait(80); await p.mouse.up();
  await wait(1200);
  await p.mouse.down(); await wait(80); await p.mouse.up();
  await wait(600);

  // 15. spotlight (≈4 s)
  await cap(15, 'Spotlight: sabka dhyaan ek jagah 🔦');
  await p.evaluate(() => window.vact('spotlight'));
  await wait(2600);
  await tap('.spotlight .focus-close');
  await wait(300);

  // 16. screen cover (≈4 s)
  await cap(16, 'Screen cover: dheere dheere dikhao 🎭');
  await p.evaluate(() => window.vact('curtain'));
  await wait(2600);
  await tap('.curtain .focus-close');
  await wait(300);

  // 17. magnifier (≈4 s)
  await cap(17, 'Magnifier se zoom karke dikhao 🔍');
  await p.evaluate(() => window.vact('magnifier'));
  await wait(300);
  await p.evaluate(() => { const m = document.querySelector('.magnifier'); if (m) { m.style.left = '330px'; m.style.top = '40px'; } });
  await wait(2600);
  await tap('.magnifier [data-close]');
  await wait(300);

  // 18. calculator (≈5 s)
  await cap(18, 'Calculator bhi saath mein 🧮');
  await p.evaluate(() => window.vact('calc'));
  await wait(1000);
  for (const k of ['2', '5', '×', '4']) await tap(`.calc-k[data-k="${k}"]`);
  await tap('.calc-k[data-k="="]');
  await wait(1000);
  await tap('.panel.calc-panel .panel-head .icon-btn');
  await wait(300);

  // board colour and page style (≈4 s)
  await cap(19, 'Board ka rang aur page style badlo 🌿');
  await tap('[data-pop=menu]');
  await wait(600);
  await tap('[data-bg="#cdebd3"]');
  await wait(600);
  await tap('[data-pattern="grid"]');
  await wait(1200);
  await p.keyboard.press('Escape');
  await wait(400);

  // 8. save (≈4 s)
  await cap(20, 'PDF save karo, backup lo: data aapke paas 🔒');
  await tap('[data-pop=menu]');
  await wait(3000);
  await p.keyboard.press('Escape');
  await p.evaluate(() => window.vcapOff());
  await wait(400);

}, async (p) => {
  await p.evaluate(() => window.__teachly.store.setTool({ tool: 'select' }));
});
