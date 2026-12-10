import { icon } from './icons';
import { fadeOut } from './panel';

// "What's new": once after an update, a short card says what changed and WHERE it is now, so nothing seems to have
// moved without a word (people dislike a toolbar that changes behind their back). Shown once per NEWS.id; not on the
// very first open (the welcome does that job). Edit NEWS with each update that changes what a teacher sees.

export const NEWS = {
  id: '2026-12-10',
  items: [
    ['undo', 'Two-finger undo', 'Tap the board twice with two fingers to undo, three fingers to redo.'],
    ['pages', 'Pages: Outline and Search', 'In Pages, name a page (Outline) and search typed text and PDF text.'],
    ['notebook', 'Notebook tabs', 'Your recent notebooks sit as tabs at the top: one tap to switch.'],
    ['next', 'Page scrubber', 'Slide your finger on the page number (like 3 / 40) to run through pages.'],
    ['pages', 'Teacher templates', 'Menu ▸ Question / Solution, Formula sheet, Weekly test, Lesson plan.'],
    ['hide', 'Clean screen', 'Menu ▸ Clean screen hides the toolbar for the projector.'],
    ['settings', 'Your choice', 'Tabs, finger taps and animations can be turned off in Menu ▸ Settings.'],
  ] as [string, string, string][],
};

export function showNews(host: HTMLElement, done: () => void): void {
  const back = document.createElement('div');
  back.className = 'wn-back';
  back.innerHTML = `<div class="wn-card" role="dialog" aria-label="What's new">
    <h2>What's new</h2>
    <ul>${NEWS.items.map(([ic, h, p]) => `<li><i>${icon(ic, 20)}</i><div><b>${h}</b><span>${p}</span></div></li>`).join('')}</ul>
    <button class="btn primary wide" data-wn="ok">Got it</button></div>`;
  host.appendChild(back);
  const close = () => {
    fadeOut(back, 200);
    done();
  };
  back.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-wn=ok]') || e.target === back) close();
  });
}
