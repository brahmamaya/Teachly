import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COVER_GROUPS, coverById, coverHTML, groupOfCover } from '../src/ui/covers';

const all = COVER_GROUPS.flatMap((g) => g.covers);

describe('notebook covers', () => {
  it('has 12 subjects of 15 pictures each, and nothing else', () => {
    expect(COVER_GROUPS.map((g) => g.name)).toEqual(['Physics', 'Chemistry', 'Maths', 'History', 'Geography', 'Social science', 'Drawing', 'Zoology', 'Botany', 'English', 'Computer', 'Economics']);
    expect(COVER_GROUPS.every((g) => g.covers.length === 15)).toBe(true);
    expect(new Set(all.map((c) => c.id)).size).toBe(180);
    expect(all.every((c) => c.url.endsWith(`${c.id}.svg`))).toBe(true);
  });

  it('pictures are self-contained: no text needing fonts, nothing from other sites', () => {
    for (const c of all) {
      const svg = readFileSync(`src/ui/coverart/${c.id}.svg`, 'utf8');
      expect(svg).toMatch(/viewBox="0 0 1600 1200"/);
      expect(svg).not.toMatch(/c2pa/);
      expect(svg).not.toMatch(/<text|<image|<script|<foreignObject|@import|url\(\s*['"]?http|href="http/);
    }
  });

  it('gives a notebook with an old cover the nearest new one', () => {
    expect(coverById('phy-05')?.id).toBe('physics_05');
    expect(coverById('soc-20')?.id).toBe('social_science_19');
    expect(coverById('eco-1')?.id).toBe('economics_01');
    expect(coverById('lotus')?.id).toBe('botany_21');
    expect(coverById('midnight')?.id).toBe('physics_29');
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
