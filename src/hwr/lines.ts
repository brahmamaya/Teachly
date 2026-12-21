/** Handwriting to text, step 1: which strokes make one written line, and each line drawn as the reader wants it.
 *  Pure (no DOM) except drawLine, so the grouping is tested without a browser. */

/** A written stroke: x, y, pressure, x, y, pressure … in board units (as PathEl.pts). */
export type Pts = ArrayLike<number>;

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** The box around one stroke (pen width not counted). */
export function strokeBox(p: Pts): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < p.length; i += 3) {
    const x = p[i], y = p[i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}

export interface InkLine { idx: number[]; box: Box }

/** Puts strokes into written lines, top to bottom. A stroke joins the line whose middle is nearest its own middle (within
 *  ~0.8 of a usual letter's height); dots and short dashes (i-dots, full stops) go to the nearest line. */
export function splitLines(strokes: Pts[]): { lines: InkLine[]; unit: number } {
  const boxes = strokes.map(strokeBox);
  const hs = boxes.map((b) => b.y1 - b.y0);
  const unit = Math.max(median(hs.filter((h) => h > 0)), 1e-6);
  const small = (b: Box) => b.y1 - b.y0 < unit * 0.45 && b.x1 - b.x0 < unit * 1.2;
  // how far apart two lines are: measured by the tall letters (capitals, digits, the bar of a T sits a capital's height up)
  const sorted = hs.filter((h) => h > 0).sort((a, b) => a - b);
  const tall = Math.max(sorted[Math.floor(sorted.length * 0.85)] ?? unit, unit);
  const order = boxes.map((_, i) => i).filter((i) => !small(boxes[i])).sort((a, b) => (boxes[a].y0 + boxes[a].y1) - (boxes[b].y0 + boxes[b].y1));
  const lines: { idx: number[]; mids: number[] }[] = [];
  for (const i of order) {
    const m = (boxes[i].y0 + boxes[i].y1) / 2;
    let best = -1, bd = Infinity;
    lines.forEach((l, k) => {
      const d = Math.abs(median(l.mids) - m);
      if (d < bd) { bd = d; best = k; }
    });
    if (best >= 0 && bd < tall * 0.8) { lines[best].idx.push(i); lines[best].mids.push(m); }
    else lines.push({ idx: [i], mids: [m] });
  }
  // small marks: to the line whose box is nearest (an i-dot sits above, a full stop on the line)
  const out = lines.map((l) => ({ idx: l.idx, box: unionBox(l.idx.map((i) => boxes[i])) }));
  for (let i = 0; i < boxes.length; i++) {
    if (!small(boxes[i])) continue;
    if (!out.length) { out.push({ idx: [i], box: boxes[i] }); continue; }
    const m = (boxes[i].y0 + boxes[i].y1) / 2;
    let best = 0, bd = Infinity;
    out.forEach((l, k) => {
      const d = m < l.box.y0 ? l.box.y0 - m : m > l.box.y1 ? (m - l.box.y1) * 1.6 : 0; // below a line counts more (a dot belongs above)
      if (d < bd) { bd = d; best = k; }
    });
    if (bd > unit * 1.5) out.push({ idx: [i], box: boxes[i] });
    else { out[best].idx.push(i); out[best].box = unionBox([out[best].box, boxes[i]]); }
  }
  out.sort((a, b) => a.box.y0 - b.box.y0);
  for (const l of out) l.idx.sort((a, b) => a - b);
  return { lines: out, unit };
}

export function unionBox(bs: Box[]): Box {
  return bs.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
}

/** Draws a line of strokes the way the reader was trained: ink cut to its box, scaled to 28 px high in a 32 px strip,
 *  even strokes ~2.25 px wide, white on black, drawn at 4x and averaged down. Returns 32 rows × W columns (W % 4 = 0). */
export function drawLine(strokes: Pts[], box: Box, unit: number): { data: Float32Array; w: number } {
  const h = Math.max(box.y1 - box.y0, unit * 0.9);
  const k = 112 / h;
  const oy = 8 + (112 - (box.y1 - box.y0) * k) / 2;
  const W4 = Math.ceil(((box.x1 - box.x0) * k + 16) / 16) * 16;
  // drawn on the page (an OffscreenCanvas where there is one); the worker only gets the pixels
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W4, 128) : Object.assign(document.createElement('canvas'), { width: W4, height: 128 });
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W4, 128);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 9;
  g.lineCap = g.lineJoin = 'round';
  for (const p of strokes) {
    g.beginPath();
    const X = (i: number) => 8 + (p[i] - box.x0) * k, Y = (i: number) => oy + (p[i + 1] - box.y0) * k;
    if (p.length < 6) { g.arc(X(0), Y(0), 4.5, 0, Math.PI * 2); g.fill(); continue; }
    g.moveTo(X(0), Y(0));
    for (let i = 3; i + 1 < p.length; i += 3) g.lineTo(X(i), Y(i));
    g.stroke();
  }
  const px = g.getImageData(0, 0, W4, 128).data;
  const w = W4 / 4, out = new Float32Array(32 * w);
  let max = 0;
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) s += px[((y * 4 + dy) * W4 + x * 4 + dx) * 4];
      const v = s / 16;
      out[y * w + x] = v;
      if (v > max) max = v;
    }
  if (max > 0) for (let i = 0; i < out.length; i++) out[i] /= max;
  return { data: out, w };
}
