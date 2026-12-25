// Files that cannot be opened (a PDF with a password, a damaged PDF, Word file or backup, a file that cannot be read): the
// teacher is told in plain words what to do, the lesson stays on the board at the same page, no empty notebook is left
// behind, and the next good file opens.
const { open, check, finish } = require('./lib.cjs');
const obj = (n, body) => `${n} 0 obj\n${body}\nendobj\n`;
const pdf = (trailer = '', extra = '') => `%PDF-1.4\n${obj(1, '<< /Type /Catalog /Pages 2 0 R >>')}${obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')}${obj(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] >>')}${extra}trailer\n<< /Root 1 0 R /Size 5 ${trailer} >>\n%%EOF\n`;
const hex = (c) => `<${c.repeat(64)}>`;
const locked = pdf(`/Encrypt 4 0 R /ID [${hex('a')} ${hex('a')}]`, obj(4, `<< /Filter /Standard /V 1 /R 2 /O ${hex('1')} /U ${hex('2')} /P -4 >>`));
(async () => {
  const { browser, page, errors } = await open({ serviceWorkers: 'block' });
  let said = '';
  page.on('dialog', (d) => { said = d.message(); void d.accept(); });
  await page.evaluate(() => { const { store } = window.__teachly; store.addPage(); store.addEls([{ id: 'keep', type: 'path', pts: [300, 300, 0.5, 500, 420, 0.5], color: '#ffffff', size: 4 }]); });
  await page.waitForTimeout(900);
  const give = async (name, body) => {
    said = '';
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.teachly.action('open'))]);
    await ch.setFiles({ name, mimeType: name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream', buffer: Buffer.from(body) });
    for (let i = 0; i < (name === 'good.pdf' ? 0 : 40) && !said; i++) { await page.waitForTimeout(100); said ||= await page.evaluate(() => document.querySelector('.toast')?.textContent ?? ''); }
    await page.evaluate(() => document.querySelector('.toasts')?.replaceChildren());
    return said;
  };
  // a file the device cannot read (picked from a cloud folder that went away)
  await page.evaluate(() => { const s = Blob.prototype.slice; Blob.prototype.slice = function (...a) { const r = s.apply(this, a); if (this.name === 'gone.pdf') r.arrayBuffer = () => Promise.reject(new DOMException('The requested file could not be read, typically due to permission problems', 'NotReadableError')); return r; }; });
  const plain = (t) => t.length > 20 && !/https?:|zip|structure|Root|undefined/.test(t);
  const CASES = [
    ['a PDF with a password', 'locked.pdf', locked, /has a password/],
    ['a damaged PDF', 'broken.pdf', '%PDF-1.4\nnothing here', /damaged or not complete/],
    ['an empty PDF', 'empty.pdf', '', /damaged or not complete/],
    ['a PDF that cannot be read', 'gone.pdf', pdf(), /could not be read. Save it on this device/],
    ['a damaged Word file', 'broken.docx', 'not a word file', /Word file could not be read/],
    ['a damaged backup', 'broken.pnbackup', '{"a":', /not a Physica Notes file/],
  ];
  for (const [what, name, body, want] of CASES) {
    const t = await give(name, body);
    check(`${what}: told in plain words`, want.test(t) && plain(t), t);
    const back = await page.waitForFunction(() => { const { store } = window.__teachly; return store.page.els.some((e) => e.id === 'keep') && store.index === 1; }, null, { timeout: 4000 }).catch(() => null);
    const list = await page.evaluate(async () => (await window.__teachly.library.listNotebooks(true)).map((m) => m.title));
    check(`${what}: the lesson is on the board again, no empty notebook is left`, !!back && !list.some((x) => /^(locked|broken|empty|gone)/.test(x)), list.join(', '));
  }
  check('no tab of theirs is left', await page.evaluate(() => document.querySelector('.nb-tabs').hidden));

  // a picture that cannot be opened (damaged, or HEIC): told, and the good one picked with it still comes in
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1500; const x = c.getContext('2d'); x.lineWidth = 40; x.strokeRect(300, 300, 2400, 900); return c.toDataURL().split(',')[1]; }), 'base64');
  const [pics] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => window.teachly.action('image'))]);
  await pics.setFiles([{ name: 'photo.heic', mimeType: 'image/heic', buffer: Buffer.from('ftypheic') }, { name: 'diagram.png', mimeType: 'image/png', buffer: png }]);
  await page.waitForFunction(() => window.__teachly.store.page.els.some((e) => e.type === 'image'), null, { timeout: 6000 }).catch(() => {});
  const told = await page.evaluate(() => document.querySelector('.toasts')?.textContent ?? '');
  check('a picture that cannot be opened: told, with its name', /photo\.heic: This picture could not be opened\. Save it as JPG or PNG/.test(told), told);
  // a big diagram without background is made smaller but stays see-through (it used to turn into a black box)
  const clear = await page.evaluate(async () => { const e = window.__teachly.store.page.els.find((x) => x.type === 'image'); if (!e) return 'no picture'; const i = new Image(); i.src = e.src; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const a = (u, v) => x.getImageData(Math.round(c.width * u), Math.round(c.height * v), 1, 1).data[3]; return `${c.width}x${c.height} middle ${a(0.5, 0.5)} line ${a(0.1, 0.5)}`; });
  check('the good one comes in, still see-through', clear === '2400x1200 middle 0 line 255', clear);
  await page.evaluate(() => { document.querySelector('.toasts')?.replaceChildren(); window.__teachly.store.undo(); });

  // My notebooks ▸ + ▸ Import files with several files, some of them bad: the good ones become notebooks, nothing empty stays
  await page.evaluate(() => window.teachly.action('library')); await page.waitForSelector('[data-lib=add]', { timeout: 6000 }); await page.waitForTimeout(500);
  await page.click('[data-lib=add]'); await page.waitForTimeout(500);
  const [many] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }), page.click('[data-lib=import]')]);
  await many.setFiles([{ name: 'locked.pdf', mimeType: 'application/pdf', buffer: Buffer.from(locked) }, { name: 'Chapter.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf()) }, { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') }, { name: 'Diagram.png', mimeType: 'image/png', buffer: png }, { name: 'broken.teachly', mimeType: 'application/octet-stream', buffer: Buffer.from('{"x"') }, { name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('ID3') }]);
  const names = async () => (await page.evaluate(async () => (await window.__teachly.library.listNotebooks(true)).map((m) => `${m.title} ${m.pages}`))).sort().join(', ');
  for (let i = 0; i < 60 && !/files are now notebooks/.test(await page.evaluate(() => document.querySelector('.toasts')?.textContent ?? '')); i++) await page.waitForTimeout(150);
  const said2 = await page.evaluate(() => [...document.querySelectorAll('.toasts > *')].map((t) => t.textContent).join(' | '));
  check('several files at once: the good ones become notebooks, nothing empty is left', /Chapter 1/.test(await names()) && /Diagram 1/.test(await names()) && !/locked|broken|song/.test(await names()), await names());
  check('and it says how it went', said2 === '2 files are now notebooks. Not opened: locked.pdf, broken.jpg, broken.teachly, song.mp3', said2);
  await page.click('[data-lib=close]'); await page.waitForTimeout(500);

  await give('good.pdf', pdf());
  const good = await page.waitForFunction(() => window.__teachly.store.page.els.some((e) => e.pdf), null, { timeout: 6000 }).catch(() => null);
  check('a good PDF opens right after them', !!good);
  const kept = await page.evaluate(() => new Promise((res) => { const q = indexedDB.open('teachly'); q.onsuccess = () => { const g = q.result.transaction('docs').objectStore('docs').getAll(); g.onsuccess = () => res(JSON.stringify(g.result).includes('"keep"')); }; }));
  check('the lesson that was open before is kept', kept);
  check('no errors', !errors.length, errors.join(' | '));
  await browser.close();
  finish();
})();
