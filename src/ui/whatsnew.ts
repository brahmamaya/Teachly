import { icon } from './icons';
import { fadeOut } from './panel';

// "What's new": once after an update, a short card says what changed and WHERE it is now, so nothing seems to have
// moved without a word (people dislike a toolbar that changes behind their back). Shown once per NEWS.id; not on the
// very first open (the welcome does that job). Edit NEWS with each update that changes what a teacher sees.

export const NEWS = {
  id: '2026-12-13',
  items: [
    ['atom', 'Physics, Chemistry and Maths: Classes 8 to 12', 'Menu ▸ Subject shapes: ready diagrams for every chapter, from lab apparatus and molecules to circuits and graphs.'],
    ['calc', 'Equations', 'Insert ▸ Equation: type a formula (LaTeX) or tap the keys; it is sharp on any board and in PDFs.'],
    ['pages', 'Scroll through pages', 'Mouse wheel, or a finger swept up or down with Stylus only: next or previous page.'],
    ['fullscreen', 'Class screen', 'Laptop + projector: Menu ▸ Class screen. The class sees only the page, you keep the tools.'],
    ['pen', 'Fading ink', 'Tools ▸ Fading ink: write, and it fades away by itself after a few seconds.'],
    ['download', 'Small PDF for WhatsApp', 'Save PDF ▸ Small file: pictures and scanned pages made light to send.'],
    ['atom', 'Maths shapes', 'Menu ▸ Subject shapes: axes, triangles, circles, solids, conics, vectors and more.'],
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
    fadeOut(back, 220);
    done();
  };
  back.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-wn=ok]') || e.target === back) close();
  });
}
