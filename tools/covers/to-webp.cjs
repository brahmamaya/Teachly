// Turns the cover pictures src/ui/coverart/<id>.svg into <id>.webp (800 × 600, quality 0.8) and deletes the SVGs.
// Why: the 120 SVG covers were 5 MB of the app; as WebP they are about 2 MB and still sharp, since a cover is shown
// at most ~170 px wide (≈ 450 device pixels on a phone). Drawn by Chromium, so the picture is exactly the SVG's.
// Run after tools/covers/import_covers.py:  NODE_PATH=$(npm root -g) node tools/covers/to-webp.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '../../src/ui/coverart'), W = 800, Q = 0.8;
(async () => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.svg'));
  const b = await chromium.launch();
  const p = await b.newPage();
  let total = 0;
  for (const f of files) {
    const svg = fs.readFileSync(path.join(DIR, f), 'utf8');
    const bytes = await p.evaluate(async ({ svg, W, Q }) => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
      await img.decode();
      const c = document.createElement('canvas');
      c.width = W;
      c.height = Math.round((W * img.naturalHeight) / img.naturalWidth);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', Q));
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, { svg, W, Q });
    fs.writeFileSync(path.join(DIR, f.replace(/\.svg$/, '.webp')), Buffer.from(bytes));
    fs.unlinkSync(path.join(DIR, f));
    total += bytes.length;
  }
  await b.close();
  console.log(`${files.length} covers -> WebP, ${(total / 1048576).toFixed(2)} MB`);
})();
