import { uid } from '../geometry';
import { saveNotebook } from '../io/library';
import { newPage, store } from '../store';
import type { BgPattern, Doc, Page, TextEl } from '../types';

// A sample notebook for a new teacher: four pages that show the templates with a little physics on them, so the
// library is not empty and the tools can be tried on something real. Made once, after the welcome; it is an ordinary
// notebook (write on it, or move it to the trash).

const INK = '#f8fafc';

/** A text box (wide enough for its longest line; one line per \n). */
function text(x: number, y: number, t: string, size = 30, color = INK, bold = false): TextEl {
  const lines = t.split('\n');
  const w = Math.max(...lines.map((l) => l.length)) * size * 0.58 + 20;
  return { id: uid(), type: 'text', x, y, w, h: lines.length * size * 1.3, rot: 0, text: t, color, fontSize: size, bold, bg: null };
}

function page(pattern: BgPattern, els: TextEl[], tag?: string): Page {
  const p = newPage('#000000', pattern);
  p.els = els;
  if (tag) p.tag = tag;
  return p;
}

/** The sample notebook (not opened; it waits in Notebooks). */
export async function addSampleNotebook(): Promise<void> {
  if (store.settings.sampleMade) return;
  store.setSettings({ sampleMade: true });
  const doc: Doc = {
    version: 1,
    id: uid(),
    title: 'Sample: try me',
    // a fixed 16:9 page, so the writing sits in the template's boxes on every screen
    shape: 9 / 16,
    pages: [
      page('lesson', [
        text(116, 92, "Newton's laws of motion", 24),
        text(630, 92, '9', 24),
        text(1140, 92, 'Monday', 24),
        text(60, 222, 'Know the three laws\nUse F = ma', 26),
        text(573, 222, 'Push a book: why\ndoes it stop?', 26),
        text(1087, 222, 'Inertia, force,\nacceleration', 26),
        text(60, 577, '2 sums from the\nQuestion page', 26),
        text(573, 577, 'Exercise 5.1, Q 1-4', 26),
        text(1087, 577, 'Write here after\nthe class', 26, '#94a3b8'),
      ], 'Lesson plan'),
      page('qsol', [
        text(50, 110, 'A force of 10 N acts on\na 2 kg ball. Find its\nacceleration.', 32),
        text(705, 110, 'F = ma', 34, '#5eead4', true),
        text(705, 170, 'a = F / m = 10 N / 2 kg', 34),
        text(705, 230, 'a = 5 m/s²', 34, '#fcd34d', true),
        text(705, 330, 'Try it: write the next sum here with the pen.', 24, '#94a3b8'),
      ], 'Question and solution'),
      page('formula', [
        text(750, 27, 'Motion', 24),
        ...[
          ['v = u + at', 'Velocity'],
          ['s = ut + ½at²', 'Distance'],
          ['v² = u² + 2as', 'No time'],
          ['F = ma', 'Force'],
          ['p = mv', 'Momentum'],
          ['W = Fs cos θ', 'Work'],
        ].map(([f, name], i) => {
          const bw = (1600 - 80 - 40) / 3, bh = (900 - 40 - 112 - 40) / 3;
          const x = 40 + (i % 3) * (bw + 20), y = 112 + Math.floor(i / 3) * (bh + 20);
          return [text(x + 30, y + 6, name, 20, '#94a3b8'), text(x + 30, y + 80, f, 40)];
        }).flat(),
      ], 'Formula sheet'),
      page('test', [
        text(495, 92, '9', 22),
        text(120, 218, "State Newton's first law of motion.", 28),
        text(120, 306, 'A 5 kg box speeds up at 2 m/s². Find the force on it.', 28),
        text(50, 218, '1', 28, '#f9a8d4', true),
        text(50, 306, '2', 28, '#f9a8d4', true),
      ], 'Weekly test'),
    ],
  };
  try {
    await saveNotebook(doc);
  } catch {
    store.setSettings({ sampleMade: false });
  }
}
