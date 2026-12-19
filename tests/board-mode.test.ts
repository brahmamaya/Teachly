import { describe, expect, it } from 'vitest';
import { liteFrom } from '../src/board';

// Which devices get board mode (lighter drawing, see liteDevice() in src/board.ts).
const base = { cores: 8, memory: 8, touch: 10, fine: false, hover: false, minScreen: 1080 };
const androidUa = 'Mozilla/5.0 (Linux; Android 13; Board) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const desktopUa = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

describe('board mode', () => {
  it('a big Android panel is a board', () => expect(liteFrom({ ...base, ua: androidUa })).toBe(true));
  it('a big Android panel whose Chrome asks for desktop sites (no "Android" in its name) is still a board', () =>
    expect(liteFrom({ ...base, ua: desktopUa })).toBe(true));
  it('a computer with a mouse or trackpad is not, even with a touch screen', () => {
    expect(liteFrom({ ...base, ua: desktopUa, touch: 0, fine: true, hover: true })).toBe(false);
    expect(liteFrom({ ...base, ua: desktopUa, fine: true, hover: true })).toBe(false);
  });
  it('an automated test browser keeps the old rule (it chooses board mode itself)', () =>
    expect(liteFrom({ ...base, ua: desktopUa, robot: true })).toBe(false));
  it('a phone is not (small screen)', () => expect(liteFrom({ ...base, ua: androidUa, minScreen: 412 })).toBe(false));
  it('an iPad never is', () => expect(liteFrom({ ...base, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15', cores: 4 })).toBe(false));
  it('a device with few cores or little memory is', () => {
    expect(liteFrom({ ...base, ua: desktopUa, touch: 0, fine: true, hover: true, cores: 4 })).toBe(true);
    expect(liteFrom({ ...base, ua: desktopUa, touch: 0, fine: true, hover: true, memory: 2 })).toBe(true);
  });
});
