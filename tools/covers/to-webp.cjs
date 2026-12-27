// Turns the cover pictures src/ui/coverart/<id>.svg into <id>.webp (800 × 600) and deletes the SVGs.
// Why: the 120 SVG covers were 5 MB of the app; as WebP they are about 1.7 MB and still sharp, since a cover is
// shown at most ~170 px wide (≈ 450 device pixels on a phone; a tall cover's drawing ≈ 900 on a big laptop).
// Drawn by resvg (the covers are only paths, no text or filters) and saved by libwebp (sharp) at quality 70 with its
// best packing and smart colour sampling, so thin coloured lines stay crisp. No metadata or colour profile is written.
// Run after tools/covers/import_covers.py:
//   npm i -g @resvg/resvg-js sharp && NODE_PATH=$(npm root -g) node tools/covers/to-webp.cjs
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '../../src/ui/coverart'), W = 800, Q = 70;
(async () => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.svg'));
  let total = 0;
  for (const f of files) {
    const png = new Resvg(fs.readFileSync(path.join(DIR, f)), { fitTo: { mode: 'width', value: W } }).render().asPng();
    const bytes = await sharp(png).webp({ quality: Q, effort: 6, smartSubsample: true }).toBuffer();
    fs.writeFileSync(path.join(DIR, f.replace(/\.svg$/, '.webp')), bytes);
    fs.unlinkSync(path.join(DIR, f));
    total += bytes.length;
  }
  console.log(`${files.length} covers -> WebP, ${(total / 1048576).toFixed(2)} MB`);
})();
