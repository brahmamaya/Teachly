import { icon } from './icons';
import { fadeOut } from './panel';

// "What's new": once after an update, a short card says what changed and WHERE it is now, so nothing seems to have
// moved without a word (people dislike a toolbar that changes behind their back). Shown once per NEWS.id; not on the
// very first open (the welcome does that job). Edit NEWS with each update that changes what a teacher sees.

export const NEWS = {
  id: '2026-12-11',
  items: [
    ['text', 'Zoom writing', 'Tools ▸ Zoom writing: write big in a strip, it lands small on the page.'],
    ['star', 'My elements', 'Select a drawing ▸ Keep. Insert (+) ▸ My elements puts it on any page.'],
    ['link', 'Page links', 'Select anything ▸ Link: a button on it opens another page.'],
    ['prev', 'Back to page', 'After a jump, the green button above the page number takes you back.'],
    ['palette', 'Colour picker', 'Pen ▸ rainbow ▸ dropper: take a colour from the page or a PDF.'],
    ['notebook', 'Continue where you left off', 'Notebooks opens with your last page on top; sort by Recent or A–Z.'],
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
