// Split screen (owner, 2026-12-07): two notebooks side by side, one toolbar for both.
// 1. Opening it from the menu shows a second side with its own (different) notebook.
// 2. A pen chosen on the toolbar writes on the second side once it is touched; the toolbar's undo then undoes only there.
// 3. The page label shows the side in use. 4. Dragging the divider changes the shares only on release (snapping to a third).
// 5. Closing keeps the first side as it was; the split comes back after a reload.
const { chromium } = require('playwright');
const { check, finish } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForTimeout(1700);
  await page.evaluate(() => {
    const { store } = window.__teachly;
    store.setTool({ tool: 'pen', penStyle: 'pen', color: '#ff0000', size: 3 });
    store.setSettings({ penOnly: false });
    window.teachly.action('split');
  });
  await page.waitForSelector('.split.ready', { timeout: 8000 });
  await page.waitForTimeout(900);
  const frame = page.frames().find((f) => f.url().includes('pane=b'));
  check('the second side opens', !!frame);
  // a new second side asks what goes there; "Open a PDF" opens the file picker and the PDF fills this side's notebook
  await frame.waitForSelector('.pane-start [data-ps=open-pdf]', { timeout: 5000 });
  const pdfBytes = await page.evaluate(async () => {
    const m = await import('/src/io/pdfvector.ts');
    const { store } = window.__teachly;
    store.addPage();
    const r = await m.makePdf(store.doc.pages.slice(0, 2), 1);
    store.undo();
    return [...new Uint8Array(await r.blob.arrayBuffer())];
  });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), frame.click('.pane-start [data-ps=open-pdf]')]);
  await chooser.setFiles({ name: 'Solutions.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfBytes) });
  await page.waitForTimeout(2500);
  const solved = await frame.evaluate(() => { const s = window.__teachly.store; return { t: s.doc.title, n: s.doc.pages.length, pdf: s.doc.pages.every((p) => p.els[0]?.pdf) }; });
  check('"Open a PDF" on the new side opens the PDF there, in that side\'s own notebook', solved.t === 'Solutions' && solved.n === 2 && solved.pdf, JSON.stringify(solved));
  const nb = await page.evaluate(async () => (await window.__teachly.library.listNotebooks()).length);
  // "Open file" with a PDF picked (an iPad shows every file there) opens it as a PDF, not an error
  const [ch2] = await Promise.all([page.waitForEvent('filechooser'), frame.evaluate(() => window.teachly.action('open'))]);
  await ch2.setFiles({ name: 'Paper.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdfBytes) });
  await page.waitForTimeout(2500);
  const viaOpen = await frame.evaluate(() => window.__teachly.store.doc.title);
  check('a PDF picked in "Open file" opens as a PDF (no "JSON Parse error")', viaOpen === 'Paper', viaOpen);
  const nb2 = await page.evaluate(async () => (await window.__teachly.library.listNotebooks()).length);
  check('the side keeps no empty notebook behind (the new side took the first PDF itself)', nb2 === nb + 1, `${nb} -> ${nb2}`);
  const ids = await page.evaluate(() => [window.__teachly.store.doc.id, document.querySelector('.split iframe').contentWindow.__teachly.store.doc.id]);
  check('the second side has its own notebook', ids[0] && ids[1] && ids[0] !== ids[1], ids.join(' / '));
  const box = await page.locator('.split-pane').boundingBox();
  check('half and half to start', Math.abs(box.x - 683) < 4 && Math.abs(box.width - 683) < 4, JSON.stringify(box));
  const penB = await frame.evaluate(() => window.__teachly.store.tool.color);
  check('the pen chosen on the toolbar is the second side\'s pen too', penB === '#ff0000', penB);

  // write on the second side
  const nA0 = await page.evaluate(() => window.__teachly.store.page.els.length);
  const [nB0, pB0] = await frame.evaluate(() => [window.__teachly.store.page.els.length, window.__teachly.store.doc.pages.length]);
  await page.evaluate(() => window.__teachly.store.setTool({ color: '#0000ff' }));
  await page.mouse.move(900, 300);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(900 + i * 12, 300 + (i % 2) * 14);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => {
    const B = document.querySelector('.split iframe').contentWindow.__teachly.store;
    const xs = (B.page.els.at(-1)?.pts ?? []).filter((_, i) => i % 3 === 0);
    return { a: window.__teachly.store.page.els.length, b: B.page.els.length, col: B.page.els.at(-1)?.color, focus: document.getElementById('app').dataset.splitFocus, span: Math.max(...xs) - Math.min(...xs) };
  });
  // 120 screen px drawn (a few hundred page units at most); with the bug a point jumped by the frame's place (~1700)
  check('the line on the second side is as long as it was drawn (no jump by the frame\'s place)', after.span > 60 && after.span < 600, `${after.span}`);
  check('writing on the second side adds the stroke there only, in the colour just chosen', after.b === nB0 + 1 && after.a === nA0 && after.col === '#0000ff', JSON.stringify(after));
  check('the second side is the side in use', after.focus === 'b');
  // a tablet's browser inside a frame may give the extra samples' times from another start, or none (iPad: the
  // second side's writing came out as straight bits with corners). Every sample must still be used.
  await frame.evaluate(() => {
    const orig = PointerEvent.prototype.getCoalescedEvents;
    PointerEvent.prototype.getCoalescedEvents = function () {
      return orig.call(this).map((c) => ({ clientX: c.clientX, clientY: c.clientY, pressure: c.pressure, pointerType: c.pointerType, timeStamp: 0 }));
    };
    window.__restoreCo = () => (PointerEvent.prototype.getCoalescedEvents = orig);
  });
  const nB1 = await frame.evaluate(() => window.__teachly.store.page.els.length);
  await page.mouse.move(900, 450);
  await page.mouse.down();
  for (let i = 1; i <= 30; i++) await page.mouse.move(900 + i * 6, 450 + Math.round(Math.sin(i / 3) * 30));
  await page.mouse.up();
  await page.waitForTimeout(300);
  const pts = await frame.evaluate(() => { window.__restoreCo(); const s = window.__teachly.store; return s.page.els.at(-1).pts.length / 3; });
  check('with odd sample times inside the frame every sample is still used (smooth writing)', pts >= 28, `${pts} points for 31 moves`);
  await frame.evaluate((n) => { const s = window.__teachly.store; while (s.page.els.length > n) s.undo(); }, nB1);
  // the eraser's "slide to clear" clears the page of the side in use (here the second side), not the first side
  await page.locator('.toolbars [data-tool=eraser]').first().click();
  await page.waitForTimeout(150);
  if (!(await page.locator('[data-sclear]').count())) await page.locator('.toolbars [data-tool=eraser]').first().click();
  await page.waitForSelector('[data-sclear]', { timeout: 3000 });
  await page.evaluate(() => { const r = document.querySelector('[data-sclear]'); r.value = '100'; r.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(300);
  const cl = await page.evaluate(() => [window.__teachly.store.page.els.length, document.querySelector('.split iframe').contentWindow.__teachly.store.page.els.filter((e) => !e.locked).length]);
  check('slide to clear clears the second side\'s page only', cl[0] === nA0 && cl[1] === 0, JSON.stringify(cl));
  await frame.evaluate(() => window.__teachly.store.undo());
  await page.evaluate(() => window.__teachly.store.setTool({ tool: 'pen' }));
  // a second page on B, shown by the toolbar's label
  await frame.evaluate(() => window.__teachly.store.addPage?.());
  await page.waitForTimeout(200);
  const label = await page.locator('.toolbars .page-label').first().textContent();
  const bPages = await frame.evaluate(() => `${window.__teachly.store.index + 1} / ${window.__teachly.store.doc.pages.length}`);
  check('the page label shows the second side\'s page', label === bPages, `${label} vs ${bPages}`);
  await page.locator('.toolbars [data-act=prev]').first().click();
  await page.waitForTimeout(250);
  const bi = await frame.evaluate(() => window.__teachly.store.index);
  check('the toolbar\'s page buttons move the second side', bi === 0, String(bi));
  // undo from the toolbar
  await page.locator('.toolbars [data-act=undo]').first().click();
  await page.waitForTimeout(300);
  const und = await page.evaluate(() => [window.__teachly.store.page.els.length, document.querySelector('.split iframe').contentWindow.__teachly.store.doc.pages.length]);
  check('undo on the toolbar acts on the second side only', und[0] === nA0 && und[1] === pB0, JSON.stringify(und));

  // touching the first side makes it the side in use again
  await page.mouse.move(300, 300);
  await page.mouse.down();
  await page.mouse.move(360, 320);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const fa = await page.evaluate(() => [document.getElementById('app').dataset.splitFocus, window.__teachly.store.page.els.length]);
  check('touching the first side writes there and makes it the side in use', fa[0] === 'a' && fa[1] === nA0 + 1, JSON.stringify(fa));

  // divider drag: nothing changes size until release, then it settles on a third
  const d = await page.locator('.split-div').boundingBox();
  const cx = d.x + d.width / 2;
  await page.mouse.move(cx, 500);
  await page.mouse.down();
  await page.mouse.move(cx - 120, 500, { steps: 4 });
  await page.mouse.move(1366 / 3 + 10, 500, { steps: 4 });
  const mid = await page.locator('.split-pane').boundingBox();
  const tip = await page.locator('.sd-tip').textContent();
  check('while dragging the sides keep their size (only the divider moves)', Math.abs(mid.width - box.width) < 2, `${mid.width}`);
  check('the shares are shown while dragging', tip === '33 : 67', tip);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const end = await page.locator('.split-pane').boundingBox();
  check('on release the divider settles on a third', Math.abs(end.width - (1366 * 2) / 3) < 4, `${end.width}`);
  const boardW = await page.evaluate(() => document.getElementById('board').getBoundingClientRect().width);
  check('the first side gets the rest', Math.abs(boardW - 1366 / 3) < 4, `${boardW}`);

  // the split comes back after a reload, with the same shares
  await frame.evaluate(() => window.__teachly.autosave.saveNow());
  await page.reload();
  await page.waitForSelector('.split.ready', { timeout: 8000 });
  await page.waitForTimeout(800);
  const again = await page.evaluate(() => [document.querySelector('.split iframe').contentWindow.__teachly.store.doc.id, getComputedStyle(document.getElementById('app')).getPropertyValue('--sa')]);
  check('after a reload the split is back with the same notebook', again[0] === ids[1], again.join(' '));
  // close
  await page.locator('[data-split=close]').click();
  await page.waitForTimeout(500);
  const closed = await page.evaluate(() => [!!document.querySelector('.split'), document.getElementById('board').getBoundingClientRect().width, document.getElementById('app').classList.contains('split-on')]);
  check('closing gives the whole screen back to the first side', !closed[0] && closed[1] === 1366 && !closed[2], JSON.stringify(closed));
  await page.evaluate(() => localStorage.removeItem('teachly.split'));
  check('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  finish();
})();
