import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COVER_GROUPS, coverById, coverHTML, groupOfCover } from '../src/ui/covers';

const all = COVER_GROUPS.flatMap((g) => g.covers);

describe('notebook covers', () => {
  it('has 12 subjects of 10 pictures each, and nothing else', () => {
    expect(COVER_GROUPS.map((g) => g.name)).toEqual(['Physics', 'Chemistry', 'Maths', 'History', 'Geography', 'Social science', 'Drawing', 'Zoology', 'Botany', 'English', 'Computer', 'Economics']);
    expect(COVER_GROUPS.every((g) => g.covers.length === 10)).toBe(true);
    expect(new Set(all.map((c) => c.id)).size).toBe(120);
    expect(all.every((c) => c.url.endsWith(`${c.id}.webp`))).toBe(true);
  });

  it('pictures are small 800 × 600 WebP files with no hidden data (made by tools/covers/to-webp.cjs)', () => {
    let total = 0;
    for (const c of all) {
      const b = readFileSync(`src/ui/coverart/${c.id}.webp`, 'latin1'); // one character per byte
      const u14 = (at: number) => (b.charCodeAt(at) | (b.charCodeAt(at + 1) << 8)) & 0x3fff;
      expect(b.slice(0, 4) + b.slice(8, 12)).toBe('RIFFWEBP');
      // simple lossy file: one picture chunk only, so no EXIF / XMP / colour profile can be inside
      expect(b.slice(12, 16)).toBe('VP8 ');
      expect(20 + b.charCodeAt(16) + (b.charCodeAt(17) << 8) + (b.charCodeAt(18) << 16)).toBeGreaterThanOrEqual(b.length - 1);
      expect([u14(26), u14(28)]).toEqual([800, 600]);
      expect(b.includes('c2pa')).toBe(false);
      total += b.length;
    }
    expect(total).toBeLessThan(1.8 * 1024 * 1024);
  });

  it('gives a notebook with an old cover the nearest new one', () => {
    expect(coverById('phy-05')?.id).toBe('physics_03');
    expect(coverById('soc-20')?.id).toBe('social_science_19');
    expect(coverById('eco-1')?.id).toBe('economics_01');
    expect(coverById('lotus')?.id).toBe('botany_21');
    expect(coverById('midnight')?.id).toBe('physics_27');
    expect(coverById('physics_02')?.id).toBe('physics_01');
    expect(coverById('magnet')?.id).toBe('physics_19');
    expect(coverById('something-unknown')?.id).toBe('physics_01');
    expect(coverById('')).toBeUndefined();
    expect(coverById(undefined)).toBeUndefined();
    expect(groupOfCover('his-03')).toBe('his');
    expect(groupOfCover('')).toBe('phy');
  });

  it('writes the name safely', () => {
    const html = coverHTML(coverById('physics_01')!, '<b>"Class 9" & more</b>', false);
    expect(html).toContain('&lt;b&gt;&quot;Class 9&quot; &amp; more&lt;/b&gt;');
    expect(html).toContain('data-o="l"');
  });
});
