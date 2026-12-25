import { icon } from './icons';
import { fadeOut } from './panel';

// "What's new": once after an update, a short card says what changed and WHERE it is now, so nothing seems to have
// moved without a word (people dislike a toolbar that changes behind their back). Shown once per NEWS.id; not on the
// very first open (the welcome does that job). Edit NEWS with each update that changes what a teacher sees.

export const NEWS = {
  id: '2026-12-24',
  items: [
    ['save', 'Backup keeps your PDFs too', 'Make a new one now: Menu ▸ Backup all. A file made before today holds your writing, but not the PDFs opened in your notebooks.'],
    ['calc', 'Equations', 'Insert ▸ Equation: write it as it looks on paper, no code needed.'],
    ['graph', 'Graphs', 'Tools ▸ Graph: every kind of graph, with real powers and fractions in the box.'],
    ['timer', 'Timer and Scoreboard', 'Tools ▸ Timer, Tools ▸ Scoreboard: a new look, made for the big board.'],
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
