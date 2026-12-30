import { askPdfPlace } from './pdfrange';
import { colorWheelSvg, EXTRA_COLORS, PEN_DEFS, penSvg } from './pentray';
import { Board, inputIdleFor, liteDevice, type Tool } from '../board';
import { bbox, regroup, resizeEl, similarity, transformEl, translateEl, uid, unionRects } from '../geometry';
import {
  copySelection,
  clipboardCount,
  hasClipboard,
  onClipboardChange,
  exportPdf,
  exportPng,
  exportScreenshot,
  bringPdfBack,
  importPdf,
  importImagePage,
  insertImages,
  openFile,
  whyNot,
  pasteElements,
  pickFiles,
} from '../io/files';
import { drawPathEl, isDarkColor, measureText } from '../renderer';
import { nameControls, syncToolbarState } from './a11y';
import { NotebookTabs } from './tabs';
import { barEdges, wireScrubber } from './scrubber';
import { wireLinkChips } from './pagelinks';
import { NEWS, showNews } from './whatsnew';
import { openCrop } from './cropper';
import { fastInkOn, hasFastInk } from '../io/fastink';
import { SubjectPanel } from './subjectpanel';
import { blockInfo, loneBlockOf, nearest, seat, surfaces } from '../subjects/snap';
import { chapterById } from '../subjects/catalog';
import { newPage, readableInk, SIMPLE_HIDDEN, store, type ToolState } from '../store';
import { saveNow, startAutosave } from '../io/autosave';
import { deleteNotebook, listNotebooks, loadLastNotebook, loadNotebook, newNotebook, takeNotes } from '../io/library';
import { restorePlace, restoreTools, trackSession } from '../io/session';
import { startHousekeeping } from '../io/housekeeping';
import { EraserTool } from '../tools/eraser';
import { FillTool } from '../tools/fill';
import { LaserTool } from '../tools/laser';
import { TapeTool } from '../tools/tape';
import { makeTable, resizeTable, TableEditor } from '../tools/table';
import { applyTheme, previewColors, TABLE_THEMES } from '../tools/tablethemes';
import { CompassTool, ShapeTool } from '../tools/misc';
import { PenTool } from '../tools/pen';
import { SelectTool } from '../tools/select';
import { TextEditor, TextTool } from '../tools/text';
import type { PenKind } from '../types';
import type { BgPattern, Doc, El, PathEl, ShapeKind, TableEl, TextEl, ToolId } from '../types';
import { closeSpotlight, toggleCurtain, toggleSpotlight } from '../widgets/focus';
import { openPoll } from '../widgets/poll';
import { openTimer } from '../widgets/timer';
import { isRecording, onRecordingChange, RECORDING_ON, recoverRecordings, toggleRecording } from '../widgets/recorder';
import { openCalculator, openPicker, openScoreboard } from '../widgets/classroom';
import { openGraph } from '../graph/window';
import { closeMagnifier, toggleMagnifier } from '../widgets/magnifier';
import { icon } from './icons';
import { installApp, isAppleTouch, isInstalled, shareApp } from './install';
import { Library, notStored, saveNotebookDialog } from './library';
import { PagesGrid } from './pagegrid';
import { SaveBadge } from './savebadge';
import { PAGE_DRAG, PagesPanel } from './pages';
import { calmMotion, esc, fadeOut, liquidWindows, toast, trackTaps } from './panel';
import { showLegal } from './legal';
import { Split } from './split';
import { IS_PANE, splitHost } from '../pane';
import { computeUiScale, inkScale, scaleFloating, ui } from './scale';

/** Class screen (a second window for the projector) where windows can be opened: browsers on laptops and desktops,
 *  not the Android app or the second side of a split screen. */

// The owner's pen colours, exactly as chosen (row by row: red, orange,
// yellow / green, indigo, blue / teal, magenta, dark green / black, brown,
// white). Do not change these values.
const PEN_COLORS = ['#db0000', '#ed6d00', '#febf00', '#4ceb45', '#2600a2', '#174ebd', '#3c8da4', '#d500a6', '#096800', '#000000', '#726253', '#f2f2f0'];
const PEN_WHITE = '#f2f2f0';
const PEN_BLACK = '#000000';
const boardColors = (): string[] => PEN_COLORS;
/** Three pens like Note 3 (plus the highlighter). */
const PEN_TYPES: [ToolState['penStyle'], string][] = [
  ['pencil', 'Pencil'],
  ['fineliner', 'Fine liner'],
  ['pen', 'Ball pen'],
  ['crayon', 'Crayon'],
  ['fountain', 'Fountain'],
  ['marker', 'Marker'],
  ['watercolor', 'Watercolour'],
  ['brush', 'Brush'],
  ['inkbrush', 'Chinese brush'],
  ['calligraphy', 'Calligraphy'],
  ['highlighter', 'Highlighter'],
];
/** The colour circles of the pen bar: white, black, the iPad set, then pink, orange and purple (plus the colour flower). */
const BAR_COLORS = ['#f2f2f0', '#000000', '#1a7cf5', '#4cd463', '#fdd130', '#fb2d48', '#ff4fa3', '#ff8a1f', '#9b5cf6'];
const HL_COLORS = ['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c', '#c084fc', '#f87171', '#2dd4bf', '#a3e635'];
const FILLS = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#fed7aa', '#e9d5ff', '#e2e8f0', '#1e293b', '#ef4444', '#2563eb', '#22c55e'];
/** Board colours: dark boards first (default black), then light ones. */
/** Board colours: black (default), white, light green — plus “any colour”. */
const BOARDS = ['#000000', '#ffffff', '#cdebd3'];
/** Small sketches of each board pattern (menu). */
const pat = (inner: string) => `<svg viewBox="0 0 28 20" width="28" height="20" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"><rect x="1" y="1" width="26" height="18" rx="3" stroke-width="1.4"/>${inner}</svg>`;
const PATTERN_ICONS: Record<BgPattern, string> = {
  none: pat(''),
  grid: pat('<path d="M8 1v18M14 1v18M20 1v18M1 7h26M1 13h26" opacity=".7"/>'),
  lines: pat('<path d="M4 6h20M4 10h20M4 14h20" opacity=".8"/>'),
  fourline: pat('<path d="M4 5h20M4 8h20M4 11h20M4 14h20" opacity=".8"/><path d="M4 8h20M4 11h20" stroke-width="1.8" opacity=".5"/>'),
  dots: pat('<path d="M7 6h0M14 6h0M21 6h0M7 10h0M14 10h0M21 10h0M7 14h0M14 14h0M21 14h0" stroke-width="2"/>'),
  graph: pat('<path d="M4 1v18M7 1v18M10 1v18M13 1v18M16 1v18M19 1v18M22 1v18M1 4h26M1 7h26M1 10h26M1 13h26M1 16h26" stroke-width=".6" opacity=".7"/>'),
  music: pat('<path d="M4 5h20M4 7h20M4 9h20M4 11h20M4 13h20" stroke-width=".8"/>'),
  cornell: pat('<path d="M9 1v14M1 15h26" opacity=".8"/>'),
};
const PATTERNS: [BgPattern, string][] = [
  ['none', 'Plain'],
  ['grid', 'Grid'],
  ['lines', 'Lines'],
  ['fourline', '4-line'],
  ['dots', 'Dots'],
  ['graph', 'Graph'],
  ['music', 'Music'],
  ['cornell', 'Cornell'],
];
/** Word files (opened as pages to write on), for the file picker and to tell a file's kind. (PowerPoint was taken
 *  out, owner 21 Dec: the app was too big; save slides as PDF.) */
const OFFICE = '.docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const OFFICE_RE = /\.docx?$/i;
const PPT_RE = /\.pptx?$/i;
const NO_PPT = 'PowerPoint files cannot be opened: save the slides as PDF and open that';
const notHere = (name: string) => `"${name}" cannot be opened here (PDF, pictures, Word and Physica Notes files can)`;

const SHAPES: [ShapeKind, string, string][] = [
  ['line', 'Line', '<path d="M4 20L20 4"/>'],
  ['arrow', 'Arrow', '<path d="M4 20L20 4M12 4h8v8"/>'],
  ['dashed', 'Dashed line', '<path d="M4 20L20 4" stroke-dasharray="3 3"/>'],
  ['rect', 'Rectangle', '<rect x="3" y="6" width="18" height="12"/>'],
  ['square', 'Square', '<rect x="4" y="4" width="16" height="16"/>'],
  ['circle', 'Circle', '<circle cx="12" cy="12" r="9"/>'],
  ['arc', 'Arc (drag the dot to bend it)', '<path d="M3 18a9 9 0 0 1 18 0"/>'],
  ['ellipse', 'Oval', '<ellipse cx="12" cy="12" rx="10" ry="6.5"/>'],
  ['triangle', 'Triangle', '<path d="M12 3l9 18H3z"/>'],
  ['rtriangle', 'Right triangle', '<path d="M4 3v18h16z"/>'],
  ['diamond', 'Rhombus', '<path d="M12 2l9 10-9 10-9-10z"/>'],
  ['parallelogram', 'Parallelogram', '<path d="M7 5h14l-4 14H3z"/>'],
  ['pentagon', 'Pentagon', '<path d="M12 2l10 7.3-3.8 11.7H5.8L2 9.3z"/>'],
  ['hexagon', 'Hexagon', '<path d="M7 3h10l5 9-5 9H7l-5-9z"/>'],
  ['star', 'Star', '<path d="M12 2l3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21l1.4-7L2 9.3l7-.8z"/>'],
  ['cube', 'Cube', '<path d="M4 8h12v12H4zM4 8l4-4h12l-4 4M20 4v12l-4 4"/>'],
  ['cylinder', 'Cylinder', '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/>'],
  ['cone', 'Cone', '<path d="M12 2L4 19M12 2l8 17"/><ellipse cx="12" cy="19" rx="8" ry="3"/>'],
  ['sphere', 'Sphere', '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="9" ry="3"/>'],
  ['axes2', 'x–y axes (graph)', '<path d="M2 12h20M12 22V2M20 10l2 2-2 2M10 4l2-2 2 2M4 10l-2 2 2 2M10 20l2 2 2-2"/>'],
  ['axes3', 'x–y–z axes (3D)', '<path d="M10 14h12M10 14V2M10 14l-7 7M20 12l2 2-2 2M8 4l2-2 2 2"/><path d="M10 14H5M10 14v5M10 14l4-4" stroke-dasharray="2 2"/>'],
];
// The three shapes a teacher draws most, shown beside the Shapes button while that tool is chosen (one tap, no menu).
const QUICK_SHAPES = (['circle', 'line', 'rect'] as ShapeKind[]).map((k) => SHAPES.find((x) => x[0] === k)!);

type PropSection = 'style' | 'table' | 'link' | null;

/** Toolbar buttons the teacher can show or hide (Menu → Edit toolbar). Menu itself always stays. */
/** Buttons that are off until the teacher ticks them in Edit toolbar. */
const TB_OPT_IN = new Set(['record']);
const TB_ITEMS: [string, string, 'left' | 'right'][] = [
  ['readonly', 'Read only', 'left'],
  ['select', 'Select', 'left'],
  ['slide', 'Slide mode', 'left'],
  ['pen', 'Pen', 'left'],
  ['eraser', 'Eraser', 'left'],
  ['shape', 'Shapes', 'left'],
  ['fill', 'Fill colour', 'left'],
  ['text', 'Text', 'left'],
  ['tape', 'Tape', 'left'],
  ['laser', 'Laser', 'left'],
  ['undo', 'Undo', 'right'],
  ['redo', 'Redo', 'right'],
  ['insert', 'Insert', 'right'],
  ['tools', 'Tools', 'right'],
  ['shot', 'Screenshot', 'right'],
  ['timer', 'Timer', 'right'],
  ['poll', 'Poll', 'right'],
  ['graph', 'Graph', 'right'],
  ...(RECORDING_ON ? [['record', 'Record', 'right'] as [string, string, 'right']] : []),
  ['pagenav', 'Page arrows', 'right'],
  ['pages', 'All pages', 'right'],
];

/** Buttons that can sit on the floating hexagon: html + whether it is active. */
type HexBtn = (t: ToolState, app: App) => [string, boolean];
const hb = (attr: string, ic: string, title: string, extra = '') => `<button class="hx-btn" ${attr} title="${title}" aria-label="${title}">${icon(ic, 26)}${extra}</button>`;
const HEX_BUTTONS: Record<string, HexBtn> = {
  select: (t) => [hb('data-tool="select"', 'select', 'Select'), t.tool === 'select'],
  pen: (t) => [hb('data-tool="pen"', 'pk_' + t.penStyle, 'Pen', `<i class="hx-dot" style="background:${t.penStyle === 'highlighter' ? t.hlColor : t.color}"></i>`), t.tool === 'pen'],
  eraser: (t) => [hb('data-tool="eraser"', 'eraser', 'Eraser'), t.tool === 'eraser'],
  shape: (t) => [hb('data-tool="shape"', 'shapes', 'Shapes'), t.tool === 'shape'],
  fill: (t) => [hb('data-tool="fill"', 'bucket', 'Fill colour'), t.tool === 'fill'],
  text: (t) => [hb('data-tool="text"', 'text', 'Text'), t.tool === 'text'],
  tape: (t) => [hb('data-tool="tape"', 'tape', 'Tape'), t.tool === 'tape'],
  laser: (t) => [hb('data-tool="laser"', 'laser', 'Laser'), t.tool === 'laser'],
  slide: (t) => [hb('data-act="slide"', 'pan', 'Slide mode'), !!t.slide],
  undo: () => [hb('data-act="undo"', 'undo', 'Undo'), false],
  redo: () => [hb('data-act="redo"', 'redo', 'Redo'), false],
  insert: () => [hb('data-pop="insert"', 'plus', 'Insert'), false],
  tools: () => [hb('data-pop="tools"', 'ruler', 'Tools'), false],
  timer: () => [hb('data-act="timer"', 'timer', 'Timer'), false],
  poll: () => [hb('data-act="poll"', 'poll', 'Poll'), false],
  graph: () => [hb('data-act="graph"', 'graph', 'Graph'), false],
  ...(RECORDING_ON ? { record: (() => [hb('data-act="record"', 'rec', isRecording() ? 'Stop recording' : 'Record lesson'), isRecording()]) as HexBtn } : {}),
  next: () => [hb('data-act="next"', 'next', 'Next page'), false],
  prev: () => [hb('data-act="prev"', 'prev', 'Previous page'), false],
  pages: () => [hb('data-act="pages"', 'pages', 'All pages'), false],
};
const HEX_NAMES: Record<string, string> = {
  select: 'Select', pen: 'Pen', eraser: 'Eraser', shape: 'Shapes', fill: 'Fill colour', text: 'Text', tape: 'Tape', laser: 'Laser',
  slide: 'Slide mode', undo: 'Undo', redo: 'Redo', insert: 'Insert', tools: 'Tools', timer: 'Timer', poll: 'Poll', graph: 'Graph',
  record: 'Record', next: 'Next page', prev: 'Previous page', pages: 'All pages',
};

/** Each toolbar / hexagon button's icon and colour, for the Edit toolbar's chips (bright: they sit on a dark menu). */
const BTN_LOOK: Record<string, [string, string]> = {
  readonly: ['readonly', '#2dd4bf'], select: ['select', '#38bdf8'], slide: ['pan', '#fbbf24'], pen: ['pen', '#60a5fa'],
  eraser: ['eraser', '#f472b6'], shape: ['shapes', '#a78bfa'], fill: ['bucket', '#22d3ee'], text: ['text', '#e2e8f0'],
  tape: ['tape', '#fb923c'], laser: ['laser', '#f87171'], undo: ['undo', '#4ade80'], redo: ['redo', '#4ade80'],
  insert: ['plus', '#60a5fa'], tools: ['ruler', '#fb923c'], shot: ['shot', '#38bdf8'], timer: ['timer', '#2dd4bf'],
  poll: ['poll', '#c084fc'], graph: ['graph', '#818cf8'], record: ['rec', '#fb7185'], pagenav: ['next', '#2dd4bf'],
  pages: ['pages', '#a78bfa'], next: ['next', '#2dd4bf'], prev: ['prev', '#2dd4bf'],
};
/** A switch-like chip: the button's coloured icon and its name (teal when on). */
const chip = (attr: string, key: string, name: string, on: boolean, disabled = false) => {
  const [ic, c] = BTN_LOOK[key] ?? ['plus', '#94a3b8'];
  return `<label class="tbe-chip ${on ? 'on' : ''} ${disabled ? 'dis' : ''}" style="--c:${c}"><input type="checkbox" ${attr} ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="tbe-ic">${icon(ic, 18)}</span><span class="tbe-n">${name}</span></label>`;
};

/** When this version was built (shown in the menu, to check updates arrived). */
declare const __BUILD__: string;
const BUILD_TIME = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

/** A colour dropper (picker) icon. */
const DROPPER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5l5 5M17 2.5a2.1 2.1 0 013 3L17.5 8 16 9.5 14.5 8 16 6.5z"/><path d="M14.5 8L6 16.5 4.5 21l4.5-1.5L17.5 11"/></svg>';
const RECENT_KEY = 'teachly.recentColors';
function recentColors(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}
function addRecentColor(c: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([c, ...recentColors().filter((x) => x !== c)].slice(0, 6)));
  } catch {
    /* ignore */
  }
}

/**
 * Read only: wherever the toolbar normally sits (bottom, top, free, two rows on a phone), the small Read only bar is
 * one bar in the middle of the top edge, floating over the page (the page does not move).
 */
let roLayout = false;

/** A CSS cubic-bezier easing as a function of time 0..1 (so JavaScript can move things on exactly the CSS curve). */
function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const f = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    if (x <= 0 || x >= 1) return Math.min(1, Math.max(0, x));
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) {
      t = (lo + hi) / 2;
      if (f(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return f(y1, y2, t);
  };
}

/** The edge the toolbar touches: bottom (default) or top. */
function tbEdge(): 'bottom' | 'top' {
  if (roLayout) return 'top';
  // Placed freely: the nearer half decides which way menus open.
  if (tbFree()) return (store.settings.tbY as number) < 0.5 ? 'top' : 'bottom';
  return store.settings.tbPos === 'top' ? 'top' : 'bottom';
}

/** Is the toolbar placed anywhere with the Height slider (not stuck to an edge)? */
function tbFree(): boolean {
  if (roLayout) return false;
  const y = store.settings.tbY;
  return typeof y === 'number' && y >= 0 && y <= 1;
}

/** Toolbar halves together in the middle? (Edit toolbar > Buttons; default: middle on top, sides at the bottom.) */
function tbMiddle(): boolean {
  if (roLayout) return true;
  const a = store.settings.tbAlign;
  return a ? a === 'middle' : tbEdge() === 'top';
}

/** How solid the floating hexagon is (1 = solid; Edit toolbar > Transparency). */
function hexAlpha(): number {
  const a = store.settings.hexAlpha;
  return typeof a === 'number' && a >= 0.2 && a <= 1 ? a : 1;
}

/** The quick sizes the tray starts with (thin, medium, thick), for pens and for the highlighter. */
const SIZE_PRESETS = { pen: [2, 4, 9], hl: [12, 22, 40] };

/** How big the dot of a quick size is drawn (3 to 18 px), so thin, medium and thick read at a glance. */
function sizeDot(v: number, max: number): number {
  return Math.round(3 + 15 * Math.sqrt(Math.max(0, v - 1) / (max - 1)));
}

/** Settings ▸ Animations off: one class on the page stops every CSS animation and transition (see calmMotion). */
function applyMotion(): void {
  document.documentElement.classList.toggle('no-anim', store.settings.motion === false);
}

/** How far along its track a slider value sits, as a CSS percentage (the filled part of the pen-size slider). */
function sliderPct(v: number, min: number, max: number): string {
  return `${(((v - min) / (max - min)) * 100).toFixed(1)}%`;
}

export class App {
  /** Done once the last notebook is on the screen, at the page and place it was left (or there is none). */
  readonly opened: Promise<void>;
  board: Board;
  editor: TextEditor;
  private root: HTMLElement;
  private toolbar: HTMLElement;
  private props: HTMLElement;
  private popover: HTMLElement | null = null;
  private popFor = '';
  /** The open menu belongs to a button on the floating hexagon. */
  private popFromHex = false;
  private propSection: PropSection = null;
  /** Move or Copy chosen in the "to page" picker (remembered while the app is open). */
  private pickMode: 'move' | 'copy' = 'move';
  /** Delete page asks twice (this is when the first tap happened). */
  private selectTool: SelectTool;
  private pages: PagesPanel;
  private subject: SubjectPanel;
  private grid: PagesGrid;
  private library: Library;
  /** Split screen: a second notebook beside this one (none inside the second side itself). */
  private split: Split | null = null;
  private tableEditor: TableEditor;

  constructor(root: HTMLElement) {
    this.root = root;
    applyMotion();
    trackTaps(); // windows grow out of the button that opened them
    // ...as a liquid-glass drop; where that drops frames (big 4K boards), the device takes board mode's light look
    liquidWindows(() => {
      if (typeof store.settings.boardMode === 'boolean') return; // the teacher chose in Settings
      store.setSettings({ slowSeen: true });
      document.documentElement.classList.add('lite');
    });
    // The whole teaching surface is one landmark (the canvas has no text for a screen reader; see docs/redesign/DESIGN-SPEC.md).
    root.setAttribute('role', 'main');
    root.setAttribute('aria-label', 'Physica Notes whiteboard');
    root.innerHTML = `
      <div class="board" id="board"></div>
      <div class="corner" aria-hidden="true">
        <div class="clock"><b data-time></b></div>
        <div class="brand"><b>Physica Notes</b></div>
      </div>
      <button class="nb-corner" data-act="library" title="My notebooks" aria-label="My notebooks"${IS_PANE ? ' hidden' : ''}>${icon('notebook', 22)}</button>
      <button class="zoom-pill" data-act="zoom-reset" title="Reset zoom" hidden></button>
      <div class="toolbars"><nav class="toolbar tb-left" aria-label="Drawing tools"></nav><nav class="toolbar tb-right" aria-label="Actions"></nav><div class="hexdock" hidden></div></div>
      <div class="props" hidden></div>
      <div class="drop-hint" hidden>Drop images or a PDF here</div>`;

    this.board = new Board(root.querySelector('#board') as HTMLElement);
    this.editor = new TextEditor(this.board);
    this.selectTool = new SelectTool(this.board, this.editor);
    this.tableEditor = new TableEditor(this.board);
    this.selectTool.tableEditor = this.tableEditor;
    const tools: [ToolId, Tool][] = [
      ['select', this.selectTool],
      ['pen', new PenTool(this.board)],
      ['eraser', new EraserTool(this.board)],
      ['shape', new ShapeTool(this.board, this.selectTool)],
      ['fill', new FillTool(this.board)],
      ['text', new TextTool(this.board, this.editor)],
      ['compass', new CompassTool(this.board)],
      ['laser', new LaserTool(this.board)],
      ['tape', new TapeTool(this.board)],
    ];
    for (const [id, t] of tools) this.board.tools.set(id, t);
    this.board.updateCursor();

    this.toolbar = root.querySelector('.toolbars') as HTMLElement;
    this.grid = new PagesGrid(root, () => this.renderToolbar());
    this.pages = new PagesPanel(root, () => { root.classList.toggle('pages-on', this.pages.open); this.renderToolbar(); this.pushSide(); requestAnimationFrame(() => this.positionProps()); }, () => this.grid.toggle(), (i, x, y) => this.dropPage(i, x, y), (kind, fn) => this.board.turn(kind, fn));
    this.subject = new SubjectPanel(root, this.board, () => this.renderToolbar());
    this.library = new Library(root, (files) => this.importAsNotebooks(files));
    wireScrubber(root, (to) => this.board.turn(to < store.index ? 'prev' : 'next', () => store.goTo(to)));
    wireLinkChips(root, this.board, (to) => to !== store.index && this.board.turn(to < store.index ? 'prev' : 'next', () => store.goTo(to)));
    // the mouse wheel, or a finger swept up / down with Stylus only: the next / previous page (no new page is made this way)
    this.board.onPageScroll = (dir) => {
      const to = store.index + dir;
      if (to < 0 || to >= store.doc.pages.length) return this.board.bump(dir > 0 ? -1 : 1);
      this.board.turn(dir > 0 ? 'up' : 'down', () => store.goTo(to));
    };
    new NotebookTabs(root, (fn) => this.board.turn('fade', fn));
    this.pasteChip();
    this.props = root.querySelector('.props') as HTMLElement;
    this.renderToolbar();
    this.subject.sync();
    this.bindChrome();
    this.bindKeys();
    this.bindDrop();

    store.on('tool', () => {
      this.renderToolbar();
      this.updatePenPreview();
    });
    store.on('doc', () => {
      this.updatePageLabel();
      this.updateBoardTone();
      this.renderProps();
      this.updateUndo();
    });
    store.on('page', () => {
      this.noteJump();
      this.subject.refresh();
      this.updatePageLabel();
      this.updateZoom(false);
      this.updateBoardTone();
      this.fixInk();
    });
    store.on('camera', () => {
      this.updateZoom(true);
      this.positionProps();
    });
    store.on('selection', () => {
      this.propSection = null;
      this.renderProps();
    });
    this.updatePageLabel();
    this.updateZoom(false);
    this.updateBoardTone();
    this.fixInk();
    this.startClock();
    // First open: a short welcome (not during automated browser tests, which set navigator.webdriver).
    if (!IS_PANE && !store.settings.welcomeDone && (!navigator.webdriver || (window as unknown as { __teachlyWelcome?: boolean }).__teachlyWelcome)) {
      void import('./guide').then((m) =>
        m.showWelcome(this.root, () => {
          store.setSettings({ welcomeDone: true, newsSeen: NEWS.id });
        }),
      );
    } else if (!IS_PANE && store.settings.welcomeDone && store.settings.newsSeen !== NEWS.id && (!navigator.webdriver || (window as unknown as { __teachlyNews?: boolean }).__teachlyNews)) {
      // after an update: once, what changed and where it is
      window.setTimeout(() => showNews(this.root, () => store.setSettings({ newsSeen: NEWS.id })), 900);
    }
    this.applyScale();
    // Re-fit the toolbars whenever the screen size really changes. iPad
    // Safari reports the new size late (split view, rotation, tab bar), so
    // also check again a moment later and watch the app's own box.
    let lastSize = '';
    let t = 0;
    const relayout = () => {
      cancelAnimationFrame(t);
      t = requestAnimationFrame(() => {
        const size = `${window.innerWidth}x${window.innerHeight}`;
        if (size === lastSize) return;
        lastSize = size;
        this.applyScale();
        this.indAt = null; // (no glide: the whole row is new)
        this.fitPills();
      });
    };
    window.addEventListener('resize', relayout);
    // Someone tried to drag a thing that is locked in place: point at the Unlock button.
    window.addEventListener('teachly:pinned-drag', () => {
      const b = this.props.querySelector<HTMLElement>('[data-pact=unlock]');
      if (b) {
        b.classList.remove('nudge');
        void b.offsetWidth; // restart the animation
        b.classList.add('nudge');
      }
      toast('This is locked in place. Tap Unlock to move it.', 2600);
    });
    window.addEventListener('orientationchange', () => {
      relayout();
      window.setTimeout(relayout, 350);
      window.setTimeout(relayout, 900);
    });
    new ResizeObserver(relayout).observe(root);
    // A half that changes width (page "9 / 9" → "10 / 10", a button shown or hidden) keeps the shared background matching.
    const halves = ['.tb-left', '.tb-right'].map((q) => this.toolbar.querySelector(q) as HTMLElement);
    const rejoin = new ResizeObserver(() => this.root.hasAttribute('data-tbjoin') && this.joinBars(halves[0], halves[1], true));
    halves.forEach((h) => rejoin.observe(h));
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && window.setTimeout(relayout, 200));
    window.setTimeout(relayout, 600);
    // Only a new button size needs a re-layout (other settings keep the menu open).
    const tbKey = () => `${store.settings.tbHidden.join()}|${(store.settings.tbShown ?? []).join()}|${store.settings.subject ?? ''}|${store.settings.bigControls ? 'big' : ''}`;
    let layout = tbKey();
    store.on('settings', () => {
      const now = tbKey();
      if (now === layout) return;
      layout = now;
      this.renderToolbar();
      this.applyScale(true);
    });
    // The Record button shows when a recording runs (it turns red and pulses).
    onRecordingChange(() => this.renderToolbar());
    // Autosave (io/autosave.ts): shortly after each change, at once when the app is hidden or closed.
    // writing words lifts the pen between letters: save only once the teacher pauses (a save of a big notebook
    // takes a moment on a board's slow chip and made the next letter stall)
    startAutosave(() => this.board.busyInput || inputIdleFor() < 1200);
    new SaveBadge(this.root.querySelector('.corner') as HTMLElement);
    // Back exactly where the lesson stopped: notebook, page, spot, pen.
    restoreTools();
    const last = loadLastNotebook().then(async (doc) => {
      // the second side of a split screen: never the notebook open on the first side; the first time, a new notebook
      // and the notebooks list to pick the one to open beside the first
      if (IS_PANE && (!doc || doc.id === splitHost()?.otherId('b'))) {
        doc = await newNotebook(`Notebook ${(await listNotebooks()).length + 1}`, store.page.bg);
        window.setTimeout(() => this.paneStart(), 250);
      }
      // A notebook that had to be converted or repaired when it was opened, or the list of notebooks: say so once.
      let told = '';
      store.on('doc', () => {
        if (store.doc.id === told) return;
        const notes = takeNotes((told = store.doc.id!));
        if (notes.length) toast(notes.join(' '), 9000);
      });
      if (doc) store.loadDoc(doc);
    });
    this.opened = last.catch(() => undefined).then(() => new Promise((ok) => requestAnimationFrame(() => {
      restorePlace(this.board);
      trackSession(this.board); // (only now: hidden before this frame, the app would have noted the first page as the last place)
      ok();
    })));
    if (IS_PANE) return;
    startHousekeeping(this.board, this.opened);
    // A lesson recording cut off when the app closed (battery, crash) can still be saved.
    window.setTimeout(() => void recoverRecordings(this.root), 3000);
    this.split = new Split(
      root,
      () => {
        this.updatePageLabel();
        this.updateUndo();
      },
      () => this.closePopover(),
    );
  }

  // ---------------------------------------------------------------------------
  // Bottom toolbar

  /** Names and selected state of the toolbar controls for assistive technology. */
  private syncA11y(): void {
    nameControls(this.toolbar);
    syncToolbarState(this.toolbar, store.tool.tool, this.popFor, this.pages.open);
  }

  /** What the toolbar's markup depends on; when only the active tool changed, the buttons are just re-marked. */
  private tbKey = '';

  /** The pen's three recent colours, newest first; filled up with white / black, red and blue the first time. */
  /** The pen's three colour buttons, as the teacher set them (white on a white board is shown and written as the dark
   * ink, so a button never writes invisibly). Until the teacher changes one: dark/white ink, red, blue. */
  private penSlots(): string[] {
    const dark = isDarkColor(store.page.bg);
    const def = [dark ? '#f2f2f0' : '#111827', '#db0000', '#174ebd'];
    return def.map((d, i) => readableInk(store.settings.penSlots?.[i] ?? d, store.page.bg));
  }

  /** A second tap on the chosen colour button: a small palette above it to put another colour on that button. */
  private pickSlot(b: HTMLElement, i: number): void {
    document.querySelector('.slot-pick')?.remove();
    const box = document.createElement('div');
    box.className = 'slot-pick';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Colour for this button');
    const cols = [...new Set([...BAR_COLORS, ...PEN_COLORS])].slice(0, 18); // three even rows of six
    box.innerHTML = `<div class="sp-title">Colour for this button</div><div class="sp-grid">${cols.map((c) => `<button class="sp-col ${c === b.dataset.ink ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div>`;
    document.body.appendChild(box);
    const r = b.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
    const up = r.top > h + 16;
    box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    box.style.top = `${up ? r.top - h - 10 : r.bottom + 10}px`;
    const close = () => {
      document.removeEventListener('pointerdown', away, true);
      fadeOut(box);
    };
    const away = (e: Event) => !box.contains(e.target as Node) && close();
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    box.addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-c]')?.dataset.c;
      if (!c) return;
      const slots = [0, 1, 2].map((k) => store.settings.penSlots?.[k] ?? this.penSlots()[k]);
      slots[i] = c;
      store.setSettings({ penSlots: slots });
      close();
      store.setTool({ tool: 'pen', ...(store.tool.penStyle === 'highlighter' ? { penStyle: 'pen' as const } : {}), color: readableInk(c, store.page.bg) });
      this.renderToolbar();
    });
  }

  private toolbarKey(): string {
    const t = store.tool;
    return JSON.stringify([store.settings.tbHidden, store.settings.tbShown, store.settings.hexItems, t.penStyle, t.color, t.hlColor, t.fillColor, t.tapeColor, isRecording(), store.index, store.doc.pages.length, store.settings.subject, this.subject.open, store.settings.penSlots, isDarkColor(store.page.bg)]);
  }

  /** On a phone the row cannot hold both pills' buttons: then only the chosen tool's pill shows them (no slide). Is it so? */
  private tighten(left: HTMLElement): boolean {
    left.classList.remove('tb-tight');
    // (its buttons' far edge, not scrollWidth: in "Middle" the half's background is drawn as wide as both halves)
    let end = 0;
    for (const k of left.children as HTMLCollectionOf<HTMLElement>) end = Math.max(end, k.offsetLeft + k.offsetWidth);
    return left.classList.toggle('tb-tight', end > left.clientWidth + 1);
  }
  private fitPills(): void {
    const left = this.toolbar.querySelector<HTMLElement>('.tb-left');
    if (!left) return;
    this.tighten(left);
    this.placeMiddle(); // the "Middle" bar is placed for the row's real width
    // the marker behind the chosen tool stays on its button when the row is laid out again (hidden: it is placed when it shows)
    const ind = left.querySelector<HTMLElement>('.tb-ind');
    if (ind && ind.style.opacity !== '0') this.moveIndicator(left);
  }

  /** The pen colour changed: its dot in the toolbar gives a small bounce, so the teacher sees the new colour land. */
  private lastInk = '';
  private popInk(): void {
    const t = store.tool;
    const ink = t.penStyle === 'highlighter' ? t.hlColor : t.color;
    const was = this.lastInk;
    this.lastInk = ink;
    if (!was || was === ink) return;
    this.toolbar.querySelectorAll<HTMLElement>('.tb-left .pr-dot.cur, .tb-left [data-tool=pen] .swatch-dot').forEach((d) => {
      d.classList.remove('ink-pop');
      void d.offsetWidth; // restart the bounce when colours are picked quickly
      d.classList.add('ink-pop');
    });
  }

  /** Quick path: only mark the active tool and the slide switch (no markup rebuild, a few class changes). */
  private markActive(): void {
    const t = store.tool;
    // which menu / panel is open: only a class changes (the whole toolbar used to be rebuilt each time a menu opened)
    this.toolbar.querySelectorAll<HTMLElement>('.tb-left [data-pop], .tb-right [data-pop]').forEach((b) =>
      b.classList.toggle('open', this.popFor === b.dataset.pop || (b.dataset.pop === 'menu' && this.popFor === 'tbedit')),
    );
    this.toolbar.querySelector('.tb-right [data-act=pages]')?.classList.toggle('open', this.pages.open);
    this.markReadOnly();
    const left = this.toolbar.querySelector('.tb-left') as HTMLElement;
    left.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => {
      const on = b.dataset.tool === t.tool;
      // the newly chosen tool lifts a little and settles (a CSS animation on its icon, cheap; none with calm motion)
      if (on && !b.classList.contains('active') && this.toolShown && this.toolShown !== t.tool) {
        b.classList.remove('tb-rise');
        void b.offsetWidth;
        b.classList.add('tb-rise');
        b.addEventListener('animationend', () => b.classList.remove('tb-rise'), { once: true });
      }
      b.classList.toggle('active', on);
    });
    this.toolShown = t.tool;
    // 'unfold', not 'open': closing a menu takes 'open' off every toolbar button. The pill's colours / shapes always
    // show (owner, 2026-11-30); 'unfold' only tints the chosen tool's pill and marks its current colour / shape.
    left.querySelector('.pen-pill')?.classList.toggle('unfold', t.tool === 'pen');
    left.querySelector('.shape-pill')?.classList.toggle('unfold', t.tool === 'shape');
    this.fitPills();
    requestAnimationFrame(() => this.fitPills()); // once the new toolbar has its real size
    left.querySelectorAll<HTMLElement>('.ps-btn').forEach((b) => b.classList.toggle('cur', b.dataset.qshape === t.shape));
    const sl = left.querySelector<HTMLElement>('[data-act=slide]');
    if (sl) {
      sl.classList.toggle('on', !!t.slide);
      sl.setAttribute('aria-pressed', String(!!t.slide));
    }
    this.moveIndicator(left);
    this.popInk();
    this.toolbar.querySelectorAll('.hexdock .hx').forEach((h) => h.classList.remove('active'));
    this.renderHex();
    this.syncA11y();
  }

  private renderToolbar(): void {
    const key = this.toolbarKey();
    if (key === this.tbKey && this.toolbar.querySelector('.tb-left .tb-ind')) return this.markActive();
    this.tbKey = key;
    const t = store.tool;
    const dot = t.penStyle === 'highlighter' ? t.hlColor : t.color;
    this.toolbar.style.setProperty('--tip', dot); // the pen icon's tip shows the pen colour
    const tool = (id: ToolId, ic: string, label: string, extra = '') =>
      `<button class="tb-btn ${t.tool === id ? 'active' : ''}" data-tool="${id}" title="${label}">${icon(ic, 22)}${extra}</button>`;
    const left = this.toolbar.querySelector('.tb-left') as HTMLElement;
    const right = this.toolbar.querySelector('.tb-right') as HTMLElement;
    const hide = new Set(store.settings.tbHidden);
    const on = new Set(store.settings.tbShown ?? []);
    const sub = chapterById(store.settings.subject);
    const subjectBtn = sub && !this.subject.open ? `<button class="tb-btn tb-subject ${this.subject.open ? 'open' : ''}" data-act="subject-tray" title="${sub.subject.name}: ${sub.chapter.name}">${sub.subject.name} · ${sub.chapter.short}</button>` : '';
    const show = (k: string, html: string) => ((TB_OPT_IN.has(k) ? !on.has(k) : hide.has(k)) ? '' : html);
    const ro = store.readOnly;
    left.innerHTML = `<span class="tb-ind" aria-hidden="true"></span>
      ${show('readonly', `<button class="tb-btn tb-ro ${ro ? 'on' : ''}" data-act="readonly" title="Read only: look, slide and zoom; nothing on the page changes" aria-pressed="${ro}"><i class="tb-ro-pill" aria-hidden="true"></i>${icon('readonly', 22)}<span class="tb-ro-label">Read only</span></button><i class="tb-sep tb-ro-sep" aria-hidden="true"></i>`)}
      ${show('select', tool('select', 'select', 'Select'))}
      ${show('slide', `<button class="tb-btn tb-toggle ${t.slide ? 'on' : ''}" data-act="slide" title="Slide mode — move the board while you write" aria-pressed="${t.slide}">${icon('pan', 22)}</button>`)}
      ${show('pen', `<span class="tb-pill pen-pill ${t.tool === 'pen' ? 'unfold' : ''}">${tool('pen', 'pk_' + t.penStyle, 'Pen', `<span class="swatch-dot" style="background:${dot}"></span>`)}<span class="pill-items pen-recents">${this.penSlots().map((c, i) => `<button class="pr-dot ${c === t.color ? 'cur' : ''}" data-ink="${c}" data-slot="${i}" style="--c:${c}" title="Write in this colour (tap again to change it)" aria-label="Pen colour ${c}"></button>`).join('')}</span></span>`)}
      ${show('eraser', tool('eraser', 'eraser', 'Eraser'))}
      ${show('shape', `<span class="tb-pill shape-pill ${t.tool === 'shape' ? 'unfold' : ''}">${tool('shape', 'shapes', 'Shapes')}<span class="pill-items shape-quick">${QUICK_SHAPES.map(([k, n, svg]) => `<button class="ps-btn ${t.shape === k ? 'cur' : ''}" data-qshape="${k}" title="${n}" aria-label="${n}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${svg}</svg></button>`).join('')}</span></span>`)}
      ${show('fill', tool('fill', 'bucket', 'Fill colour', `<span class="swatch-dot" style="background:${t.fillColor === 'none' ? 'transparent' : t.fillColor}"></span>`))}
      ${show('text', tool('text', 'text', 'Text'))}
      ${hide.has('tape') && hide.has('laser') ? '' : '<i class="tb-sep" aria-hidden="true"></i>'}
      ${show('tape', tool('tape', 'tape', 'Tape — hide answers, tap to show', `<span class="swatch-dot" style="background:${t.tapeColor}"></span>`))}
      ${show('laser', tool('laser', 'laser', 'Laser pointer'))}`;
    right.innerHTML = `
      ${subjectBtn}
      ${show('undo', `<button class="tb-btn" data-act="undo" title="Undo">${icon('undo', 22)}</button>`)}
      ${show('redo', `<button class="tb-btn" data-act="redo" title="Redo">${icon('redo', 22)}</button>`)}
      ${show('insert', `<button class="tb-btn ${this.popFor === 'insert' ? 'open' : ''}" data-pop="insert" title="Insert">${icon('plus', 22)}</button>`)}
      ${show('tools', `<button class="tb-btn ${this.popFor === 'tools' ? 'open' : ''}" data-pop="tools" title="Tools">${icon('ruler', 22)}</button>`)}
      ${show('shot', `<button class="tb-btn" data-act="shot" title="Screenshot: save a picture of what is on the screen">${icon('shot', 22)}</button>`)}
      ${show('timer', `<button class="tb-btn" data-act="timer" title="Timer for a question">${icon('timer', 22)}</button>`)}
      ${show('poll', `<button class="tb-btn" data-act="poll" title="Poll: A B C D with a timer">${icon('poll', 22)}</button>`)}
      ${show('graph', `<button class="tb-btn" data-act="graph" title="Graph from an equation (y = …)">${icon('graph', 22)}</button>`)}
      ${RECORDING_ON ? show('record', `<button class="tb-btn tb-rec ${isRecording() ? 'recording' : ''}" data-act="record" title="${isRecording() ? 'Stop recording' : 'Record lesson'}" aria-pressed="${isRecording()}">${icon('rec', 22)}<i class="tb-rec-ring" aria-hidden="true"></i></button>`) : ''}
      ${show('pagenav', `<div class="tb-pagenav">
        <button class="icon-btn" data-act="prev" title="Previous page" aria-label="Previous page">${icon('prev')}</button>
        <span class="page-label">${store.index + 1} / ${store.doc.pages.length}</span>
        <button class="icon-btn" data-act="next" title="Next page" aria-label="Next page">${icon('next')}</button>
      </div>`)}
      ${show('pages', `<button class="tb-btn ${this.pages.open ? 'open' : ''}" data-act="pages" title="All pages">${icon('pages', 22)}</button>`)}
      <button class="tb-btn ${this.popFor === 'menu' || this.popFor === 'tbedit' ? 'open' : ''}" data-pop="menu" title="Menu">${icon('menu', 22)}</button>`;
    this.renderHex();
    this.updateUndo();
    this.markReadOnly();
    this.placeMiddle();
    this.moveIndicator(left);
    this.popInk();
    this.syncA11y();
    if (this.popover) {
      const anchor = this.toolbar.querySelector(`${this.popFromHex ? '.hexdock ' : ''}[data-tool="${this.popFor}"],${this.popFromHex ? '.hexdock ' : ''}[data-pop="${this.popFor}"]`) as HTMLElement | null;
      if (anchor) this.positionPopover(anchor);
    }
  }

  /** Read only on/off: the writing tools fade away and the button opens into a "Read only" pill (CSS, #app.ro). */
  private markReadOnly(): void {
    const ro = store.readOnly;
    this.root.classList.toggle('ro', ro);
    const b = this.toolbar.querySelector<HTMLElement>('.tb-ro');
    if (b) {
      b.classList.toggle('on', ro);
      b.setAttribute('aria-pressed', String(ro));
    }
  }

  /** Read only on/off. The bar keeps only Read only, Screenshot and Pages (no empty gap), so its size changes: it fades
   *  out for a moment, is re-laid out, and fades back in while the button opens into its pill (opacity only, no jolt). */
  private toggleReadOnly(): void {
    if (this.root.classList.contains('tb-swap')) return; // a second tap while the bar is changing
    const on = !store.readOnly;
    const swap = () => {
      roLayout = on;
      store.setReadOnly(on);
      this.root.classList.toggle('ro-compact', on);
      this.applyScale(true);
    };
    if (calmMotion()) return swap();
    // One bar in the middle: it squeezes smoothly into the small Read only bar (and opens out again).
    // Wherever the toolbar is, it glides into the small Read only bar at the top (and back).
    if (!this.root.classList.contains('tb-morphing')) return this.morphReadOnly(on);
    this.root.classList.add('tb-swap');
    window.setTimeout(() => {
      swap();
      this.root.classList.add('tb-fadein');
      requestAnimationFrame(() => requestAnimationFrame(() => this.root.classList.remove('tb-swap')));
      window.setTimeout(() => this.root.classList.remove('tb-fadein'), 300);
    }, 150);
  }

  /**
   * Read only on/off for the one-bar toolbar: the buttons take their new places at once while a copy of the bar's
   * background shrinks (or grows) from the old size to the new one, so the bar is seen squeezing into the Read only
   * pill. The leaving tools vanish under it; coming back, they fade in as the bar opens out.
   */
  private morphReadOnly(on: boolean): void {
    const left = this.toolbar.querySelector('.tb-left') as HTMLElement;
    const right = this.toolbar.querySelector('.tb-right') as HTMLElement;
    const ind = left.querySelector('.tb-ind') as HTMLElement | null;
    const bars = [left, right];
    const rectOf = (el: Element) => {
      const r = el.getBoundingClientRect();
      const he = el as HTMLElement;
      // k: how much the element's BAR is scaled (measured on the bar: a button pressed under the finger is shrunk a
      // little, and measuring that made the Read only pill fly past its bar on phones); rad: its corners
      const bar = (he.closest('.toolbar') as HTMLElement | null) ?? he;
      return { x: r.left, y: r.top, w: r.width, h: r.height, k: bar.getBoundingClientRect().width / (bar.offsetWidth || 1) || 1, rad: getComputedStyle(el).borderRadius };
    };
    type R = ReturnType<typeof rectOf>;
    const STAY = '.tb-ro, .tb-ind, [data-act=shot], [data-act=pages]';
    const tools = () => [...left.children, ...right.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.matches(STAY) && e.offsetWidth > 0);
    const stays = [...left.querySelectorAll<HTMLElement>('.tb-ro'), ...right.querySelectorAll<HTMLElement>('[data-act=shot], [data-act=pages]')].filter((e) => e.offsetWidth > 0 || !!e.closest('.toolbar'));
    // the tapped button is still pressed (a little smaller): measure every button at its real size
    for (const el of stays) {
      el.classList.remove('pressed');
      el.style.transition = 'none';
      // a layer of its own from the start, so its first move shows in the same frame as the bar's (no one-frame lag)
      el.style.willChange = 'transform';
    }
    void left.offsetWidth;
    // Slow enough to be enjoyed (the owner asked for a calmer, longer glide), still one movement.
    const MS = 820;
    // The toolbar is already one bar in the middle of the top edge: Read only squeezes it right where it is, keeping its
    // shape (the calm squeeze from before). Anywhere else it glides up to the middle of the top edge.
    if (on) this.root.classList.toggle('ro-keep', !this.root.classList.contains('tb-stacked') && this.root.hasAttribute('data-tbjoin') && tbEdge() === 'top' && !tbFree());
    const keep = this.root.classList.contains('ro-keep');
    const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
    // How a button gets from where it is (a) to where it will be (b): its left edge and middle line move there and it
    // takes the other bar's scale (so the Read only pill is exactly its final size on the way, never bigger).
    // (the scale comes from the buttons' real heights: a phone dock has smaller buttons than the Read only bar)
    const flip = (a: R, b: R) => ({ x: (b.x - a.x) / a.k, y: (b.y + b.h / 2 - (a.y + a.h / 2)) / a.k, s: b.h / (a.h || 1) });
    type F = ReturnType<typeof flip>;
    const at = (f: F, e: number) => `translate(${f.x * e}px, ${f.y * e}px) scale(${1 + (f.s - 1) * e})`;
    // ONE clock for everything that moves (the white bar and the buttons that stay). Before, the buttons slid as CSS
    // transitions (run by the graphics thread) and the bar by the page itself: on a busy phone the page fell behind, so
    // the Read only pill raced ahead of its bar and they looked torn apart. Now both are set in the same frame.
    const curve = bezier(0.22, 1, 0.36, 1);
    const run = (step: (e: number) => void, done: () => void) => {
      const t0 = performance.now();
      const f = () => {
        const t = Math.min(1, (performance.now() - t0) / MS);
        step(curve(t));
        if (t < 1) requestAnimationFrame(f);
        else done();
      };
      step(0);
      requestAnimationFrame(f);
    };
    // The bars' backgrounds glide from where they are to where they will be: ONE copy when the toolbar is one shape
    // (one bar in the middle, or a phone's two-row dock), else one per bar (the two halves in their corners).
    // the white bar's copy at a point of the way (e: 0 = start, 1 = end)
    const place = (g: HTMLElement, a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, e: number) => {
      const l = (p: number, q: number) => `${p + (q - p) * e}px`;
      Object.assign(g.style, { left: l(a.x, b.x), top: l(a.y, b.y), width: l(a.w, b.w), height: l(a.h, b.h) });
    };
    const ghosts = (from: R[], to: R[]) => {
      const one = this.root.hasAttribute('data-tbjoin') || this.root.classList.contains('tb-stacked');
      if (one) {
        const u = (rs: R[]) => {
          const x = Math.min(rs[0].x, rs[1].x), y = Math.min(rs[0].y, rs[1].y);
          return { x, y, w: Math.max(rs[0].x + rs[0].w, rs[1].x + rs[1].w) - x, h: Math.max(rs[0].y + rs[0].h, rs[1].y + rs[1].h) - y };
        };
        const joined = this.root.hasAttribute('data-tbjoin');
        const look = getComputedStyle(joined ? left : left, joined ? '::before' : undefined);
        const g = document.createElement('div');
        g.className = 'tb-morph';
        const here = joined ? look.borderRadius : this.root.classList.contains('tb-stacked') ? (tbEdge() === 'top' ? '0 0 24px 24px' : '24px 24px 0 0') : '22px';
        Object.assign(g.style, {
          backgroundImage: look.backgroundImage !== 'none' ? look.backgroundImage : getComputedStyle(this.root).getPropertyValue('--bar'),
          backgroundColor: look.backgroundColor,
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.18)',
          border: `1px solid ${look.borderBottomColor}`,
        });
        this.toolbar.appendChild(g);
        const a = u(from), b2 = u(to);
        // Read only on: from the bar as it is now to the small round bar; off: the other way
        const [ra, rb] = keep ? [here, here] : on ? [here, '22px'] : ['22px', here];
        g.style.borderRadius = ra;
        if (rb !== ra) requestAnimationFrame(() => Object.assign(g.style, { transition: `border-radius ${MS}ms ${EASE}`, borderRadius: rb }));
        this.root.classList.add('tb-morphing');
        return {
          set: (e: number) => place(g, a, b2, e),
          end: () => {
            g.remove();
            this.root.classList.remove('tb-morphing');
          },
        };
      }
      const made = bars.map((bar, i) => {
        const joined = this.root.hasAttribute('data-tbjoin');
        const look = getComputedStyle(joined ? left : bar, joined ? '::before' : undefined);
        const g = document.createElement('div');
        g.className = 'tb-morph';
        Object.assign(g.style, {
          backgroundImage: look.backgroundImage !== 'none' ? look.backgroundImage : getComputedStyle(this.root).getPropertyValue('--bar'),
          backgroundColor: look.backgroundColor,
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.18)',
          border: `1px solid ${look.borderBottomColor}`,
        });
        this.toolbar.appendChild(g);
        const rad = (r: R) => (r.rad === '0px' && joined ? '22px' : r.rad);
        g.style.borderRadius = rad(from[i]);
        if (rad(to[i]) !== rad(from[i])) requestAnimationFrame(() => Object.assign(g.style, { transition: `border-radius ${MS}ms ${EASE}`, borderRadius: rad(to[i]) }));
        return g;
      });
      this.root.classList.add('tb-morphing');
      return {
        set: (e: number) => made.forEach((g, i) => place(g, from[i], to[i], e)),
        end: () => {
          made.forEach((g) => g.remove());
          this.root.classList.remove('tb-morphing');
        },
      };
    };
    // The teal pill of the Read only button, sized for the way (its own width is fixed in CSS, but the button is scaled
    // on the way): it opens (or closes) from the button to exactly the pill's final width, frame by frame on the same
    // clock, so it never grows over Screenshot and never jumps at the end. `a`: where the button is laid out now,
    // `big`: the button in the Read only bar.
    const ro = stays.find((e) => e.classList.contains('tb-ro')) ?? null;
    const pill = ro?.querySelector('.tb-ro-pill') as HTMLElement | null;
    const label = ro?.querySelector('.tb-ro-label') as HTMLElement | null;
    const pillWay = (a: R, big: R) => {
      if (!pill) return (_open: number) => {};
      const L = a.k * (big.h / (a.h || 1)); // css px → screen px for the button on the way
      const W = big.w / L, btn = a.w / a.k;
      Object.assign(pill.style, { transition: 'opacity 0.2s ease', width: `${W}px`, opacity: '1' });
      if (label) Object.assign(label.style, { transition: 'opacity 0.12s ease', opacity: '0' });
      return (open: number) => (pill.style.clipPath = `inset(0px ${Math.max(0, (W - btn) * (1 - open))}px 0px 0px round 18px)`);
    };
    const pillDone = () => {
      for (const el of [pill, label]) if (el) el.style.transition = el.style.width = el.style.clipPath = el.style.opacity = '';
      // the words come in softly right away (not after the CSS delay meant for the old way)
      if (label && on) {
        label.style.transition = 'opacity 0.25s ease, transform 0.3s ease';
        window.setTimeout(() => (label.style.transition = ''), 320);
      }
    };
    const clear = (els: HTMLElement[]) =>
      els.forEach((el) => {
        el.style.transition = 'none';
        el.style.transform = el.style.opacity = el.style.transformOrigin = el.style.willChange = '';
      });
    if (on) {
      const from = bars.map(rectOf);
      const was = stays.map(rectOf);
      const list = tools();
      // where everything ends: lay the bar out the Read only way for a moment, measure, and put it back
      // (no frame is drawn in between, nothing is seen)
      // (the bars' own size change is a CSS transition: switched off while measuring, or the end would be measured at
      // the old size; on phones the Read only bar is smaller than the dock, and the pill overshot)
      for (const bar of bars) bar.style.transition = 'none';
      roLayout = true;
      this.root.classList.add('ro-compact');
      this.applyScale(true);
      const to = bars.map(rectOf);
      const will = stays.map(rectOf);
      roLayout = false;
      this.root.classList.remove('ro-compact');
      this.applyScale(true);
      void left.offsetWidth;
      for (const bar of bars) bar.style.transition = '';
      const gh = ghosts(from, to);
      (left.querySelector('.tb-ro') as HTMLElement | null)?.classList.add('on'); // the pill opens on the way
      if (ind) {
        ind.style.transition = 'opacity 0.08s ease';
        ind.style.opacity = '0';
      }
      // the tools fade and shrink together with the white bar, on the same curve and over the same time (one movement)
      list.forEach((el) => {
        el.style.transition = `opacity ${Math.round(MS * 0.8)}ms ${EASE}, transform ${MS}ms ${EASE}`;
        el.style.opacity = '0';
        el.style.transform = 'scale(0.7)';
      });
      const fl = stays.map((_, i) => flip(was[i], will[i]));
      stays.forEach((el) => {
        el.style.transformOrigin = 'left center';
        el.style.transition = 'none';
      });
      const ri = ro ? stays.indexOf(ro) : -1;
      const pw = ri >= 0 ? pillWay(was[ri], will[ri]) : () => {};
      run((e) => {
        gh.set(e);
        stays.forEach((el, i) => (el.style.transform = at(fl[i], e)));
        pw(e);
      }, () => {
        pillDone();
        // the real Read only bar takes over exactly where the copies ended (no size change animating after it)
        for (const bar of bars) bar.style.transition = 'none';
        roLayout = true;
        store.setReadOnly(true);
        this.root.classList.add('ro-compact');
        this.applyScale(true);
        clear([...list, ...stays]);
        void left.offsetWidth;
        for (const bar of bars) bar.style.transition = '';
        if (ind) {
          ind.style.transition = '';
          ind.style.opacity = '';
        }
        gh.end();
      });
    } else {
      const from = bars.map(rectOf);
      const was = stays.map(rectOf);
      for (const bar of bars) bar.style.transition = 'none';
      roLayout = false;
      this.root.classList.remove('ro-compact');
      store.setReadOnly(false);
      this.applyScale(true);
      const to = bars.map(rectOf);
      const now = stays.map(rectOf);
      void left.offsetWidth;
      for (const bar of bars) bar.style.transition = '';
      const list = tools();
      // the buttons that stay glide back from the top; the tools come in together with the white bar (no wait)
      const fl = stays.map((_, i) => flip(now[i], was[i]));
      stays.forEach((el, i) => {
        el.style.transformOrigin = 'left center';
        el.style.transition = 'none';
        el.style.transform = at(fl[i], 1);
      });
      list.forEach((el) => {
        el.style.transition = 'none';
        el.style.opacity = '0';
        el.style.transform = 'scale(0.7)';
      });
      if (ind) {
        ind.style.transition = 'none';
        ind.style.opacity = '0';
      }
      void left.offsetWidth;
      const gh = ghosts(from, to);
      gh.set(0);
      const ri = ro ? stays.indexOf(ro) : -1;
      const pw = ri >= 0 ? pillWay(now[ri], was[ri]) : () => {};
      pw(1);
      // same curve and time as the white bar opening out, starting with it: background and icons arrive as one
      list.forEach((el) => {
        el.style.transition = `opacity ${MS}ms ${EASE}, transform ${MS}ms ${EASE}`;
        el.style.opacity = '';
        el.style.transform = '';
      });
      run((e) => {
        gh.set(e);
        stays.forEach((el, i) => (el.style.transform = at(fl[i], 1 - e)));
        pw(1 - e);
      }, () => {
        pillDone();
        gh.end();
        this.root.classList.remove('ro-keep');
        clear(stays);
        if (ind) {
          ind.style.transition = '';
          ind.style.opacity = '';
          this.moveIndicator(left);
        }
      });
      window.setTimeout(() => list.forEach((el) => (el.style.transition = '')), MS + 40);
    }
  }

  /** Last place of the sliding highlight, so it can glide to the new tool. */
  private indAt: { x: number; y: number; w: number; h: number } | null = null;

  /** The highlight slides smoothly from the old tool to the new one. */
  private moveIndicator(bar: HTMLElement): void {
    const ind = bar.querySelector('.tb-ind') as HTMLElement;
    const btn = bar.querySelector('.tb-btn.active') as HTMLElement | null;
    if (!btn) {
      ind.style.opacity = '0';
      return;
    }
    // shown again: it was hidden while a tool without a button on the toolbar was chosen (from the hexagon or the Tools
    // menu), and stayed hidden after, so the next chosen tool had a white icon on the white bar and no teal behind it
    ind.style.opacity = '';
    const to = { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight };
    const place = (r: typeof to) => {
      ind.style.width = `${r.w}px`;
      ind.style.height = `${r.h}px`;
      ind.style.transform = `translate(${r.x}px, ${r.y}px)`;
    };
    // The same marker already on screen: just give it the new place, so it glides on from wherever it is right now
    // (quick taps used to make it jump back to the last button first). A new toolbar: start at the last place.
    if (!(this.indAt && ind.dataset.placed)) {
      ind.style.transition = 'none';
      place(this.indAt ?? to);
      void ind.offsetWidth;
      ind.style.transition = '';
      ind.dataset.placed = '1';
    }
    place(to);
    this.indAt = to;
  }

  /**
   * The floating hexagon: "Move" in the middle (drag it anywhere), up to six
   * chosen buttons around it. The same buttons stay on the toolbar too.
   */
  private renderHex(): void {
    const dock = this.toolbar.querySelector('.hexdock') as HTMLElement;
    const items = (store.settings.hexItems ?? []).filter((k) => HEX_BUTTONS[k]).slice(0, 6);
    dock.hidden = !items.length;
    if (!items.length) return;
    const t = store.tool;
    // Around a pointy-top hexagon: right, lower right, lower left, left, upper left, upper right.
    const cells = items
      .map((k, i) => {
        const [html, active] = HEX_BUTTONS[k](t, this);
        return `<div class="hx hx-${i}${active ? ' active' : ''}">${html}</div>`;
      })
      .join('');
    dock.innerHTML = `<div class="hx hx-move" data-hexmove title="Drag to move" aria-label="Move"><span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/></svg></span></div>${cells}`;
    // While Edit toolbar is open (it covers the right side), the hexagon
    // waits on the left, in the middle, so the choices can be seen.
    const editing = this.popFor === 'tbedit' || this.popFor === 'menu';
    const pos = editing ? { x: 0.16, y: 0.45 } : (store.settings.hexPos ?? { x: 0.88, y: 0.42 });
    dock.style.left = `${pos.x * 100}%`;
    dock.style.top = `${pos.y * 100}%`;
    dock.style.setProperty('--R', `${store.settings.hexSize ?? 28}px`);
    dock.style.setProperty('--hexa', String(hexAlpha()));
    if (!dock.dataset.bound) {
      dock.dataset.bound = '1';
      let drag: { id: number; dx: number; dy: number } | null = null;
      dock.addEventListener('pointerdown', (e) => {
        if (!(e.target as HTMLElement).closest('[data-hexmove]')) return;
        e.preventDefault();
        const r = dock.getBoundingClientRect();
        drag = { id: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
        dock.setPointerCapture(e.pointerId);
        dock.classList.add('dragging');
      });
      dock.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const W = window.innerWidth, H = window.innerHeight;
        const x = Math.max(70, Math.min(W - 70, e.clientX - drag.dx)), y = Math.max(70, Math.min(H - 120, e.clientY - drag.dy));
        dock.style.left = `${x}px`;
        dock.style.top = `${y}px`;
      });
      const end = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        drag = null;
        dock.classList.remove('dragging');
        const r = dock.getBoundingClientRect();
        store.settings.hexPos = { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight };
        store.setSettings({ hexPos: store.settings.hexPos });
      };
      dock.addEventListener('pointerup', end);
      dock.addEventListener('pointercancel', end);
    }
  }

  private updateUndo(): void {
    this.toolbar.querySelectorAll('[data-act=undo]').forEach((b) => b.toggleAttribute('disabled', !store.canUndo));
    this.toolbar.querySelectorAll('[data-act=redo]').forEach((b) => b.toggleAttribute('disabled', !store.canRedo));
  }

  private onToolbarClick(b: HTMLElement): void {
    if (b.dataset.tool) {
      const id = b.dataset.tool as ToolId;
      // Back to writing / erasing: the spotlight and magnifier go away by themselves.
      closeSpotlight();
      closeMagnifier();
      const hasOptions = id === 'pen' || id === 'eraser' || id === 'shape' || id === 'fill' || id === 'tape' || id === 'laser';
      if (store.tool.tool === id && hasOptions) this.togglePopover(id, b);
      else {
        this.closePopover();
        store.setTool({ tool: id });
        // Shapes: show the picker right away, a shape must be chosen first.
        if (id === 'shape') this.togglePopover('shape', b);
      }
    } else if (b.dataset.qshape) {
      this.closePopover();
      store.setTool({ tool: 'shape', shape: b.dataset.qshape as ShapeKind });
    } else if (b.dataset.ink) {
      // one of the pen's three colour buttons: write in it at once; a tap on the one already in use changes its colour
      this.closePopover();
      if (store.tool.tool === 'pen' && store.tool.color === b.dataset.ink && store.tool.penStyle !== 'highlighter') return this.pickSlot(b, Number(b.dataset.slot));
      store.setTool({ tool: 'pen', ...(store.tool.penStyle === 'highlighter' ? { penStyle: 'pen' as const } : {}), color: b.dataset.ink });
    } else if (b.dataset.pop) this.togglePopover(b.dataset.pop, b);
    else if (b.dataset.act) this.action(b.dataset.act);
  }

  // ---------------------------------------------------------------------------
  // Popovers

  /** The second side of a split screen, new: open something in one tap, or just write (the card steps aside). */
  private paneStart(): void {
    const c = document.createElement('div');
    c.className = 'pane-start';
    c.innerHTML = `<div class="ps-card" role="dialog" aria-label="What goes on this side?">
        <div class="ps-title">Write here freely, or open:</div>
        <button class="ps-main" data-ps="open-pdf">${icon('pdf', 26)}<span><b>Open a PDF</b><small>for example the solutions</small></span></button>
        <div class="ps-row">
          <button data-ps="library">${icon('notebook', 20)}<span>My notebooks</span></button>
          <button data-ps="blank">${icon('pen', 20)}<span>Just write</span></button>
        </div>
        <div class="ps-hint">or simply start writing anywhere on this side</div>
      </div>`;
    this.root.appendChild(c);
    const go = (act?: string) => {
      off();
      fadeOut(c, 160);
      if (act && act !== 'blank') this.action(act);
    };
    // writing on this side (outside the card) puts the card away; the stroke is kept
    const down = (e: PointerEvent) => !c.contains(e.target as Node) && go();
    const off = () => window.removeEventListener('pointerdown', down, true);
    window.addEventListener('pointerdown', down, true);
    c.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-ps]') as HTMLElement | null;
      if (btn) go(btn.dataset.ps);
    });
  }

  /** A PDF or Word file opened as a notebook of its own (the one open stays in My notebooks; an empty one is used). */
  private async openAsNotebook(f: File, pdf: boolean): Promise<void> {
    if (pdf && (await bringPdfBack(f))) return;
    const b = this.board;
    // the second side's "what goes here" card is no longer needed
    const ps = this.root.querySelector('.pane-start') as HTMLElement | null;
    if (ps) fadeOut(ps, 160);
    await saveNow();
    const { id, title, pages } = store.doc;
    const name = f.name.replace(/\.\w+$/, '');
    // its pages take the PDF's own shape (each PDF page is a whole page)
    const fill = () => (pdf ? this.withProgress('Opening PDF', (p) => importPdf(b, f, p, undefined, true)) : this.openWord(f));
    // a notebook with nothing written in it yet (a new one, the second side of a split screen) takes the file itself
    if (id && pages.length === 1 && !pages[0].els.length) {
      store.setTitle(name);
      await fill();
      if (store.doc.id === id && store.doc.pages.length === 1 && !store.page.els.length) store.setTitle(title);
    } else await this.fillNew(await newNotebook(name, store.page.bg), true, fill);
  }

  /**
   * A file opened in a notebook made for it (`show`: on the screen). If it does not open (a password, a damaged file),
   * that notebook goes again and the lesson is back on the board as it was. True if it opened.
   */
  private async fillNew(nb: Doc, show: boolean, fill: () => Promise<unknown>): Promise<boolean> {
    const before = store.doc.id ?? '', at = store.index, cam = { ...store.camera };
    if (show) store.loadDoc(nb);
    await fill();
    const isOpen = () => store.doc.id === nb.id;
    const got = isOpen() ? store.doc : await loadNotebook(nb.id!);
    if (!got || got.pages.length > 1 || got.pages[0].els.length) return true;
    const old = isOpen() ? await loadNotebook(before) : null;
    if (isOpen() && !old) return false;
    await deleteNotebook(nb.id!).catch(() => undefined);
    if (old && isOpen()) {
      store.loadDoc(old);
      store.goTo(at);
      store.setCamera(cam);
    }
    return false;
  }

  closePopover(): void {
    if (!this.popover) return;
    this.penMore = false;
    this.menuSettings = false;
    // the pen tray closes in steps (colours, then pens, then the strip): the opening animation must not hold them
    const tray = this.popover.classList.contains('pop-tray');
    this.popover.classList.remove('pt-open');
    fadeOut(this.popover, tray && document.documentElement.classList.contains('lite') ? 340 : 180); // the tray's staged close runs only on classroom boards; elsewhere it pours back like a menu
    this.popover = null;
    this.root.classList.remove('pop-open');
    if (this.popArrow) fadeOut(this.popArrow);
    this.popArrow = null;
    const wasEdit = this.popFor === 'tbedit' || this.popFor === 'menu';
    this.popFor = '';
    if (wasEdit) this.renderHex();
    this.toolbar.querySelectorAll('.open').forEach((x) => x.classList.remove('open'));
  }

  /** When the menu opened: the click a phone sends right after the finger lifts must not press what now lies under it. */
  private popOpenedAt = 0;

  /** Zoom writing (made when first used). */
  private zoomWrite: import('./zoomwrite').ZoomWrite | null = null;

  /** The button the open popover belongs to (to place it again when its content arrives later). */
  private popAnchor: HTMLElement | null = null;

  private togglePopover(kind: string, anchor: HTMLElement): void {
    if (this.popFor === kind) return this.closePopover();
    this.popOpenedAt = performance.now();
    this.closePopover();
    // (A hexagon button may already be redrawn, and so detached, when we get here: its class tells.)
    this.popFromHex = !!anchor.closest('.hexdock') || anchor.classList.contains('hx-btn');
    if (kind === 'tbedit' || kind === 'menu') queueMicrotask(() => this.renderHex());
    const pop = document.createElement('div');
    pop.className = 'popover';
    this.root.appendChild(pop);
    this.popover = pop;
    this.root.classList.add('pop-open'); // the quick bar steps aside
    this.popFor = kind;
    anchor.classList.add('open');
    pop.addEventListener('click', (e) => this.onPopoverClick(e));
    pop.addEventListener('input', (e) => this.onPopoverInput(e));
    pop.addEventListener('change', (e) => this.onCustomColor(e));
    if (kind === 'pen') {
      // the pen tray opens in steps: the strip rises, the pens slide in one after another, the colours follow
      pop.classList.add('pt-open');
      setTimeout(() => pop.classList.remove('pt-open'), 900);
    }
    this.popAnchor = anchor;
    this.hideBack(true);
    this.fillPopover();
    pop.querySelectorAll('.pm-list').forEach((l) => l.setAttribute('role', 'menu'));
    nameControls(pop);
    this.positionPopover(anchor);
    this.syncA11y();
  }

  /** Top of the bottom bars under the span x1..x2 (phones stack two bars). */
  private barsTop(x1: number, x2: number, top: number): number {
    for (const b of this.root.querySelectorAll<HTMLElement>('.toolbar')) {
      const r = b.getBoundingClientRect();
      if (r.right > x1 && r.left < x2) top = Math.min(top, r.top);
    }
    return top;
  }

  /** Bottom of the top bars under the span x1..x2 (toolbar on top). */
  private barsBottom(x1: number, x2: number, bottom: number): number {
    for (const b of this.root.querySelectorAll<HTMLElement>('.toolbar')) {
      const r = b.getBoundingClientRect();
      if (r.right > x1 && r.left < x2) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  }

  private positionPopover(anchor0: HTMLElement): void {
    let anchor = anchor0;
    // From the floating hexagon the menu still opens at the toolbar (always the same place, never up at the hexagon).
    // (The hexagon may have been redrawn meanwhile, so go by what was opened, not by the old button. The same for a toolbar
    // button: the bar is drawn again with the first tool chosen after a new page, and Shapes opened in the screen's corner.)
    if (this.popFromHex || !anchor.isConnected || anchor.closest('.hexdock')) {
      const twin = this.toolbar.querySelector(`.tb-left [data-tool="${this.popFor}"], .tb-right [data-tool="${this.popFor}"], .tb-left [data-pop="${this.popFor}"], .tb-right [data-pop="${this.popFor}"]`) as HTMLElement | null;
      anchor = twin ?? (this.toolbar.querySelector('.tb-left') as HTMLElement);
    }
    const pop = this.popover!;
    scaleFloating(pop);
    const k = ui();
    const r = anchor.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight, gap = 12 * k;
    // Never taller than the room between the toolbar and the far edge of the screen: a long menu scrolls (phones).
    pop.style.maxHeight = '';
    const room = tbEdge() === 'bottom' ? r.top - gap - 8 : tbEdge() === 'top' ? H - r.bottom - gap - 8 : H - 16;
    if (pop.offsetHeight * k > room && room > 120) {
      pop.style.maxHeight = `${room / k}px`;
      pop.style.overflowY = 'auto';
    }
    const pw = pop.offsetWidth * k, ph = pop.offsetHeight * k;
    const cx = Math.max(8, Math.min(W - pw - 8, r.left + r.width / 2 - pw / 2));
    const cy = Math.max(8, Math.min(H - ph - 8, r.top + r.height / 2 - ph / 2));
    // Open away from the edge the toolbar sits on.
    const [left, top] = {
      bottom: [cx, Math.max(8, this.barsTop(cx, cx + pw, r.top) - ph - gap)],
      top: [cx, Math.min(H - ph - 8, this.barsBottom(cx, cx + pw, r.bottom) + gap)],
      left: [Math.min(W - pw - 8, r.right + gap), cy],
      right: [Math.max(8, r.left - pw - gap), cy],
    }[tbEdge()];
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    // A small arrow from the menu to the button it belongs to.
    const edge = tbEdge();
    const arrow = (this.popArrow ??= (() => {
      const a = document.createElement('i');
      a.className = 'pop-arrow';
      this.root.appendChild(a);
      return a;
    })());
    const s = 14 * k;
    const ax = Math.max(left + 22 * k, Math.min(left + pw - 22 * k, r.left + r.width / 2));
    arrow.style.width = arrow.style.height = `${s}px`;
    arrow.style.left = `${ax - s / 2}px`;
    arrow.style.top = `${edge === 'bottom' ? top + ph - s / 2 - 1 : top - s / 2 + 1}px`;
    arrow.dataset.dir = edge === 'bottom' ? 'down' : 'up';
    arrow.style.display = pop.classList.contains('pop-tray') ? 'none' : ''; // the pen tray is two panels, no arrow
    // It opens out of its button, sliding in from the toolbar's side. (Its transform origin stays at 0 0: the menu is
    // scaled for the screen from its top-left corner; moving the origin pushed it off the screen on phones.)
    pop.style.setProperty('--pop-dy', edge === 'bottom' ? '10px' : edge === 'top' ? '-10px' : '0px');
    // Where its button is, seen from the menu's corner: the small scale on open/close is paired with a matching move,
    // so the menu grows out of (and shrinks back into) its button although its origin stays at the corner.
    pop.style.setProperty('--pop-ox', `${Math.round(ax - left)}px`);
    pop.style.setProperty('--pop-oy', `${Math.round(edge === 'bottom' ? ph : 0)}px`);
    pop.dataset.from = edge; // the liquid-glass drop points at the button (styles.css)
  }

  private popArrow: HTMLElement | null = null;

  /** Colour buttons, the teacher's own recent colours, and a picker for any colour. */
  /** A small tool window (Fill colour, Tape, Laser) in the same look as the Menu: a title, one card, a grey hint. */
  private toolPop(pop: HTMLElement, title: string, body: string, hint: string): void {
    pop.className = 'popover gn gn-tool';
    pop.innerHTML = `<div class="gn-head"><span class="gn-title">${esc(title)}</span></div>
      <section class="gn-card gn-tool-card">${body}</section>
      <p class="gn-hint">${esc(hint)}</p>`;
  }

  private swatches(colors: string[], current: string | null, attr: string, pre = ''): string {
    const all = [...colors, ...recentColors().filter((c) => !colors.includes(c))];
    const pick = current && /^#[0-9a-f]{6}$/i.test(current) ? current : '#ff6699';
    return `<div class="swatches">${pre}${all.map((c) => `<button class="swatch ${c === current ? 'on' : ''}" style="background:${c}" data-${attr}="${c}" aria-label="${c}"></button>`).join('')}<label class="swatch custom" title="Any colour"><input type="color" value="${pick}" data-custom="${attr}" aria-label="Pick any colour"></label></div>`;
  }

  /** A colour from the picker acts exactly like tapping a colour button. */
  private onCustomColor(e: Event): void {
    const el = e.target as HTMLInputElement;
    const attr = el.dataset.custom;
    if (!attr) return;
    addRecentColor(el.value);
    const b = document.createElement('button');
    b.hidden = true;
    b.dataset[attr] = el.value;
    el.closest('.swatches')!.appendChild(b);
    b.click();
    b.remove();
  }

  private fillPopover(): void {
    const pop = this.popover;
    if (!pop) return;
    const t = store.tool;
    switch (this.popFor) {
      case 'pen': {
        // Pen tray (owner, 2026-12-10): a grey strip of pens lying tip right (the pen in use slides out), and beside it
        // a grey panel with ten colour circles and the size slider; the colour flower opens above that panel.
        const keepScroll = (pop.querySelector('.pt-pens') as HTMLElement | null)?.scrollTop ?? null;
        pop.className = `popover pop-n3 pop-tray${this.penWheel ? ' wheel' : ''}${pop.classList.contains('pt-open') ? ' pt-open' : ''}`;
        pop.innerHTML = `
          <div class="pt-pens" role="listbox" aria-label="Pen type">${PEN_DEFS}${this.trayPens()}</div>
          <div class="pt-side">${this.penSide()}</div>`;
        const pens = pop.querySelector('.pt-pens') as HTMLElement;
        if (keepScroll !== null) pens.scrollTop = keepScroll;
        this.wirePenHold(pop);
        // too tall for the screen (phones): a smaller strip first; still too tall: it scrolls (and so clips the pen in use)
        pens.classList.toggle('compact', pens.scrollHeight > pens.clientHeight + 1);
        pens.classList.toggle('scroll', pens.scrollHeight > pens.clientHeight + 1);
        this.penLift = '';
        if (this.penWheel) this.wireFlower(pop.querySelector('.pt-wheelbox') as HTMLElement);
        break;
      }
      case 'fill':
        this.toolPop(pop, 'Fill colour', `${this.swatches([...FILLS, '#3b82f6', '#eab308', '#a855f7', '#ffffff'].filter((c, i, a) => a.indexOf(c) === i), t.fillColor, 'fillc', `<button class="swatch none ${t.fillColor === 'none' ? 'on' : ''}" data-fillc="none" aria-label="Remove fill"></button>`)}
          <div class="slider-row">
            <span class="slider-label">Transparency</span>
            <input type="range" id="fill-opacity" min="0" max="90" step="5" value="${Math.round((1 - t.fillOpacity) * 100)}" data-fillop aria-label="Fill transparency in percent">
            <span class="slider-preview"><b data-fillopv>${Math.round((1 - t.fillOpacity) * 100)}%</b></span>
          </div>`, 'Tap inside any closed area to colour just that area. Tap a coloured area again to change it.');
        break;
      case 'tape':
        this.toolPop(pop, 'Tape', this.swatches(['#14b8a6', '#f59e0b', '#ef4444', '#3b82f6', '#a855f7', '#64748b'], t.tapeColor, 'tapec'), 'Drag over an answer to hide it. Tap the tape to show it, tap again to hide.');
        break;
      case 'laser':
        this.toolPop(pop, t.laserInk ? 'Fading ink' : 'Laser pointer', `<div class="seg"><button class="${t.laserInk ? '' : 'on'}" data-link="0">Glow</button><button class="${t.laserInk ? 'on' : ''}" data-link="1">Ink</button></div>
          ${this.swatches(['#14b8a6', '#ef4444', '#22c55e', '#3b82f6', '#eab308', '#ec4899'], t.laserColor, 'laserc')}
          <div class="seg"><button class="${t.laserBlink ? '' : 'on'}" data-lblink="0">Steady</button><button class="${t.laserBlink ? 'on' : ''}" data-lblink="1">Blink</button></div>
          <div class="slider-row">
            <span class="slider-label">Stays for</span>
            <input type="range" min="0.5" max="10" step="0.5" value="${t.laserStay ?? 0.8}" data-lstay aria-label="Seconds the laser stays after lifting">
            <span class="slider-preview"><b data-lstayv>${(t.laserStay ?? 0.8).toFixed(1)} s</b></span>
          </div>`, t.laserInk ? 'Write like a pen. It stays, then fades away by itself. Nothing is kept on the page.' : 'Draw to point things out. It stays, then fades away smoothly.');
        break;
      case 'eraser':
        // Note 3 style: three erasers as icons, size (for Part), slide to clear.
        pop.className = 'popover pop-eraser';
        pop.innerHTML = `
          <div class="er-modes">
            <button class="er-mode ${t.eraserMode === 'point' ? 'on' : ''}" data-emode="point" title="Part: rub out just a part" aria-label="Erase a part">${icon('erPart', 26)}</button>
            <button class="er-mode ${t.eraserMode === 'stroke' ? 'on' : ''}" data-emode="stroke" title="Object: touch anything to erase all of it" aria-label="Erase whole objects">${icon('erObject', 26)}</button>
            <button class="er-mode ${t.eraserMode === 'area' ? 'on' : ''}" data-emode="area" title="Area: draw a loop, everything inside goes" aria-label="Erase an area">${icon('erArea', 26)}</button>
            <label class="er-clear" title="Slide to clear the page"><input type="range" min="0" max="100" value="0" data-sclear aria-label="Slide to clear the page"><span>Slide to clear page »</span></label>
          </div>
          ${
            t.eraserMode === 'point'
              ? `<div class="slider-row">
            <input type="range" id="eraser-size" min="10" max="160" value="${t.eraserSize}" data-erasersize aria-label="Eraser size">
            <span class="slider-preview"><i data-eraserprev class="eraser-prev" style="width:${Math.min(44, t.eraserSize / 3.5 + 6)}px;height:${Math.min(44, t.eraserSize / 3.5 + 6)}px"></i></span>
          </div>`
              : ''
          }`;
        pop.onchange = (e) => {
          const el = e.target as HTMLInputElement;
          if (el.dataset.sclear === undefined) return;
          if (Number(el.value) >= 92) {
            this.closePopover();
            // split screen: the page cleared is the one on the side in use
            if (!IS_PANE && splitHost()?.actOnSideInUse('clear')) return;
            this.action('clear');
          } else el.value = '0';
        };
        break;
      case 'shape':
        // Note 3 style: line size on top, shapes below, colours on the right.
        pop.className = 'popover pop-n3';
        pop.innerHTML = `
          <div class="n3-left">
            <div class="n3-size">
              <input type="range" min="1" max="16" value="${t.shapeSize}" data-shapesize aria-label="Line size">
              <span class="pen-prev"><i data-shapeprev style="width:${Math.min(20, t.shapeSize + 3)}px;height:${Math.min(20, t.shapeSize + 3)}px;background:${t.shapeColor}"></i></span>
            </div>
            <div class="shape-grid">${SHAPES.map(([k, n, svg]) => `<button class="shape-btn ${t.shape === k ? 'on' : ''}" data-shape="${k}" title="${n}" aria-label="${n}"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${svg}</svg></button>`).join('')}</div>
          </div>
          <div class="n3-colors">${this.swatches(boardColors(), t.shapeColor, 'scolor')}</div>`;
        break;
      case 'insert':
        // A tidy list with a title.
        pop.className = 'popover pop-list';
        pop.innerHTML = `<div class="pm-title">Insert</div>
          <div class="pm-list">
            ${this.menuItem('image', 'image', 'Picture')}
            ${this.menuItem('pdf', 'pdf', 'PDF / Book')}
            ${this.menuItem('table', 'table', 'Table')}
            ${this.menuItem('graph', 'graph', 'Graph y = f(x)')}
            ${this.menuItem('equation', 'calc', 'Equation')}
            ${this.menuItem('elements', 'star', 'My elements')}
            ${this.menuItem('page', 'pages', 'New page')}
            ${hasClipboard() ? this.menuItem('paste', 'paste', 'Paste copied items') : ''}
          </div>`;
        break;
      case 'elements': {
        // My elements: the drawings the teacher kept (Select ▸ Keep), tap one to put it on this page
        pop.className = 'popover pop-list pop-elements';
        pop.innerHTML = `<div class="pm-title">My elements</div><div class="el-grid" aria-live="polite"></div>`;
        void import('./elements').then(async ({ listElements }) => {
          const list = await listElements();
          const grid = pop.querySelector('.el-grid');
          if (!grid || this.popFor !== 'elements') return;
          grid.innerHTML = list.length
            ? list.map((x) => `<div class="el-item"><button class="el-put" data-elput="${x.id}" aria-label="Put ${esc(x.name)} on this page"><img src="${x.thumb}" alt=""><span>${esc(x.name)}</span></button><button class="el-del" data-eldel="${x.id}" aria-label="Remove ${esc(x.name)} from My elements">${icon('close', 14)}</button></div>`).join('')
            : `<p class="el-empty">Nothing kept yet. Draw something (a circuit, a diagram), select it and tap <b>Keep</b>: it waits here for any page of any notebook.</p>`;
          if (this.popAnchor) this.positionPopover(this.popAnchor);
        });
        break;
      }
      case 'table':
        // Word-style picker: slide over the grid to choose rows × columns.
        pop.innerHTML = `<div class="pop-title">Table <span data-tsize>3 × 3</span></div>
          <div class="table-picker">${Array.from({ length: 8 * 10 }, (_, i) => `<button data-tr="${Math.floor(i / 10) + 1}" data-tc="${(i % 10) + 1}" aria-label="${Math.floor(i / 10) + 1} by ${(i % 10) + 1}"></button>`).join('')}</div>
          <div class="pop-sub">Look</div>
          <div class="tt-looks small">${TABLE_THEMES.map((th) => {
            const c = previewColors(th, isDarkColor(store.page.bg));
            return `<button class="tt-opt ${(store.settings.tableTheme ?? 'classic') === th.id ? 'on' : ''}" data-tnew="${th.id}" title="${th.name}" aria-label="${th.name} look"><span class="tt-prev ${th.round ? 'round' : ''}" style="--h:${c.head};--b:${c.body};--s:${c.stripe};--l:${c.line};--t:${c.text}"><i></i><i></i><i></i><i></i></span></button>`;
          }).join('')}</div>
          <div class="muted small center">Tap to insert. Double-tap a cell later to type. Select the table for more styles.</div>`;
        pop.onpointerover = (e) => {
          const b = (e.target as HTMLElement).closest('[data-tr]') as HTMLElement | null;
          if (!b) return;
          const r = Number(b.dataset.tr), c = Number(b.dataset.tc);
          (pop.querySelector('[data-tsize]') as HTMLElement).textContent = `${r} × ${c}`;
          pop.querySelectorAll<HTMLElement>('[data-tr]').forEach((x) => x.classList.toggle('on', Number(x.dataset.tr) <= r && Number(x.dataset.tc) <= c));
        };
        break;
      case 'tools': {
        const ins = this.board.instruments;
        pop.className = 'popover pop-list pop-list-2';
        pop.innerHTML = `<div class="pm-title">Tools</div>
          <div class="pm-list pm-cols">
          ${this.menuItem('ruler', 'ruler', 'Ruler', ins.has('ruler'))}
          ${this.menuItem('protractor', 'protractor', 'Protractor', ins.has('protractor'))}
          ${this.menuItem('compass', 'compass', 'Compass', t.tool === 'compass')}
          ${this.menuItem('timer', 'timer', 'Timer')}
          ${this.menuItem('spotlight', 'spotlight', 'Spotlight')}
          ${this.menuItem('curtain', 'curtain', 'Screen cover')}
          ${this.menuItem('magnifier', 'magnifier', 'Magnifier')}
          ${this.menuItem('zoomwrite', 'text', 'Zoom writing', !!this.zoomWrite?.isOpen)}
          ${this.menuItem('graph', 'graph', 'Graph y = f(x)')}
          ${this.menuItem('calc', 'calc', 'Calculator')}
          ${this.menuItem('picker', 'dice', 'Random picker')}
          ${this.menuItem('score', 'score', 'Scoreboard')}
          ${this.menuItem('poll', 'poll', 'Poll A B C D')}
          ${this.menuItem('tool-laser', 'laser', 'Laser pointer', t.tool === 'laser' && !t.laserInk)}
          ${this.menuItem('tool-fade', 'pen', 'Fading ink', t.tool === 'laser' && !!t.laserInk)}
          ${this.menuItem('tool-tape', 'tape', 'Tape (hide answers)', t.tool === 'tape')}
          ${this.menuItem('tool-fill', 'bucket', 'Fill colour', t.tool === 'fill')}
          ${this.menuItem('multi', 'pen', 'Group writing', store.settings.multiWrite)}</div>`;
        break;
      }
      case 'tbedit': {
        const hide = new Set(store.settings.tbHidden);
        const group = () =>
          TB_ITEMS.map(([k, n]) => {
              const shown = TB_OPT_IN.has(k) ? (store.settings.tbShown ?? []).includes(k) : !hide.has(k);
              return chip(`data-tbitem="${k}"`, k, n, shown);
            })
            .join('');
        pop.className = `popover pop-tbedit gn${pop.classList.contains('pop-tbedit') ? '' : ' mt-fresh'}`;
        pop.innerHTML = `<div class="gn-head"><span class="gn-title">Edit toolbar</span></div>
          <section class="tbe-card">
          <div class="tbe-h">${icon('fit', 16)}<span>Position</span></div>
          <div class="tbe-line"><span>Toolbar</span><div class="seg tbe-mini">${(['bottom', 'top'] as const).map((k) => `<button class="${tbEdge() === k ? 'on' : ''}" data-tbpos="${k}">${k === 'bottom' ? 'Bottom' : 'Top'}</button>`).join('')}</div></div>
          <div class="tbe-line"><span>Buttons</span><div class="seg tbe-mini">${(['middle', 'sides'] as const).map((k) => `<button class="${tbMiddle() === (k === 'middle') ? 'on' : ''}" data-tbalign="${k}">${k === 'middle' ? 'Middle' : 'Sides'}</button>`).join('')}</div></div>
          <div class="tbe-line slider-row">
            <span class="slider-label">Height</span>
            <input type="range" min="0" max="100" step="1" value="${Math.round((store.settings.tbY ?? (tbEdge() === 'top' ? 0 : 1)) * 100)}" data-tby aria-label="Toolbar height: top to bottom">
          </div>
          <button class="btn wide" data-tbstick ${tbFree() ? '' : 'disabled'}>Stick to the ${tbEdge()} edge</button>
          </section>
          <section class="tbe-card">
          <div class="tbe-h"><span>Buttons</span></div>
          <div class="seg tbe-mode">${(['toolbar', 'hex'] as const).map((k) => `<button class="${this.tbeMode === k ? 'on' : ''}" data-tbemode="${k}">${k === 'toolbar' ? 'On the toolbar' : 'Floating'}</button>`).join('')}</div>
          ${
            this.tbeMode === 'toolbar'
              ? `<div class="tbe-grid">${group()}</div>
          <div class="seg tbe-pos"><button data-tbsimple>Simple toolbar</button><button data-tbreset>Show all buttons</button></div>`
              : `<div class="muted small">Up to 6 buttons in a small hexagon you can drag anywhere on the board.</div>
          <div class="tbe-grid">${Object.keys(HEX_BUTTONS)
            .map((k) => {
              const on = (store.settings.hexItems ?? []).includes(k);
              const full = (store.settings.hexItems ?? []).length >= 6;
              return chip(`data-hexitem="${k}"`, k, HEX_NAMES[k], on, !on && full);
            })
            .join('')}</div>
          <div class="slider-row">
            <span class="slider-label">Size</span>
            <input type="range" min="20" max="44" step="1" value="${store.settings.hexSize ?? 28}" data-hexsize aria-label="Hexagon size">
          </div>
          <div class="slider-row">
            <span class="slider-label">Transparency</span>
            <input type="range" min="0" max="80" step="5" value="${Math.round((1 - hexAlpha()) * 100)}" data-hexop aria-label="Hexagon transparency in percent">
            <span class="slider-preview"><b data-hexopv>${Math.round((1 - hexAlpha()) * 100)}%</b></span>
          </div>`
          }
          </section>`;
        pop.onchange = (e) => {
          const el = e.target as HTMLInputElement;
          el.closest('.tbe-chip')?.classList.toggle('on', el.checked);
          if (el.dataset.tby !== undefined) {
            this.applyScale(true);
            this.fillPopover();
            return;
          }
          if (el.dataset.hexitem) {
            const cur = (store.settings.hexItems ?? []).filter((x) => x !== el.dataset.hexitem);
            if (el.checked && cur.length < 6) cur.push(el.dataset.hexitem);
            store.setSettings({ hexItems: cur });
            this.renderHex();
            this.fillPopover();
            return;
          }
          const k = el.dataset.tbitem;
          if (!k) return;
          if (TB_OPT_IN.has(k)) {
            const shown = new Set(store.settings.tbShown ?? []);
            if (el.checked) shown.add(k);
            else shown.delete(k);
            store.setSettings({ tbShown: [...shown] });
          } else {
            const next = new Set(store.settings.tbHidden);
            if (el.checked) next.delete(k);
            else next.add(k);
            store.setSettings({ tbHidden: [...next] });
          }
        };
        break;
      }
      case 'menu': {
        const p = store.page;
        const s = store.settings;
        // A list like a phone's settings: a title, then rounded cards of rows (icon + name), a thin line between rows
        // and an arrow on rows that open something more. The board's colour and pattern sit in the first card.
        let rowN = 0; // each row's place, so they come in one after another when the menu opens
        const row = (act: string, ic: string, label: string, o: { sub?: string; more?: boolean } = {}) =>
          `<button class="gn-row" data-act="${act}" style="--i:${rowN++}"><i>${icon(ic, 20)}</i><span>${label}${o.sub ? `<small>${o.sub}</small>` : ''}</span>${o.more ? `<b class="gn-more">${icon('next', 16)}</b>` : ''}</button>`;
        // the rows come in one after another only when the menu opens, not each time it is redrawn (a colour picked)
        pop.className = `popover pop-menu gn${pop.classList.contains('pop-menu') ? '' : ' mt-fresh'}${this.menuTurn ? ` gn-to-${this.menuTurn}` : ''}`;
        this.menuTurn = '';
        if (this.menuSettings) {
          // Settings: a page of its own (like a phone's settings), short names with one line saying what each does,
          // in three groups; ‹ Menu goes back
          const sw = (key: keyof typeof s, label: string, sub: string, on: boolean) =>
            `<label class="mt-switch gn-sw"><span>${label}<small>${sub}</small></span><input type="checkbox" data-set="${key}" ${on ? 'checked' : ''}><i aria-hidden="true"></i></label>`;
          pop.innerHTML = `
          <div class="gn-head gn-sub-head"><button class="gn-back" data-act="menu-back">${icon('prev', 18)}<span>Menu</span></button><span class="gn-title">Settings</span></div>
          <div class="gn-label">Writing</div>
          <div class="gn-card">
            ${sw('penOnly', 'Stylus only', 'Only the pen writes; fingers move the page', s.penOnly)}
            ${sw('palmErase', 'Erase with palm', 'Rub with your palm to erase', s.palmErase)}
            ${sw('scribbleErase', 'Scribble to erase', 'Scribble over writing to remove it', s.scribbleErase !== false)}
            ${sw('holdShapes', 'Hold for a shape', 'Hold the pen still to make a neat shape', s.holdShapes)}
            ${hasFastInk() ? sw('fastInk', 'Fast ink', 'The line appears at once (Android)', s.fastInk !== false) : ''}
            ${sw('inkPredict', 'Ink ahead of the pen', 'Try it if a slow board lags', !!s.inkPredict)}
          </div>
          <div class="gn-label">Gestures</div>
          <div class="gn-card">
            ${sw('tapUndo', 'Tap to undo', 'Two fingers: undo. Three: redo', s.tapUndo !== false)}
            ${sw('scrollPages', 'Swipe to turn pages', 'Mouse wheel, or a finger swipe (Stylus only)', s.scrollPages !== false)}
          </div>
          <div class="gn-label">Screen</div>
          <div class="gn-card">
            ${sw('nbTabs', 'Notebook tabs', 'Open notebooks as tabs at the top', s.nbTabs !== false)}
            ${sw('motion', 'Animations', 'Turn off for a projector', s.motion !== false)}
            ${sw('bigControls', 'Large buttons', 'For classroom boards and fingers', !!s.bigControls)}
            ${sw('boardMode', 'Board mode', 'Lighter, faster writing for classroom boards (from the next opening)', liteDevice())}
          </div>
          <div class="gn-card">${row('speedcheck', 'timer', 'Check writing speed')}</div>`;
        } else
        pop.innerHTML = `
          <div class="gn-head"><span class="gn-title">Menu</span>
            <button class="gn-help" data-act="guide" title="Guide: how to use Physica Notes" aria-label="Guide: how to use Physica Notes">${icon('info', 20)}</button></div>
          <div class="gn-card gn-board">
            <div class="board-palette">${BOARDS.map((c) => `<button class="swatch ${p.bg === c ? 'on' : ''}" style="background:${c}" data-bg="${c}" aria-label="Board colour ${c}"></button>`).join('')}
              <label class="swatch custom" title="Any colour"><input type="color" id="board-color" value="${p.bg}" data-bgpick aria-label="Pick any board colour"></label></div>
            <div class="mt-patterns">${PATTERNS.map(([k, n]) => `<button class="mt-pat ${p.pattern === k ? 'on' : ''}" data-pattern="${k}" title="${n}" aria-label="${n}">${PATTERN_ICONS[k]}</button>`).join('')}</div>
          </div>
          <div class="gn-card">
            ${row('open', 'open', 'Open file', { sub: 'PDF or Word' })}
            ${row('library', 'notebook', 'Notebooks', { more: true })}
            ${row('save', 'save', 'Save notebook')}
            ${row('backup', 'download', 'Backup all')}
          </div>
          <div class="gn-card">
            ${row('export', 'pdf', 'Save PDF')}
            ${row('export-png', 'image', 'Save picture')}
            ${RECORDING_ON ? row('record', 'record', 'Record') : ''}
            ${row('share-app', 'share', 'Share')}
          </div>
          <div class="gn-card">
            ${row('split', 'sidebar', IS_PANE || this.split?.isOpen ? 'Close split' : 'Split screen')}
            ${row('clean', 'hide', 'Clean screen')}
            ${isInstalled() ? row('tbedit', 'settings', 'Toolbar', { more: true }) : row('install', 'download', 'Install')}
            ${isInstalled() ? '' : row('tbedit', 'settings', 'Edit toolbar', { more: true })}
          </div>
          <button class="mt-wide ${store.settings.subject ? 'on' : ''}" data-act="subject" aria-pressed="${!!store.settings.subject}">${icon('atom', 18)} Subject shapes</button>
          <div class="gn-card">${row('settings-page', 'settings', 'Settings', { more: true })}</div>
          <div class="mt-foot"><button data-act="privacy">Privacy</button>·<button data-act="terms">Terms</button><span>v ${BUILD_TIME}</span></div>`;
        pop.onchange = (e) => {
          const el = e.target as HTMLInputElement;
          if (el.dataset.set) store.setSettings({ [el.dataset.set]: el.checked });
          if (el.dataset.set === 'fastInk') fastInkOn(el.checked);
          if (el.dataset.set === 'motion') applyMotion();
          if (el.dataset.bgpick !== undefined) {
            this.setBoard({ bg: el.value });
            this.fillPopover();
          }
        };
        break;
      }
    }
  }

  /** One row of a list menu: icon and name (highlighted when `on`). */
  private menuItem(act: string, ic: string, label: string, on = false): string {
    return `<button class="pm-item ${on ? 'on' : ''}" data-act="${act}" role="menuitem">${icon(ic, 22)}<span>${label}</span></button>`;
  }


  private flowerPickedAt = 0;
  /**
   * Colour flower: while the finger (or mouse) moves over it, a big bubble above the finger shows the colour under it,
   * live; lifting the finger on a colour picks it. Mouse hover shows the bubble without picking. Only runs while open.
   */
  private wireFlower(box: HTMLElement): void {
    const svg = box.querySelector('.pt-flower') as SVGSVGElement;
    const loupe = box.querySelector('.pt-loupe') as HTMLElement;
    const hl = svg.querySelector('.pt-hl') as SVGPathElement;
    const label = loupe.querySelector('b') as HTMLElement;
    const chosen = box.querySelector('.pt-chosen i') as HTMLElement;
    const chosenHex = box.querySelector('.pt-chosen b') as HTMLElement;
    const before = chosen.style.getPropertyValue('--c'), beforeHex = chosenHex.textContent;
    const calm = document.documentElement.classList.contains('lite') || calmMotion();
    let hov: SVGElement | null = null, down = false, raf = 0, lx = 0, ly = 0;
    const show = (on: boolean) => loupe.classList.toggle('show', on);
    // the bubble moves once per frame, however many pointer events arrive
    const place = () => {
      raf = 0;
      loupe.style.transform = `translate3d(${lx}px, ${ly}px, 0)`;
    };
    const at = (e: PointerEvent): string | null => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const p = el && svg.contains(el) ? (el.closest('[data-wc]') as SVGElement | null) : null;
      if (p !== hov) {
        hov = p;
        // the petal under the finger lifts: a spare petal on top takes its shape and colour (the others are untouched)
        if (p && p.tagName === 'path') {
          hl.setAttribute('d', p.getAttribute('d')!);
          hl.setAttribute('fill', p.dataset.wc!);
          hl.classList.add('on');
          if (!calm) hl.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.38)' }], { duration: 140, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
        } else hl.classList.remove('on');
      }
      if (!p) {
        show(false);
        return null;
      }
      const c = p.dataset.wc!;
      const r = box.getBoundingClientRect();
      lx = e.clientX - r.left;
      ly = e.clientY - r.top;
      if (!loupe.classList.contains('show')) place();
      else if (!raf) raf = requestAnimationFrame(place);
      show(true);
      loupe.style.setProperty('--c', c);
      label.textContent = c.toUpperCase();
      // the Chosen box beside the flower (never under the finger) shows the colour live
      chosen.style.setProperty('--c', c);
      chosenHex.textContent = c.toUpperCase();
      return c;
    };
    svg.addEventListener('pointerdown', (e) => {
      down = true;
      svg.setPointerCapture?.(e.pointerId);
      at(e);
    });
    svg.addEventListener('pointermove', (e) => {
      if (down || e.pointerType === 'mouse') at(e);
    });
    const end = (e: PointerEvent, pick: boolean) => {
      if (!down) return;
      down = false;
      const c = pick ? at(e) : null;
      show(false);
      if (!c) {
        chosen.style.setProperty('--c', before);
        chosenHex.textContent = beforeHex;
        return;
      }
      navigator.vibrate?.(8);
      this.flowerPickedAt = performance.now();
      store.setTool(store.tool.penStyle === 'highlighter' ? { hlColor: c } : { color: c });
      this.wheelCalm = true; // the flower stays open so the chosen colour shows (owner, 2026-12-07)
      this.fillPopover();
      this.placePenPop();
    };
    svg.addEventListener('pointerup', (e) => end(e, true));
    svg.addEventListener('pointercancel', (e) => end(e, false));
    svg.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !down) {
        hov = null;
        hl.classList.remove('on');
        show(false);
        chosen.style.setProperty('--c', before);
        chosenHex.textContent = beforeHex;
      }
    });
  }

  /** The pen menu grew or shrank (colour flower opened or closed): keep it on the toolbar and on screen. */
  private placePenPop(): void {
    const a = this.toolbar.querySelector(`${this.popFromHex ? '.hexdock ' : ''}[data-tool="pen"],${this.popFromHex ? '.hexdock ' : ''}[data-pop="pen"]`) as HTMLElement | null;
    if (a) this.positionPopover(a);
  }

  /** Tray state: sliders open; the pen just picked (it rises with a short animation, only on that render). */
  private penLift = '';
  private penWheel = false;
  /** The flower was drawn again after a pick: no bloom this time (it opened already). */
  private wheelCalm = false;
  /** The pen bar shows the teacher's three pens; the arrow opens all of them (owner, 2026-12-01: ten looked confusing). */
  private penMore = false;
  /** The Menu shows its Settings page (back to the list with ‹ Menu); which way the page just turned. */
  private menuSettings = false;
  /** Edit toolbar: which buttons the one list sets, the toolbar's or the floating hexagon's. */
  private tbeMode: 'toolbar' | 'hex' = 'toolbar';
  private menuTurn: '' | 'fwd' | 'back' = '';

  /** The three quick sizes for the pen in use (the teacher's own, or the starting ones). */
  private sizePresets(): number[] {
    const hl = store.tool.penStyle === 'highlighter';
    const own = store.settings.sizePresets?.[hl ? 'hl' : 'pen'];
    return own?.length === 3 ? own : SIZE_PRESETS[hl ? 'hl' : 'pen'];
  }

  /** Marks the quick size that matches the size now in use (none when the slider sits between them). */
  /** Points of the sample line (220 x 40 box) with the pressure of a real stroke: light, pressed, light. */
  private static readonly PREVIEW_PTS = (() => {
    const out: number[] = [];
    const bez = (p0: number[], p1: number[], p2: number[], p3: number[], t: number) =>
      [0, 1].map((k) => (1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * p1[k] + 3 * (1 - t) * t * t * p2[k] + t ** 3 * p3[k]);
    const segs = [[[16, 28], [44, 6], [70, 6], [96, 20]], [[96, 20], [122, 34], [150, 36], [204, 12]]];
    segs.forEach((sg, si) => {
      for (let i = si ? 1 : 0; i <= 24; i++) {
        const t = i / 24, u = (si + t) / 2;
        const [x, y] = bez(sg[0], sg[1], sg[2], sg[3], t);
        out.push(x, y, 0.3 + 0.6 * Math.sin(Math.PI * Math.min(1, u * 1.15)));
      }
    });
    return out;
  })();

  /** A sample line in the pen's colour, size and kind, on the page's own colour: how the pen will write. */
  private penPreview(): string {
    const t = store.tool;
    const name = PEN_TYPES.find(([k]) => k === t.penStyle)?.[1] ?? '';
    requestAnimationFrame(() => this.updatePenPreview(this.previewWrite));
    this.previewWrite = false;
    return `<div class="pt-prevbox"><canvas class="pt-prev" aria-hidden="true"></canvas><span class="pt-pname">${esc(name)}</span></div>`;
  }

  /** True when the next sample line should write itself in (a new pen was picked). */
  private previewWrite = false;
  private previewAnim = 0;

  /**
   * Draw the sample line with the real pen (colour, size, kind; live while the slider moves or a colour is picked).
   * `write`: the line writes itself in over ~0.25 s, so picking a pen feels like trying it. Only on a pick, never
   * while writing; plain on classroom boards and with calm motion.
   */
  private updatePenPreview(write = false): void {
    const cv = this.popover?.querySelector<HTMLCanvasElement>('canvas.pt-prev');
    if (!cv || !cv.clientWidth) return;
    const t = store.tool, hl = t.penStyle === 'highlighter';
    const name = cv.parentElement?.querySelector('.pt-pname');
    if (name) name.textContent = PEN_TYPES.find(([k]) => k === t.penStyle)?.[1] ?? '';
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) [cv.width, cv.height] = [w, h];
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    // how much wider than its size each pen draws, so even the broad brushes fit the 40 px box
    const grow: Record<string, number> = { brush: 2.6, inkbrush: 3.4, watercolor: 2.8, marker: 1.9, fountain: 1.3, calligraphy: 1.8, crayon: 1.6 };
    const size = Math.max(1, Math.min((hl ? t.hlSize : t.size) * 0.8, 26 / (grow[t.penStyle] ?? 1)));
    const color = hl ? t.hlColor : t.color;
    cv.dataset.stroke = color;
    cv.dataset.width = String(size);
    const all = App.PREVIEW_PTS;
    const draw = (upto: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = store.page.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.setTransform(w / 220, 0, 0, h / 40, 0, 0);
      const n = Math.max(2, Math.round(upto * (all.length / 3)));
      drawPathEl(ctx, { id: '', type: 'path', pts: all.slice(0, n * 3), style: t.penStyle, color, size, opacity: 1 });
    };
    cancelAnimationFrame(this.previewAnim);
    const still = !write || calmMotion() || document.documentElement.classList.contains('lite');
    if (still) return draw(1);
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 260);
      draw(1 - (1 - k) ** 2);
      if (k < 1) this.previewAnim = requestAnimationFrame(step);
    };
    step();
  }

  private markSizes(v: number): void {
    this.updatePenPreview();
    const p = this.sizePresets();
    this.popover?.querySelectorAll<HTMLElement>('.pt-sz').forEach((b, i) => b.classList.toggle('on', Math.abs(p[i] - v) < 0.05));
  }

  /** A quick size tapped: the pen takes it and the slider's knob glides there (a short tween, only on the tap). */
  private pickSize(i: number): void {
    const hl = store.tool.penStyle === 'highlighter';
    const to = this.sizePresets()[i];
    const from = hl ? store.tool.hlSize : store.tool.size;
    store.setTool(hl ? { hlSize: to } : { size: to });
    this.markSizes(to);
    const el = this.popover?.querySelector('[data-pensize]') as HTMLInputElement | null;
    if (!el) return;
    const set = (v: number) => {
      el.value = String(v);
      el.style.setProperty('--p', sliderPct(v, Number(el.min), Number(el.max)));
    };
    if (calmMotion()) return set(to);
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 220);
      set(from + (to - from) * (1 - (1 - k) ** 3));
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** A quick size held down: it keeps the size in use now (for this kind of pen). */
  private keepSize(i: number): void {
    const hl = store.tool.penStyle === 'highlighter';
    const v = Math.round((hl ? store.tool.hlSize : store.tool.size) * 10) / 10;
    const list = this.sizePresets().slice();
    list[i] = v;
    store.setSettings({ sizePresets: { ...store.settings.sizePresets, [hl ? 'hl' : 'pen']: list } });
    const b = this.popover?.querySelectorAll<HTMLElement>('.pt-sz')[i];
    if (b) {
      b.setAttribute('aria-label', `Size ${v}`);
      (b.firstElementChild as HTMLElement).style.setProperty('--d', `${sizeDot(v, hl ? 60 : 40)}px`);
      b.classList.remove('kept');
      void b.offsetWidth;
      b.classList.add('kept');
    }
    this.markSizes(v);
    toast('Size kept on this button');
  }

  /** The three starred pens (in the bar's order); a default set until the teacher picks. */
  private favPens(): string[] {
    const known = new Set(PEN_TYPES.map(([k]) => k as string));
    const f = (store.settings.favPens ?? []).filter((k) => known.has(k));
    return f.length ? f : ['pen', 'fineliner', 'highlighter'];
  }

  /** The panel beside the pens: ten colour circles and the size slider (and the colour flower above, when open). */
  private penSide(): string {
    const t = store.tool;
    const hl = t.penStyle === 'highlighter';
    const color = hl ? t.hlColor : t.color;
    const size = hl ? t.hlSize : t.size;
    const cols = hl ? HL_COLORS : BAR_COLORS;
    return `${this.penWheel ? `<div class="pt-wheelbox${this.wheelCalm ? ' calm' : ''}">
              <div class="pt-chosen" aria-live="polite"><i style="--c:${color}"></i><b>${color.toUpperCase()}</b><span>Chosen</span></div>
              ${colorWheelSvg(color)}
              <div class="pt-xcols" role="group" aria-label="More colours">${EXTRA_COLORS.map((c) => `<button class="pt-xc${c === color.toLowerCase() ? ' on' : ''}" style="--c:${c}" data-wc="${c}" aria-label="${c}"></button>`).join('')}<button class="pt-drop" data-dropper title="Pick a colour from the page" aria-label="Pick a colour from the page">${DROPPER}</button></div>
              <div class="pt-loupe"><i></i><b></b></div></div>` : ''}
            <div class="pt-cpanel">
              ${this.penPreview()}
              <div class="swatches pt-cols">${cols.map((c) => `<button class="pt-col ${c === color ? 'on' : ''}" style="--c:${c}" data-color="${c}" aria-label="${c}"></button>`).join('')}<button class="pt-col pt-wheel${cols.includes(color) || this.penWheel ? '' : ' on'}${this.penWheel ? ' open' : ''}" data-wheel aria-expanded="${this.penWheel}" aria-label="More colours"></button></div>
              <div class="pt-sizes" role="group" aria-label="Quick sizes">${this.sizePresets().map((s, i) => `<button class="pt-sz${Math.abs(s - size) < 0.05 ? ' on' : ''}" data-psz="${i}" aria-label="Size ${s}" title="Tap for this size · hold to keep the size you have now"><i style="--d:${sizeDot(s, hl ? 60 : 40)}px"></i></button>`).join('')}</div>
              <div class="pt-opts n3-size">
                <input type="range" id="pen-size" min="1" max="${hl ? 60 : 40}" step="0.1" value="${size}" style="--p:${sliderPct(size, 1, hl ? 60 : 40)}" data-pensize aria-label="Size">
              </div>
            </div>`;
  }

  /**
   * A pen picked in the tray: the old pen slides back in and the new one slides out together (the pens stay, so the
   * slide is one smooth move), and only the colour panel is drawn again. False when the strip must change (a pen
   * that is not one of the three leaves the short list): then the whole tray is drawn again.
   */
  private pickPenInPlace(prev: string, next: string): boolean {
    const pop = this.popover;
    const strip = pop?.querySelector('.pt-pens');
    const side = pop?.querySelector('.pt-side') as HTMLElement | null;
    if (!pop || !strip || !side || (!this.penMore && !this.favPens().includes(prev))) return false;
    for (const b of strip.querySelectorAll<HTMLElement>('.pt-pen')) {
      const on = b.dataset.style === next;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
    side.innerHTML = this.penSide();
    if (this.penWheel) this.wireFlower(side.querySelector('.pt-wheelbox') as HTMLElement);
    return true;
  }

  /**
   * The pens lie in a column, tip right; the pen in use slides out. A short teal clip marks the teacher's three pens
   * (press and hold a pen to add or remove it); the arrow at the bottom shows all ten or only those three.
   */
  private trayPens(): string {
    const t = store.tool;
    const fav = this.favPens();
    const list = this.penMore ? PEN_TYPES : PEN_TYPES.filter(([k]) => fav.includes(k) || k === t.penStyle);
    const pens = list.map(([k, n], i) => {
      const on = t.penStyle === k;
      const f = fav.includes(k);
      const col = k === 'highlighter' ? t.hlColor : on ? t.color : (t.penColors[k as PenKind] ?? '#f2f2f0');
      // the star button stays for keyboards and screen readers (it shows only when focused); fingers press and hold
      return `<span class="pt-slot" style="--i:${i}"><button class="pt-pen${on ? ' on' : ''}${this.penLift === k ? ' rise' : ''}" data-style="${k}" title="${n}" aria-label="${n}" role="option" aria-selected="${on}">${penSvg(k as PenKind, col, f)}</button><button class="pt-fav${f ? ' on' : ''}" data-fav="${k}" aria-pressed="${f}" aria-label="${f ? `Take ${n} out of my three pens` : `Make ${n} one of my three pens`}">${f ? '★' : '☆'}</button></span>`;
    }).join('');
    const more = PEN_TYPES.length - list.length;
    return `${pens}<button class="pt-more${this.penMore ? ' open' : ''}" style="--i:${list.length}" data-penmore aria-expanded="${this.penMore}" title="${this.penMore ? 'Show only my three pens' : 'More pens'}" aria-label="${this.penMore ? 'Show only my three pens' : `${more} more pens`}"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="${this.penMore ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/></svg>${this.penMore ? '' : `<b>+${more}</b>`}</button>`;
  }

  /**
   * The arrow at the foot of the strip: all ten pens, or back to the three. The strip grows upward (or shrinks) smoothly:
   * its top is uncovered (clip), the pens that stay glide to their new places and the others slide in (or out) at
   * the side. Only clip, moves and opacity, so it stays cheap on classroom boards.
   */
  /**
   * The colour flower opens and closes smoothly: it rises and grows from the colour circles below it, and on close it
   * sinks and fades before it is taken away. Only the colour panel is drawn again (the pens stay); opacity and a small
   * move/scale only, nothing under reduced motion.
   */
  private wheelBusy = false;
  private togglePenWheel(): void {
    const pop = this.popover;
    const side = pop?.querySelector('.pt-side') as HTMLElement | null;
    if (this.wheelBusy) return;
    const redraw = () => {
      this.wheelCalm = false;
      if (!pop || !side) return void (this.fillPopover(), this.placePenPop());
      pop.classList.toggle('wheel', this.penWheel);
      side.innerHTML = this.penSide();
      if (this.penWheel) this.wireFlower(side.querySelector('.pt-wheelbox') as HTMLElement);
      this.placePenPop();
    };
    const still = calmMotion();
    const box = side?.querySelector('.pt-wheelbox') as HTMLElement | null;
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    if (this.penWheel) {
      this.penWheel = false;
      if (still || !box?.animate) return redraw();
      this.wheelBusy = true;
      side!.querySelector('.pt-wheel')?.classList.remove('open');
      const a = box.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px) scale(0.96)' }], { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
      a.onfinish = a.oncancel = () => {
        this.wheelBusy = false;
        if (this.popover === pop && pop?.isConnected) redraw();
      };
      return;
    }
    this.penWheel = true;
    redraw();
    const nb = this.popover?.querySelector('.pt-wheelbox') as HTMLElement | null;
    if (still || !nb?.animate) return;
    nb.style.transformOrigin = '50% 100%';
    nb.animate([{ opacity: 0, transform: 'translateY(16px) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: ease });
  }

  private penMoreBusy = false;
  private togglePenMore(): void {
    if (this.penMoreBusy) return;
    const strip = this.popover?.querySelector('.pt-pens') as HTMLElement | null;
    const still = calmMotion();
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const kinds = (el: Element) => [...el.querySelectorAll<HTMLElement>('.pt-pen')].map((b) => b.dataset.style!);
    const clipAt = (el: HTMLElement, top: number) => `inset(${top - 10}px -44px -10px 0 round ${getComputedStyle(el).borderTopLeftRadius})`;
    if (!this.penMore) {
      // open: draw the long strip, then start it as it was and let it grow
      const before = strip ? kinds(strip) : [];
      this.penMore = true;
      this.fillPopover();
      this.placePenPop();
      const s2 = this.popover?.querySelector('.pt-pens') as HTMLElement | null;
      if (!s2 || still || !before.length) return;
      const slots = [...s2.querySelectorAll<HTMLElement>('.pt-slot')];
      const h = slots[0]?.offsetHeight ?? 0, n = slots.length, gap = (n - before.length) * h;
      s2.animate([{ clipPath: clipAt(s2, gap) }, { clipPath: clipAt(s2, 0) }], { duration: 360, easing: ease });
      let j = 0;
      slots.forEach((sl, i) => {
        const k = sl.querySelector<HTMLElement>('.pt-pen')!.dataset.style!;
        const o = before.indexOf(k);
        if (o >= 0) sl.animate([{ translate: `0 ${(n - before.length + o - i) * h}px` }, { translate: '0 0' }], { duration: 360, easing: ease });
        else sl.animate([{ opacity: 0, translate: '-18px 0' }, { opacity: 1, translate: '0 0' }], { duration: 300, delay: 60 + j++ * 22, easing: ease, fill: 'backwards' });
      });
      return;
    }
    // close: the pens that leave slide out, the others glide down to where the short strip has them, the top closes;
    // then the short strip is drawn (it looks the same at that moment)
    this.penMore = false;
    if (!strip || still) {
      this.fillPopover();
      this.placePenPop();
      return;
    }
    const fav = this.favPens(), cur = store.tool.penStyle;
    const slots = [...strip.querySelectorAll<HTMLElement>('.pt-slot')];
    const keep = slots.filter((sl) => { const k = sl.querySelector<HTMLElement>('.pt-pen')!.dataset.style!; return fav.includes(k) || k === cur; });
    const h = slots[0]?.offsetHeight ?? 0, n = slots.length, gap = (n - keep.length) * h;
    this.penMoreBusy = true;
    const anims = [strip.animate([{ clipPath: clipAt(strip, 0) }, { clipPath: clipAt(strip, gap) }], { duration: 280, easing: ease, fill: 'forwards' })];
    slots.forEach((sl, i) => {
      const r = keep.indexOf(sl);
      anims.push(r >= 0
        ? sl.animate([{ translate: '0 0' }, { translate: `0 ${(n - keep.length + r - i) * h}px` }], { duration: 280, easing: ease, fill: 'forwards' })
        : sl.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: '-18px 0' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }));
    });
    Promise.all(anims.map((a) => a.finished)).catch(() => {}).finally(() => {
      this.penMoreBusy = false;
      if (!this.popover || this.penMore) return;
      this.fillPopover();
      this.placePenPop();
    });
  }

  /** Add a pen to the teacher's three, or take it out (three at most, one at least). */
  private toggleFavPen(k: string): void {
    const cur = this.favPens();
    let f = cur.filter((x) => x !== k);
    const name = PEN_TYPES.find(([x]) => x === k)?.[1] ?? k;
    if (f.length === cur.length) {
      if (cur.length >= 3) return void toast('You already have three pens. Press and hold one of them to take it out first.', 3000);
      f = [...cur, k];
      toast(`${name}: now one of your three pens`, 1800);
    } else {
      if (!f.length) return void toast('Keep at least one pen.', 2200);
      toast(`${name}: taken out of your three pens`, 1800);
    }
    const order = PEN_TYPES.map(([x]) => x as string);
    store.setSettings({ favPens: f.sort((a, b) => order.indexOf(a) - order.indexOf(b)) });
    this.fillPopover();
    this.placePenPop();
  }

  /** Press and hold a pen in the tray (half a second, finger still) to add it to the three or take it out. */
  private penHoldAt = 0;
  /** Which button was held (only its own click, which ends the hold, is ignored; the tray may be drawn again). */
  private penHoldKey = '';
  private wirePenHold(pop: HTMLElement): void {
    if (pop.dataset.hold) return;
    pop.dataset.hold = '1';
    let timer = 0, x = 0, y = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    pop.addEventListener('pointerdown', (e) => {
      const pen = (e.target as Element).closest('.pt-pen, .pt-sz') as HTMLElement | null;
      stop();
      if (!pen || !pop.classList.contains('pop-tray')) return;
      x = e.clientX; y = e.clientY;
      timer = window.setTimeout(() => {
        timer = 0;
        this.penHoldAt = performance.now();
        this.penHoldKey = pen.dataset.style ?? `sz${pen.dataset.psz}`;
        navigator.vibrate?.(12);
        if (pen.dataset.psz !== undefined) this.keepSize(Number(pen.dataset.psz));
        else this.toggleFavPen(pen.dataset.style!);
      }, 500);
    });
    pop.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 8) stop(); });
    pop.addEventListener('pointerup', stop);
    pop.addEventListener('pointercancel', stop);
    pop.addEventListener('contextmenu', (e) => { if ((e.target as Element).closest('.pt-pen, .pt-sz')) e.preventDefault(); });
  }

  private onPopoverClick(e: MouseEvent): void {
    if (performance.now() - this.flowerPickedAt < 450) return; // the finger just picked on the flower
    // the phone's late click from the tap that opened this menu (it opened under the finger): not a choice
    if (e.isTrusted && performance.now() - this.popOpenedAt < 350 && e.detail <= 1 && (e as PointerEvent).pointerType !== 'mouse') return;
    const petal = (e.target as Element).closest('[data-wc]') as SVGElement | null;
    if (petal) {
      const c = petal.dataset.wc!;
      store.setTool(store.tool.penStyle === 'highlighter' ? { hlColor: c } : { color: c });
      this.wheelCalm = true; // the flower stays open so the chosen colour shows (owner, 2026-12-07)
      this.fillPopover();
      this.placePenPop();
      return;
    }
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b) return;
    const d = b.dataset;
    const t = store.tool;
    if (d.wheel !== undefined) return void this.togglePenWheel();
    if (d.elput || d.eldel) {
      void import('./elements').then(async (m) => {
        const list = await m.listElements();
        const x = list.find((e) => e.id === (d.elput ?? d.eldel));
        if (!x) return;
        if (d.elput) {
          this.closePopover();
          m.placeElement(x, this.board);
        } else {
          await m.removeElement(x.id);
          toast(`${x.name} removed from My elements`);
          this.fillPopover();
        }
      });
      return;
    }
    if (d.dropper !== undefined) {
      this.closePopover();
      return this.startDropper();
    }
    if (d.penmore !== undefined) {
      this.togglePenMore();
      return;
    }
    if (d.fav) return void this.toggleFavPen(d.fav);
    if (d.psz !== undefined) {
      if (this.penHoldKey === `sz${d.psz}` && performance.now() - this.penHoldAt < 700) return; // the click that ends a press-and-hold
      return this.pickSize(Number(d.psz));
    }
    if (d.style) {
      if (this.penHoldKey === d.style && performance.now() - this.penHoldAt < 700) return; // the click that ends a press-and-hold
      if (d.style === t.penStyle) return;
      const prev = t.penStyle;
      this.previewWrite = true;
      store.setTool({ penStyle: d.style as ToolState['penStyle'] });
      if (this.pickPenInPlace(prev, d.style)) return;
      this.penLift = d.style;
      this.fillPopover();
      this.placePenPop();
      return;
    }
    else if (d.color) store.setTool(t.penStyle === 'highlighter' ? { hlColor: d.color } : { color: d.color });
    else if (d.scolor) store.setTool({ shapeColor: d.scolor });
    else if (d.emode) store.setTool({ eraserMode: d.emode as 'point' });
    else if (d.fillc) store.setTool({ fillColor: d.fillc });
    else if (d.tapec) store.setTool({ tapeColor: d.tapec });
    else if (d.laserc) store.setTool({ laserColor: d.laserc });
    else if (d.lblink) store.setTool({ laserBlink: d.lblink === '1' });
    else if (d.link) {
      const ink = d.link === '1';
      store.setTool({ laserInk: ink, ...(ink && (store.tool.laserStay ?? 0.8) < 2 ? { laserStay: 3 } : {}) });
      this.fillPopover();
    }
    else if (d.shape) {
      store.setTool({ shape: d.shape as ShapeKind, tool: 'shape' });
      this.closePopover();
      return;
    } else if (d.tnew) {
      store.setSettings({ tableTheme: d.tnew });
      this.fillPopover();
      return;
    } else if (d.tr) {
      const tbl = makeTable(this.board, Number(d.tr), Number(d.tc));
      this.closePopover();
      store.addEls([tbl]);
      store.setTool({ tool: 'select' });
      store.select([tbl.id]);
      this.tableEditor.open(tbl, 0, 0);
      return;
    } else if (d.tbemode) {
      // Edit toolbar: the one list of buttons works for the toolbar or for the floating hexagon
      this.tbeMode = d.tbemode as 'toolbar' | 'hex';
      this.fillPopover();
      const a = this.toolbar.querySelector('[data-pop=menu]') as HTMLElement | null;
      if (a && this.popover) this.positionPopover(a);
      return;
    } else if (d.tbsimple !== undefined) {
      store.setSettings({ tbHidden: [...SIMPLE_HIDDEN], tbShown: [] });
      this.fillPopover();
      return;
    } else if (d.tbreset !== undefined) {
      store.setSettings({ tbHidden: [], tbShown: [...TB_OPT_IN] });
      this.fillPopover();
      return;
    } else if (d.tbstick !== undefined) {
      // Back onto the edge the bar is nearest to.
      store.setSettings({ tbPos: tbEdge(), tbY: undefined });
      this.applyScale(true);
      this.fillPopover();
      return;
    } else if (d.tbalign) {
      store.setSettings({ tbAlign: d.tbalign as 'middle' | 'sides' });
      this.applyScale(true);
      this.fillPopover();
      return;
    } else if (d.tbpos) {
      this.setToolbarPos(d.tbpos as 'bottom' | 'top');
      this.fillPopover();
      return;
    } else if (d.bg) this.setBoard({ bg: d.bg });
    else if (d.pattern) this.setBoard({ pattern: d.pattern as BgPattern });
    else if (d.act === 'settings-page' || d.act === 'menu-back') {
      // Settings opens as its own page inside the Menu, and ‹ Menu comes back (the menu stays open)
      this.menuSettings = d.act === 'settings-page';
      this.menuTurn = this.menuSettings ? 'fwd' : 'back';
      this.fillPopover();
      const a = this.toolbar.querySelector('[data-pop=menu]') as HTMLElement | null;
      if (a && this.popover) this.positionPopover(a);
      return;
    } else if (d.act) {
      // Physics shapes off: the menu stays, so the teacher sees its button turn white
      const off = d.act === 'subject' && !!store.settings.subject;
      if (!off) this.closePopover();
      this.action(d.act);
      return;
    }
    this.fillPopover();
  }

  /** Sliders update live without rebuilding the popover (so the drag is not interrupted). */
  private onPopoverInput(e: Event): void {
    const el = e.target as HTMLInputElement;
    const v = Number(el.value);
    // Write straight into the tool state: no toolbar rebuild on every tick.
    if (el.dataset.pensize !== undefined) {
      Object.assign(store.tool, store.tool.penStyle === 'highlighter' ? { hlSize: v } : { size: v });
      el.style.setProperty('--p', sliderPct(v, Number(el.min), Number(el.max)));
      this.markSizes(v);
      const prev = this.popover?.querySelector('[data-penprev]') as HTMLElement | null;
      if (prev) prev.style.width = prev.style.height = `${Math.min(26, v + 2)}px`;
    } else if (el.dataset.hexsize !== undefined) {
      store.settings.hexSize = v;
      (this.toolbar.querySelector('.hexdock') as HTMLElement).style.setProperty('--R', `${v}px`);
      store.setSettings({ hexSize: v });
    } else if (el.dataset.tby !== undefined) {
      // The bar follows the slider live; menus and the page are laid out again on release.
      store.settings.tbY = v / 100;
      this.root.setAttribute('data-tbfree', '');
      this.placeBars(this.toolbar.querySelector('.tb-left') as HTMLElement, this.toolbar.querySelector('.tb-right') as HTMLElement, this.root.classList.contains('tb-stacked'));
      store.setSettings({ tbY: v / 100 });
    } else if (el.dataset.hexop !== undefined) {
      const a = 1 - v / 100;
      (this.toolbar.querySelector('.hexdock') as HTMLElement).style.setProperty('--hexa', String(a));
      const out = this.popover?.querySelector('[data-hexopv]') as HTMLElement | null;
      if (out) out.textContent = `${v}%`;
      store.setSettings({ hexAlpha: a });
    } else if (el.dataset.shapesize !== undefined) {
      store.tool.shapeSize = v;
      const prev = this.popover?.querySelector('[data-shapeprev]') as HTMLElement | null;
      if (prev) prev.style.width = prev.style.height = `${Math.min(20, v + 3)}px`;
    } else if (el.dataset.lstay !== undefined) {
      store.tool.laserStay = v;
      const out = this.popover?.querySelector('[data-lstayv]') as HTMLElement | null;
      if (out) out.textContent = `${v.toFixed(1)} s`;
    } else if (el.dataset.fillop !== undefined) {
      store.tool.fillOpacity = 1 - v / 100;
      const out = this.popover?.querySelector('[data-fillopv]') as HTMLElement | null;
      if (out) out.textContent = `${v}%`;
    } else if (el.dataset.erasersize !== undefined) {
      store.tool.eraserSize = v;
      const prev = this.popover?.querySelector('[data-eraserprev]') as HTMLElement | null;
      if (prev) prev.style.width = prev.style.height = `${Math.min(44, v / 3.5 + 6)}px`;
    }
  }

  private setBoard(patch: { bg?: string; pattern?: BgPattern }): void {
    store.updatePage(patch);
    if (patch.bg) {
      // Keep the pen readable: white ink on a dark board, black on a light one.
      // (Ink already on the board keeps its colour.)
      const dark = isDarkColor(patch.bg);
      const whites = [PEN_WHITE, '#ffffff'], blacks = [PEN_BLACK, '#1a1a1a', '#1e293b'];
      const swap = (c: string): string | null => {
        const x = c.toLowerCase();
        if (dark && blacks.includes(x)) return PEN_WHITE;
        if (!dark && whites.includes(x)) return PEN_BLACK;
        return null;
      };
      const c = swap(store.tool.color), sc = swap(store.tool.shapeColor);
      if (c || sc) store.setTool({ ...(c ? { color: c } : {}), ...(sc ? { shapeColor: sc } : {}) });
    }
  }

  // ---------------------------------------------------------------------------
  // Actions

  action(act: string): void {
    const b = this.board;
    switch (act) {
      case 'undo':
        return b.turn('fade', () => store.undo());
      case 'redo':
        return b.turn('fade', () => store.redo());
      case 'pages':
        this.closePopover();
        this.pages.toggle();
        return;
      case 'readonly':
        this.closePopover();
        return this.toggleReadOnly();
      case 'slide': {
        const on = !store.tool.slide;
        store.setTool({ slide: on });
        if (on && store.tool.tool !== 'pen' && store.tool.tool !== 'eraser') store.setTool({ tool: 'pen' });
        return toast(
          on
            ? store.settings.penOnly
              ? 'Slide ON — pen writes, finger slides the board · pinch to zoom'
              : 'Slide ON — one finger writes, two fingers slide · mouse: right-drag or scroll slides'
            : 'Slide OFF — board fixed',
          3500,
        );
      }
      case 'zoom-reset':
        return b.fitPage(true);
      case 'prev':
        if (store.index === 0) return b.bump(1);
        return b.turn('prev', () => store.goTo(store.index - 1));
      case 'next':
        if (store.index === store.doc.pages.length - 1) {
          b.turn('new', () => store.addPage());
          toast(`Page ${store.index + 1}`);
        } else b.turn('next', () => store.goTo(store.index + 1));
        return;
      case 'page':
        b.turn('new', () => store.addPage());
        return toast(`Page ${store.index + 1}`);
      case 'clear':
        if (store.page.els.some((e) => !e.locked)) {
          store.setEls(store.page.els.filter((e) => e.locked));
          toast('Page cleared — tap Undo to bring it back');
        }
        return;
      case 'subject':
        // Physics shapes, on / off (owner, 29 Nov): on opens the class list straight away; off takes the pieces away
        if (store.settings.subject) {
          this.subject.turnOff();
          const mb = this.popover?.querySelector('[data-act=subject]');
          mb?.classList.remove('on');
          mb?.setAttribute('aria-pressed', 'false');
          return;
        }
        this.closePopover();
        this.subject.openPicker();
        return;
      case 'subject-tray':
        if (!store.settings.subject) return this.subject.openPicker();
        this.subject.toggle();
        return;
      case 'tool-laser':
      case 'tool-fade': {
        this.closePopover();
        const ink = act === 'tool-fade';
        return store.setTool({ tool: 'laser', laserInk: ink, ...(ink && (store.tool.laserStay ?? 0.8) < 2 ? { laserStay: 3 } : {}) });
      }
      case 'tool-tape':
      case 'tool-fill':
        this.closePopover();
        return store.setTool({ tool: act.slice(5) as ToolId });
      case 'paste':
        this.closePopover();
        if (!pasteElements(this.board)) toast('Nothing copied yet — select something and tap Copy');
        return;
      case 'image':
        void insertImages(b);
        return;
      case 'pdf':
        void pickFiles('application/pdf,.pdf').then(async (files) => {
          const f = files[0];
          if (!f) return;
          await this.addPdf(f);
        });
        return;
      case 'table':
        return this.togglePopover('table', this.toolbar.querySelector('[data-pop=insert]') as HTMLElement);
      case 'elements':
        return this.togglePopover('elements', this.toolbar.querySelector('[data-pop=insert]') as HTMLElement);
      case 'equation':
        this.closePopover();
        void import('./equation').then((m) => m.openEquation(this.root, b));
        return;
      case 'ruler':
      case 'protractor':
        b.instruments.toggle(act);
        if (store.tool.tool !== 'pen' && store.tool.tool !== 'shape') store.setTool({ tool: 'pen' });
        return;
      case 'compass':
        store.setTool({ tool: 'compass' });
        return toast('Drag from the centre to set the size, then drag around to draw');
      case 'timer':
        return openTimer(this.root);
      case 'poll':
        return openPoll(this.root);
      case 'spotlight':
        return toggleSpotlight(this.root);
      case 'curtain':
        return toggleCurtain(this.root.querySelector('#board') as HTMLElement);
      case 'magnifier':
        return toggleMagnifier(this.root, b);
      case 'zoomwrite':
        this.closePopover();
        void import('./zoomwrite').then(({ ZoomWrite }) => (this.zoomWrite ??= new ZoomWrite(this.root, b)).toggle());
        return;
      case 'graph':
        return openGraph(this.root, b);
      case 'calc':
        return openCalculator(this.root, b);
      case 'picker':
        return openPicker(this.root);
      case 'score':
        return openScoreboard(this.root);
      case 'multi': {
        const on = !store.settings.multiWrite;
        store.setSettings({ multiWrite: on });
        if (on && store.tool.tool !== 'pen') store.setTool({ tool: 'pen' });
        return toast(on ? 'Group writing on — many students can write at the same time (pinch zoom is off)' : 'Group writing off', 4000);
      }
      case 'open-pdf':
        void pickFiles('application/pdf,.pdf').then((files) => files[0] && this.openAsNotebook(files[0], true));
        return;
      case 'split':
        this.closePopover();
        if (IS_PANE) splitHost()?.close();
        else this.split?.toggle();
        return;
      case 'library':
        this.closePopover();
        if (this.pages.open) this.pages.toggle();
        void this.library.show();
        return;
      case 'tbedit':
        return this.togglePopover('tbedit', this.toolbar.querySelector('[data-pop=menu]') as HTMLElement);
      case 'record':
        if (RECORDING_ON || isRecording()) void toggleRecording(this.board, this.root);
        return;
      case 'open':
        // One button for a PDF or a Word file (a backup file opens here too). iPads show every file, so
        // the kind is told from the file itself.
        void pickFiles(isAppleTouch() ? '' : `.pdf,application/pdf,${OFFICE},.teachly,.pnbackup,.json,application/json,application/octet-stream`).then(async (files) => {
          const f = files[0];
          if (!f) return;
          const head = new Uint8Array(await f.slice(0, 4).arrayBuffer().catch(() => new ArrayBuffer(0))); // (one that cannot be read is told below)
          const isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf' || String.fromCharCode(...head) === '%PDF';
          if (PPT_RE.test(f.name)) return void toast(NO_PPT, 5000);
          if (isPdf || OFFICE_RE.test(f.name)) return this.openAsNotebook(f, isPdf);
          return openFile(f);
        });
        return;
      case 'backup':
        // Every notebook in one file (keep it safe: opening it later brings everything back, even after an uninstall).
        void this.withProgress('Making backup', async (p) => {
          await saveNow();
          const { backupNow } = await import('../io/backup');
          const n = await backupNow(p);
          if (n >= 0) toast(n ? `Backup of ${n} notebook${n === 1 ? '' : 's'} made. Keep the file safe: Open file brings everything back.` : 'No notebooks to back up yet', 5000);
        });
        return;
      case 'save':
        // Name it (and pick a folder): kept in My notebooks on this device.
        void saveNotebookDialog(this.root).catch(notStored);
        return;
      case 'export':
        this.closePopover();
        void import('./pdfrange').then(async ({ askPdfRange }) => {
          const total = store.doc.pages.length;
          const r = await askPdfRange(this.root, { total, current: store.index + 1, title: store.doc.title || 'Notebook', pages: store.doc.pages });
          if (r) await this.withProgress('Making PDF', (p) => exportPdf(b, r, p));
        });
        return;
      case 'shot':
        void exportScreenshot(b).then(() => toast('Screenshot saved'));
        return;
      case 'export-png':
        void exportPng(b).then(() => toast(`Picture of page ${store.index + 1} saved`));
        return;
      case 'guide':
        this.closePopover();
        void import('./guide').then((m) => m.openGuide(this.root));
        return;
      case 'speedcheck':
        this.closePopover();
        void import('./speedcheck').then((m) => m.speedCheck(this.root, this.board));
        return;
      case 'privacy':
      case 'terms':
        this.closePopover();
        showLegal(this.root, act);
        return;
      case 'share-app':
        void shareApp();
        return;
      case 'install':
        void installApp(this.root);
        return;
      case 'clean':
        this.closePopover();
        return this.cleanScreen(true);
    }
  }

  /**
   * My notebooks ▸ + ▸ Import files: every file becomes its own notebook. A PDF or a picture gives the pages its own
   * shape (an A4 PDF makes A4 pages); a Word file opens as a notebook too; a Physica Notes file opens as it was saved.
   * The last one stays open behind My notebooks (unless the teacher has opened another one meanwhile: then the rest is
   * made without taking them away from it). Gives the names of those that could not be opened.
   */
  async importAsNotebooks(files: File[]): Promise<string[]> {
    const bad: string[] = [];
    let here = store.doc.id; // (what is on the screen because of this: once the teacher opens another one, that stays)
    for (const f of files) {
      const name = f.name.replace(/\.\w+$/, '') || 'Notebook';
      const kind = f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : f.type.startsWith('image/') ? 'img' : OFFICE_RE.test(f.name) ? 'word' : /\.(teachly|json|pnbackup)$/i.test(f.name) ? 'nb' : '';
      if (!kind) {
        toast(PPT_RE.test(f.name) ? NO_PPT : notHere(f.name), 4500);
        bad.push(f.name);
        continue;
      }
      await saveNow();
      const show = store.doc.id === here;
      if (kind === 'nb') {
        if (!(await openFile(f, show))) bad.push(f.name);
        else if (show) here = store.doc.id;
      } else {
        const nb = await newNotebook(name, '#ffffff');
        const ok = await this.fillNew(nb, show, () =>
          kind === 'pdf'
            ? this.withProgress(`Opening ${name}`, (p) => importPdf(this.board, f, p, undefined, true, nb))
            : kind === 'img'
              ? this.withProgress(`Opening ${name}`, () => importImagePage(this.board, f, nb))
              : this.openWord(f, nb));
        if (!ok) bad.push(f.name);
        else if (show) here = nb.id;
      }
      await saveNow();
    }
    return bad;
  }

  /** A Word (.docx) file: its pages become pages to write on. */
  private openWord(f: File, into?: Doc): Promise<void> {
    if (/\.doc$/i.test(f.name)) {
      toast('Old .doc files cannot be opened: save it as .docx or PDF first', 5000);
      return Promise.resolve();
    }
    return this.withProgress('Opening Word file', (p) => import('../io/word').then((m) => m.importDocx(this.board, f, p, into)));
  }

  /**
   * Where a PDF added to this notebook goes: a notebook with pages asks (at the end, after this page, or at the start);
   * an empty notebook just takes it. Undefined = the usual place, null = cancelled.
   */
  /**
   * Add a PDF to this notebook so that its pages ARE the notebook's pages (not pictures pasted on pages of another
   * shape). A notebook with nothing written in it takes the PDF's shape; otherwise the teacher chooses where the pages
   * go, and when the shapes differ the first choice is to open the PDF as its own notebook (pages exactly like it).
   */
  private async addPdf(f: File): Promise<void> {
    if (await bringPdfBack(f)) return;
    const pages = store.doc.pages;
    const name = f.name.replace(/\.pdf$/i, '');
    if (pages.every((p) => p.els.length === 0)) {
      // nothing written yet: the PDF's pages become this notebook's pages, in their own shape
      store.commit([newPage(store.page.bg, 'none')], 0);
      return this.withProgress('Opening PDF', (p) => importPdf(this.board, f, p, undefined, true));
    }
    // every PDF page keeps its own shape wherever it goes, so it can simply be added to this notebook
    const at = await askPdfPlace(this.root, { current: store.index + 1, total: pages.length, name });
    if (at === null) return;
    if (at === -1) {
      // its own notebook (the current one stays in My notebooks)
      await saveNow();
      store.loadDoc(await newNotebook(name, store.page.bg));
      return this.withProgress('Opening PDF', (p) => importPdf(this.board, f, p, undefined, true));
    }
    return this.withProgress('Opening PDF', (p) => importPdf(this.board, f, p, at));
  }

  private async withProgress(label: string, fn: (p: (d: number, t: number) => void) => Promise<void>): Promise<void> {
    const el = document.createElement('div');
    el.className = 'progress-toast';
    el.setAttribute('role', 'status');
    el.innerHTML = '<span class="pt-row"><b></b><small></small></span><i class="pt-bar wait"><u></u></i>';
    (el.querySelector('b') as HTMLElement).textContent = `${label}…`;
    const count = el.querySelector('small') as HTMLElement, bar = el.querySelector('.pt-bar') as HTMLElement;
    this.root.appendChild(el);
    try {
      // The bar fills as the work goes (a soft moving stripe until the first step is known).
      await fn((d, t) => {
        count.textContent = `${d} / ${t}`;
        bar.classList.remove('wait');
        bar.style.setProperty('--p', String(t ? Math.min(1, d / t) : 0));
      });
      bar.classList.remove('wait');
      bar.style.setProperty('--p', '1');
    } catch (e) {
      // Physica Notes was updated while this page stayed open: the part that opens
      // PDF / Word / files is a newer file now. Save, reload once (the
      // lesson comes back as it was), then ask to open the file again.
      if (isStaleCode(e) && reloadForUpdate()) return;
      toast(whyNot(e), 6000);
    } finally {
      fadeOut(el, 220);
    }
  }

  // ---------------------------------------------------------------------------
  // Properties bar for the selected item(s)

  private renderProps(): void {
    const bar = this.props;
    if (this.widthPreview) return this.positionProps();
    const els = store.selectedEls();
    const tool = store.tool.tool;
    if (!els.length || (tool !== 'select' && tool !== 'shape')) {
      bar.hidden = true;
      return;
    }
    const paths = els.filter((e): e is PathEl => e.type === 'path');
    const texts = els.filter((e) => e.type === 'text');
    const tables = els.filter((e): e is TableEl => e.type === 'table');
    const table = els.length === 1 ? tables[0] : undefined;
    const tapes = els.filter((e) => e.type === 'tape');
    const colorable = paths.length + texts.length + tables.length + tapes.length > 0;
    // Shapes, tables and any hand-drawn line (its loop is filled) can be filled.
    const canFill = (p: PathEl) => p.closed || (p.style !== 'shape' && p.style !== 'highlighter' && p.pts.length >= 9);
    const fillable = paths.some(canFill) || tables.length > 0;
    const first = (paths[0] ?? texts[0] ?? tables[0] ?? tapes[0]) as { color: string } | undefined;
    const color = first?.color ?? null;
    // Thickness is shown in the same units as the pen slider.
    const width = (paths[0]?.size ?? 0) / inkScale();
    const fill = paths.find(canFill)?.fill ?? tables[0]?.fill ?? null;
    const sec = this.propSection;
    const pinned = els.some((e) => e.pinned);

    let panel = '';
    // One "Style" panel holds the colour, the thickness and the fill together (owner, 2026-12-01: one button for the three).
    if (sec === 'style') {
      const part = (title: string, body: string) => `<div class="pv-part"><div class="pv-title">${title}</div>${body}</div>`;
      if (colorable) panel += part('Colour', this.swatches(boardColors(), color, 'pcolor'));
      if (paths.length)
        panel += part('Thickness', `<div class="width-row"><input type="range" id="prop-width" min="1" max="100" value="${Math.round(width)}" data-pwidth><span class="width-val">${Math.round(width)}</span></div>
        <div class="sizes">${[2, 6, 14, 40].map((s) => `<button class="size ${Math.round(width) === s ? 'on' : ''}" data-pw="${s}" aria-label="Thickness ${s}"><span style="width:${Math.min(22, 3 + s * 0.5)}px;height:${Math.min(22, 3 + s * 0.5)}px;background:var(--text)"></span></button>`).join('')}</div>`);
      if (fillable) panel += part('Fill', this.swatches(FILLS, fill, 'pfill', `<button class="swatch none ${!fill ? 'on' : ''}" data-pfill="none" aria-label="No fill"></button>`));
    }
    if (sec === 'table' && table) panel = this.tableStylePanel(table);
    if (sec === 'link' && els.length === 1) {
      // Link to a page: tap a page number (this page is greyed); "No link" takes it off.
      const cur = els[0].link;
      panel = `<div class="pv-part"><div class="pv-title">Link to page</div><div class="mp-grid pl-grid">${store.doc.pages.map((p, i) => `<button data-plink="${p.id}" class="${cur === p.id ? 'on' : ''}" ${i === store.index ? 'disabled' : ''} aria-label="Link to page ${i + 1}">${i + 1}</button>`).join('')}</div>${cur ? '<button class="pl-none" data-plink="none">No link</button>' : ''}</div>`;
    }

    // A slim vertical bar of icons beside the selection; its options open
    // to the side.
    const btn = (s: PropSection, label: string, preview: string) =>
      `<button class="pv-btn ${sec === s ? 'on' : ''}" data-sec="${s}" title="${label}" aria-label="${label}">${preview}</button>`;
    const act = (attr: string, ic: string, label: string, cls = '') => `<button class="pv-btn ${cls}" ${attr} title="${label}" aria-label="${label}">${icon(ic, 22)}</button>`;
    // Copy and Clone look alike at a glance: their names are written under their icons.
    const capt = (attr: string, ic: string, name: string, label: string, cls = '') => `<button class="pv-btn has-cap ${cls}" ${attr} title="${label}" aria-label="${label}">${icon(ic, 22)}<span class="pv-cap">${name}</span></button>`;
    bar.classList.add('props-v');
    bar.innerHTML = `
      <div class="props-row">
        ${act('data-pact="delete"', 'trash', 'Delete', 'danger')}
        ${colorable || paths.length || fillable ? `<button class="pv-btn has-cap ${sec === 'style' ? 'on' : ''}" data-sec="style" title="Style: colour, thickness and fill" aria-label="Style: colour, thickness and fill">${this.stylePreview(color, fill, paths.length > 0, fillable)}<span class="pv-cap">Style</span></button>` : ''}
        ${texts.length === 1 && paths.length ? act('data-pact="edittext"', 'text', 'Edit the label (mass, name …)') : ''}
        ${!pinned && this.autoSetBlock() ? act('data-pact="autoset"', 'magic', 'Auto set: lie along the nearest surface and sit on it') : ''}
        ${!pinned && els.length && els.every((e) => e.type === 'path') ? `${act('data-pact="flipx"', 'flipH', 'Flip left-right')}${act('data-pact="flipy"', 'flipV', 'Flip up-down')}` : ''}
        ${!pinned && els.length === 1 && els[0].type === 'image' && els[0].tex ? capt('data-pact="editeq"', 'text', 'Edit', 'Edit equation') : ''}
        ${!pinned && this.selectedGraph() ? capt('data-pact="editgraph"', 'graph', 'Edit', 'Edit graph: change its equations, sliders or view') : ''}
        ${!pinned && els.length === 1 && els[0].type === 'image' && !els[0].locked && !els[0].pdf && !els[0].tex ? act('data-pact="crop"', 'crop', 'Crop the picture') : ''}
        ${els.length === 1 && store.doc.pages.length > 1 ? `<button class="pv-btn has-cap ${sec === 'link' ? 'on' : ''}" data-sec="link" title="Link to a page" aria-label="Link to a page">${icon('link', 22)}<span class="pv-cap">Link</span></button>` : ''}
        ${capt('data-pact="keep"', 'star', 'Keep', 'Keep in My elements: put it on any page of any notebook later (Insert ▸ My elements)')}
        ${capt('data-pact="copy"', 'copyTo', 'Copy', 'Copy: then paste it on any page')}
        ${capt('data-pact="dup"', 'clone', 'Clone', 'Clone: the same thing again, right beside it')}
        ${capt('data-pact="forward"', 'layerUp', 'Front', 'Bring forward: one step in front of what is over it')}
        ${capt('data-pact="backward"', 'layerDown', 'Back', 'Send backward: one step behind what is under it')}
        ${pinned ? capt('data-pact="unlock"', 'unlock', 'Unlock', 'Unlock: it can be moved, resized and turned again', 'pv-unlock') : capt('data-pact="lock"', 'lock', 'Lock', 'Lock in place: it stays where it is until you unlock it')}
        ${els.some((e) => e.group) ? act('data-pact="ungroup"', 'shapes', 'Ungroup') : ''}
        ${
          table
            ? `${btn('table', 'Table style: looks, stripes, lines, text', `${icon('table', 22)}<i class="pv-dot" style="background:${table.headerFill && table.headerFill !== 'transparent' ? table.headerFill : table.color}"></i>`)}${act('data-trows="1"', 'plus', 'Add row')}${act('data-tcols="1"', 'next', 'Add column')}${act('data-trows="-1"', 'up', 'Remove row')}${act('data-tcols="-1"', 'prev', 'Remove column')}`
            : ''
        }
      </div>
      ${panel ? `<div class="props-panel">${panel}</div>` : ''}`;
    bar.hidden = false;
    nameControls(bar);
    bar.onclick = (e) => this.onPropsClick(e);
    bar.oninput = (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.pwidth !== undefined) this.setWidth(Number(el.value) * inkScale(), false);
    };
    bar.onchange = (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.custom) return this.onCustomColor(e);
      if (el.dataset.pwidth !== undefined) this.setWidth(Number(el.value) * inkScale(), true);
    };
    this.positionProps();
  }

  /** The Style button's picture shows its three parts at a glance: a little square in the chosen colour (its border)
   *  and fill (inside), and three lines from thin to thick for the thickness. */
  private stylePreview(color: string | null, fill: string | null, hasWidth: boolean, hasFill: boolean): string {
    const c = color ?? 'currentColor';
    const f = hasFill && fill ? fill : '#ffffff';
    const none = hasFill && !fill ? '<path d="M5.5 16.5l8-9" stroke="#e11d48" stroke-width="1.5"/>' : '';
    const lines = hasWidth ? '<path d="M22 6.5h10" stroke-width="1.3"/><path d="M22 12h10" stroke-width="2.6"/><path d="M22 18h10" stroke-width="4"/>' : '';
    return `<svg viewBox="0 0 34 24" width="${hasWidth ? 34 : 20}" height="24" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">
      <rect x="2" y="3.5" width="15" height="16" rx="3.5" fill="${f}" stroke="${c}" stroke-width="3"/>${none}${lines}</svg>`;
  }

  /** Table style: ready-made looks, then the details (header, stripes, first column, corners, lines, text). */
  private tableStylePanel(t: TableEl): string {
    const dark = isDarkColor(store.page.bg);
    const looks = TABLE_THEMES.map((th) => {
      const c = previewColors(th, dark);
      return `<button class="tt-opt ${t.theme === th.id || (!t.theme && th.id === 'classic') ? 'on' : ''}" data-ttheme="${th.id}" title="${th.name}" aria-label="${th.name} look">
        <span class="tt-prev ${th.round ? 'round' : ''}" style="--h:${c.head};--b:${c.body};--s:${c.stripe};--l:${c.line};--t:${c.text}"><i></i><i></i><i></i><i></i></span><span class="tt-name">${th.name}</span></button>`;
    }).join('');
    const tog = (k: string, on: boolean, label: string) => `<button class="tt-tog ${on ? 'on' : ''}" data-${k} aria-pressed="${on}">${label}</button>`;
    const seg = (attr: string, cur: string, opts: [string, string][]) => `<div class="tt-seg">${opts.map(([v, l]) => `<button class="${cur === v ? 'on' : ''}" ${attr}="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;
    return `<div class="tt-looks">${looks}</div>
      <div class="tt-row">${tog('pact="header"', t.header, 'Header row')}${tog('ttog="stripes"', !!t.stripes, 'Stripes')}${tog('ttog="firstCol"', !!t.firstCol, 'First column')}${tog('ttog="round"', !!t.round, 'Round corners')}</div>
      <div class="tt-line"><span>Lines</span>${seg('data-tlines', t.lines ?? 'all', [['all', 'All'], ['outer', 'Outside'], ['rows', 'Rows'], ['none', 'None']])}</div>
      <div class="tt-line"><span>Text</span>${seg('data-talign', t.align ?? 'center', [['left', 'Left'], ['center', 'Centre']])}<div class="tt-seg"><button data-tfont="0.88" aria-label="Smaller text">A−</button><button data-tfont="1.14" aria-label="Bigger text">A+</button></div></div>`;
  }

  private onPropsClick(e: MouseEvent): void {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null;
    if (!b) return;
    const d = b.dataset;
    if (d.sec) {
      this.propSection = this.propSection === d.sec ? null : (d.sec as PropSection);
      this.renderProps();
    } else if (d.pcolor) {
      const c = d.pcolor;
      store.mapEls(store.selection, (el) => (el.type === 'path' || el.type === 'text' || el.type === 'table' || el.type === 'tape' ? ({ ...el, color: c } as El) : el));
      if (store.selectedEls().some((x) => x.type === 'path' && x.style === 'shape')) store.setTool({ shapeColor: c });
    } else if (d.plink) {
      const to = d.plink === 'none' ? undefined : d.plink;
      store.mapEls(store.selection, (el) => ({ ...el, link: to }) as El);
      this.propSection = null;
      this.renderProps();
      toast(to ? `Linked to page ${store.doc.pages.findIndex((p) => p.id === to) + 1}: tap its button to go there` : 'Link removed');
    } else if (d.pw) this.setWidth(Number(d.pw) * inkScale(), true);
    else if (d.pfill) {
      const f = d.pfill === 'none' ? null : d.pfill;
      store.mapEls(store.selection, (el) =>
        (el.type === 'path' && (el.closed || (el.style !== 'shape' && el.style !== 'highlighter'))) || el.type === 'table' ? { ...el, fill: f } : el,
      );
      store.setTool({ shapeFill: f });
    } else if (d.trows || d.tcols) {
      store.mapEls(store.selection, (el) => (el.type === 'table' ? resizeTable(el, Number(d.trows ?? 0), Number(d.tcols ?? 0)) : el));
    } else if (d.pact === 'editgraph') {
      const g = this.selectedGraph();
      if (g) openGraph(this.root, this.board, g);
    } else if (d.pact === 'editeq') {
      const one = store.selectedEls()[0];
      if (one?.type === 'image' && one.tex) void import('./equation').then((m) => m.openEquation(this.root, this.board, one));
    } else if (d.pact === 'crop') {
      const one = store.selectedEls()[0];
      if (one?.type === 'image') openCrop(this.root, this.board, one);
    } else if (d.pact === 'header') {
      store.mapEls(store.selection, (el) => (el.type === 'table' ? { ...el, header: !el.header } : el));
    } else if (d.ttheme) {
      const id = d.ttheme;
      const dark = isDarkColor(store.page.bg);
      store.mapEls(store.selection, (el) => (el.type === 'table' ? applyTheme(el, id, dark) : el));
      store.setSettings({ tableTheme: id }); // new tables get this look too
    } else if (d.ttog) {
      const k = d.ttog as 'stripes' | 'firstCol' | 'round';
      store.mapEls(store.selection, (el) => {
        if (el.type !== 'table') return el;
        const on = !el[k];
        // a tint to show when it is switched on for a table whose look has none
        const tint = isDarkColor(store.page.bg) ? 'rgba(248,250,252,0.08)' : 'rgba(15,23,42,0.05)';
        return { ...el, [k]: on, ...(k === 'stripes' && on && !el.stripe ? { stripe: tint } : {}), ...(k === 'firstCol' && on && !el.colFill ? { colFill: tint } : {}) };
      });
    } else if (d.tlines) {
      const v = d.tlines as 'all' | 'outer' | 'rows' | 'none';
      store.mapEls(store.selection, (el) => (el.type === 'table' ? { ...el, lines: v } : el));
    } else if (d.talign) {
      const v = d.talign as 'left' | 'center';
      store.mapEls(store.selection, (el) => (el.type === 'table' ? { ...el, align: v } : el));
    } else if (d.tfont) {
      const k = Number(d.tfont);
      store.mapEls(store.selection, (el) => (el.type === 'table' ? { ...el, fontSize: Math.max(10, Math.min(80, el.fontSize * k)) } : el));
    } else if (d.scale) this.scaleSelection(Number(d.scale));
    else if (d.pact === 'ungroup') {
      // Split into separate pieces (e.g. to change one label of a graph).
      const ids = new Set(store.selection);
      store.mapEls(ids, (e) => ({ ...e, group: undefined }) as El);
      store.clearSelection();
    } else if (d.pact === 'keep') {
      const els = store.selectedEls();
      void import('./library').then(({ askName }) => askName(this.root, 'Keep in My elements', '', 'Name, e.g. Circuit')).then(async (name) => {
        if (!name) return;
        await (await import('./elements')).keepElements(els, name);
        toast(`${name} kept. Insert ▸ My elements puts it on any page.`, 3500);
      });
    } else if (d.pact === 'copy') {
      const n = copySelection();
      toast(`${n} copied. Go to any page and tap the Paste button.`, 3500);
    } else if (d.pact === 'autoset') this.autoSet();
    else if (d.pact === 'edittext') {
      const t = store.selectedEls().find((e) => e.type === 'text') as TextEl | undefined;
      if (t) {
        store.clearSelection();
        this.editor.open(t, false);
      }
    }
    else if (d.pact === 'flipx' || d.pact === 'flipy') this.flip(d.pact === 'flipx');
    else if (d.pact === 'moveto') this.movePicker(e.target as HTMLElement);
    else if (d.pact === 'lock' || d.pact === 'unlock') {
      const on = d.pact === 'lock';
      store.mapEls(store.selection, (el) => ({ ...el, pinned: on || undefined }) as El);
      toast(on ? 'Locked in place. Tap Unlock to move it again.' : 'Unlocked: you can move it now.', 2200);
    }
    else if (d.pact === 'dup') this.duplicate();
    else if (d.pact === 'forward' || d.pact === 'backward') store.reorder(store.selection, d.pact === 'forward' ? 1 : -1);
    else if (d.pact === 'delete') this.deleteSelection();
  }

  /** Change line thickness; live updates replace the last history step. */
  private widthPreview: { ids: Set<string>; base: El[] } | null = null;

  private setWidth(w: number, commit: boolean): void {
    const ids = store.selection;
    if (!this.widthPreview) {
      this.widthPreview = { ids: new Set(ids), base: store.page.els };
      store.mapEls(ids, (el) => (el.type === 'path' ? { ...el, size: w } : el));
    } else {
      // Rewrite the in-progress step instead of stacking one per slider tick.
      store.undo();
      store.mapEls(ids, (el) => (el.type === 'path' ? { ...el, size: w } : el));
    }
    if (commit) {
      this.widthPreview = null;
      if (store.selectedEls().some((x) => x.type === 'path' && x.style === 'shape')) store.setTool({ shapeSize: w / inkScale() });
    }
    const val = this.props.querySelector('.width-val');
    if (val) val.textContent = String(Math.round(w / inkScale()));
  }

  private scaleSelection(k: number): void {
    const r = this.board.selectionBounds();
    if (!r) return;
    const m = similarity(r.x + r.w / 2, r.y + r.h / 2, k, 0, 0, 0);
    store.mapEls(store.selection, (el) => {
      const t = transformEl(el, m);
      // Size buttons change the shape, not the line thickness.
      return t.type === 'path' && el.type === 'path' ? { ...t, size: el.size } : t;
    });
  }

  /** "Move to page": a small grid of page numbers (and a new page) next to the selection bar. */
  private movePicker(anchor: HTMLElement): void {
    this.root.querySelector('.move-picker')?.remove();
    const box = document.createElement('div');
    box.className = 'move-picker';
    const pages = store.doc.pages.length;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Move or copy to a page');
    const seg = (m: 'move' | 'copy', label: string) => `<button data-mode="${m}" aria-pressed="${this.pickMode === m}" class="${this.pickMode === m ? 'on' : ''}">${label}</button>`;
    box.innerHTML = `<div class="mp-seg" role="group" aria-label="Move or copy">${seg('move', 'Move')}${seg('copy', 'Copy')}</div><div class="mp-title"></div><div class="mp-grid">${Array.from({ length: pages }, (_, i) => `<button data-to="${i}" ${i === store.index ? 'disabled' : ''}>${i + 1}</button>`).join('')}<button data-to="${pages}" class="mp-new" aria-label="New page">+ New</button></div>`;
    this.root.appendChild(box);
    const r = anchor.closest('button')!.getBoundingClientRect();
    box.style.left = `${Math.max(8, Math.min(window.innerWidth - 8 - box.offsetWidth, r.left - box.offsetWidth / 2 + r.width / 2))}px`;
    box.style.top = `${Math.max(8, r.top - box.offsetHeight - 10)}px`;
    const title = box.querySelector('.mp-title') as HTMLElement;
    const sync = () => {
      title.textContent = this.pickMode === 'move' ? 'Move to page (the things leave this page)' : 'Copy to page (the things stay here too)';
      box.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => {
        b.classList.toggle('on', b.dataset.mode === this.pickMode);
        b.setAttribute('aria-pressed', String(b.dataset.mode === this.pickMode));
      });
    };
    sync();
    const close = () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', esc, true);
      fadeOut(box);
    };
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        close();
      }
    };
    document.addEventListener('keydown', esc, true);
    const away = (ev: Event) => {
      if (!box.contains(ev.target as Node)) close();
    };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    box.addEventListener('click', (ev) => {
      const m = (ev.target as HTMLElement).closest<HTMLElement>('[data-mode]');
      if (m) {
        this.pickMode = m.dataset.mode as 'move' | 'copy';
        return sync();
      }
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-to]');
      if (!b || b.hasAttribute('disabled')) return;
      const to = Number(b.dataset.to);
      const copy = this.pickMode === 'copy';
      const n = copy ? store.copyElsToPage([...store.selection], to) : store.moveElsToPage([...store.selection], to);
      close();
      const where = to === pages ? 'a new page' : `page ${to + 1}`;
      if (n) toast(`${copy ? 'Copied' : 'Moved'} ${n} ${n === 1 ? 'item' : 'items'} to ${where}. Undo ${copy ? 'removes the copies' : 'brings them back'}.`);
    });
  }

  /** After Copy: a "Paste" button floats at the top of the board until it is used or closed. */
  private pasteChip(): void {
    const chip = document.createElement('div');
    chip.className = 'paste-chip';
    chip.hidden = true;
    chip.innerHTML = `<button class="pc-go" data-pc="go">${icon('paste', 20)}<span></span></button><button class="pc-x" data-pc="x" aria-label="Close">${icon('close', 16)}</button>`;
    this.root.appendChild(chip);
    let timer = 0;
    const hide = () => {
      chip.hidden = true;
      clearTimeout(timer);
    };
    onClipboardChange(() => {
      (chip.querySelector('.pc-go span') as HTMLElement).textContent = `Paste ${clipboardCount()} ${clipboardCount() === 1 ? 'item' : 'items'} here`;
      chip.hidden = false;
      chip.classList.remove('pc-in');
      void chip.offsetWidth;
      chip.classList.add('pc-in');
      clearTimeout(timer);
      timer = window.setTimeout(hide, 120_000);
    });
    chip.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pc]');
      if (!b) return;
      if (b.dataset.pc === 'x') return hide();
      if (pasteElements(this.board)) toast('Pasted', 1500);
    });
  }

  /** The one block (with its label) that Auto set can seat, when exactly that is selected. */
  /** The panel of the graph chosen (all chosen things are pieces of one graph), for Edit graph. */
  private selectedGraph(): PathEl | null {
    const els = store.selectedEls();
    const panel = els.find((e): e is PathEl => e.type === 'path' && !!e.graph);
    return panel && panel.group && els.every((e) => e.group === panel.group) ? panel : null;
  }

  private autoSetBlock(): PathEl | null {
    return loneBlockOf(store.selectedEls());
  }

  /** Auto set: the selected block turns to lie along the nearest surface and sits on it. */
  private autoSet(): void {
    const blk = this.autoSetBlock();
    const info = blk && blockInfo(blk);
    if (!blk || !info) return;
    const hit = nearest(surfaces(store.page.els, store.selection), info.cx, info.cy, 260);
    if (!hit) return void toast('No surface close by (ground, table, wedge or another block)', 2600);
    const m = seat(info, hit.s, hit.t);
    store.mapEls(store.selection, (e) => transformEl(e, m));
  }

  /** Mirror the selected shapes / lines around the middle of the selection (left-right or up-down). */
  private flip(horizontal: boolean): void {
    const r = this.board.selectionBounds();
    if (!r) return;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const m: [number, number, number, number, number, number] = horizontal ? [-1, 0, 0, 1, 2 * cx, 0] : [1, 0, 0, -1, 0, 2 * cy];
    store.mapEls(store.selection, (e) => (e.type === 'path' ? transformEl(e, m) : e));
  }

  private duplicate(): void {
    const off = 30 / this.board.cam.z;
    // (a clone of a locked thing comes out unlocked, ready to be moved)
    const copies = regroup(store.selectedEls().map((e) => ({ ...translateEl(e, off, off), id: uid(), pinned: undefined }) as El));
    store.addEls(copies);
    store.select(copies.map((c) => c.id));
  }

  private deleteSelection(): void {
    if (!store.selection.size) return;
    store.replaceEls(new Set(store.selection), []);
    store.clearSelection();
  }

  private positionProps(): void {
    const bar = this.props;
    if (bar.hidden) return;
    const r = this.board.selectionBounds();
    if (!r) return;
    const [x1, y1] = this.board.toScreen(r.x, r.y);
    const [x2] = this.board.toScreen(r.x + r.w, r.y + r.h);
    scaleFloating(bar);
    const k = ui();
    // The bar of buttons is placed by itself (an open panel never moves it: owner, 2026-12-01); the panel then opens
    // on whichever side of the bar has room, never over the bar.
    const row = bar.querySelector('.props-row') as HTMLElement;
    const panel = bar.querySelector('.props-panel') as HTMLElement | null;
    // The open Pages panel covers the right edge: keep the bar clear of it.
    const pp = this.root.querySelector('.pages-panel') as HTMLElement | null;
    const W = pp ? Math.min(this.board.w, pp.getBoundingClientRect().left - 8) : this.board.w, H = this.board.h, gap = 26 * k;
    // From the top edge (or the toolbar there) down to the toolbar: a phone's has two rows.
    const edge = barEdges(this.toolbar), onTop = tbEdge() === 'top';
    const y0 = onTop && !tbFree() ? edge.bottom + 8 : 12, y9 = Math.min(H - 90 * k, onTop || tbFree() ? H : edge.top - 8);
    // A phone on its side: the bar is taller than that, so its buttons stand in two columns (the last ones were behind the
    // toolbar). Worked out once for each new bar and screen, never while something is moved.
    const fit = `${W} ${y0} ${y9} ${k}`, fresh = row.dataset.fit !== fit;
    if (fresh) {
      row.dataset.fit = fit;
      row.style.cssText = '';
      if (panel) panel.style.cssText = '';
      for (let n = Math.ceil((row.offsetHeight * k) / (y9 - y0)); n > 1 && n < 5 && row.offsetHeight * k > y9 - y0; n++)
        row.style.cssText = `display:grid;grid-auto-flow:column;grid-template-rows:repeat(${Math.ceil(row.childElementCount / n)},auto)`;
    }
    const bw = row.offsetWidth * k, bh = row.offsetHeight * k;
    // Beside the selection: right if there is room, else left, else inside.
    let left = x2 + gap;
    if (left + bw > W - 8) left = x1 - gap - bw;
    if (left < 8) left = Math.max(8, Math.min(W - bw - 8, x2 - bw - 8));
    const top = Math.max(y0, Math.min(y9 - bh, y1));
    let barLeft = left, onLeft = left < x1;
    if (panel) {
      const g = 8 * k, roomR = W - 8 - (left + bw + g), roomL = left - g - 8;
      const away = onLeft ? 'L' : 'R';
      if (fresh) {
        /** Its width when it may be `w` wide (0: as wide as it likes). */
        const at = (w: number) => ((panel.style.maxWidth = w ? `${w / k}px` : ''), panel.offsetWidth * k - 1);
        const near = onLeft ? roomL : roomR, back = onLeft ? roomR : roomL;
        // a phone: fewer colours to a row rather than over the selection; else on the other side, else as wide as the screen
        if (at(0) > near && (near < 110 * k || at(near) > near) && at(0) > back && at(Math.max(near, back, 1)) > Math.max(near, back)) at(W - 16 - bw - g);
        // never taller than the room there is: it scrolls inside instead
        if (panel.offsetHeight * k > y9 - y0) Object.assign(panel.style, { maxHeight: `${(y9 - y0) / k}px`, overflowY: 'auto' });
      }
      const pw = panel.offsetWidth * k, ph = panel.offsetHeight * k;
      // away from the selection when it fits there, else the other side, else the roomier one
      const fits = (side: string) => (side === 'R' ? roomR : roomL) >= pw - 1;
      const side = fits(away) ? away : fits(away === 'R' ? 'L' : 'R') ? (away === 'R' ? 'L' : 'R') : roomR >= roomL ? 'R' : 'L';
      onLeft = side === 'L';
      if (onLeft) barLeft = left - g - pw;
      // a phone may have no room for it on either side: then the two move over, just enough
      barLeft = Math.max(8, Math.min(barLeft, W - 8 - bw - g - pw));
      // a tall panel is lifted (only the panel) so it stays on the screen
      const over = top + ph - y9;
      panel.style.marginTop = over > 0 ? `${-Math.min(over, Math.max(0, top - y0)) / k}px` : '';
    }
    bar.style.left = `${barLeft}px`;
    bar.style.top = `${top}px`;
    bar.classList.toggle('pv-left', onLeft);
  }


  // ---------------------------------------------------------------------------
  // Chrome, keyboard, drag & drop, autosave

  private bindChrome(): void {
    // A toolbar button reacts the moment the finger lands (not after it lifts), once.
    // A board that drops the browser's click still works; a real click (keyboard,
    // mouse without pointer events) is the fallback and is ignored when already handled.
    // (Matched by what the button DOES, not by the element: the toolbar may be rebuilt in between.)
    let done: { k: string; t: number } | null = null;
    /** The finger whose landing already did its button's work (its lift, however late, must not do it again). */
    let downDone = -1;
    /** When that finger lifted: the click after it is the same tap, whatever lies under it by now (on a phone the buttons
     *  move as a tool is chosen: a tap on Shapes also pressed Rectangle, which closed the window and changed the shape). */
    let liftAt = -1e9;
    const keyOf = (b: HTMLElement): string => b.dataset.tool ?? b.dataset.pop ?? b.dataset.act ?? '';
    const handled = (b: HTMLElement): boolean => !!done && done.k === keyOf(b) && performance.now() - done.t < 900;
    const buttonOf = (e: Event) => (e.target as HTMLElement).closest('button') as HTMLElement | null;
    this.toolbar.addEventListener('pointerdown', (e) => {
      const b = buttonOf(e);
      if (!b || b.hasAttribute('disabled') || e.button > 0) return;
      done = null;
      if (e.pointerId === downDone) downDone = -1; // (let go outside the bar: that press is over)
      b.classList.add('pressed');
      // A quick tap still shows its teal for a moment (then it fades out softly): at least 140 ms counted from the
      // first frame actually drawn with it, so on a slow board, where the button's work keeps the app busy, the teal
      // is not taken away before it was ever on the screen.
      let shownAt = 0;
      requestAnimationFrame(() => requestAnimationFrame(() => (shownAt = performance.now())));
      const release = () => {
        const off = () => {
          if (!shownAt) return void requestAnimationFrame(off);
          window.setTimeout(() => b.classList.remove('pressed'), Math.max(0, 140 - (performance.now() - shownAt)));
        };
        off();
        window.removeEventListener('pointerup', release, true);
        window.removeEventListener('pointercancel', release, true);
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
      // Tools and menus react the moment the finger lands (owner, 22 Dec: "window bahut slow khul raha hai, kabhi
      // khulta hi nahi": classroom boards report the lift late, and sometimes not at all). The rest (Undo, files...)
      // waits for the lift: a file picker may only open from a lift. A tap the board cancels (the finger shook a
      // little) still counts if the finger stayed on the button.
      if (b.dataset.tool || b.dataset.pop || b.dataset.act === 'pages') {
        done = { k: keyOf(b), t: performance.now() };
        downDone = e.pointerId;
        this.onToolbarClick(b);
      } else {
        const id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
        let far = false; // the finger went off the button: a swipe across the bar, not a tap
        const move = (m: PointerEvent) => m.pointerId === id && Math.hypot(m.clientX - x0, m.clientY - y0) > 12 && (far = true);
        const stop = () => {
          window.removeEventListener('pointermove', move, true);
          window.removeEventListener('pointercancel', cancel, true);
          window.removeEventListener('pointerup', stop, true);
        };
        const cancel = (c: PointerEvent) => {
          if (c.pointerId !== id) return;
          stop();
          if (far || handled(b) || !b.isConnected) return;
          done = { k: keyOf(b), t: performance.now() };
          this.onToolbarClick(b);
        };
        window.addEventListener('pointermove', move, true);
        window.addEventListener('pointercancel', cancel, true);
        window.addEventListener('pointerup', stop, true);
      }
    });
    this.toolbar.addEventListener('pointerup', (e) => {
      const b = buttonOf(e);
      if (!b || b.hasAttribute('disabled') || e.button > 0) return;
      // already done when the finger landed: keep the browser's click that follows (even after a long press) from
      // doing it a second time (which would close the menu just opened)
      if (handled(b) || e.pointerId === downDone) {
        downDone = -1;
        liftAt = performance.now();
        return void (done = { k: keyOf(b), t: performance.now() });
      }
      done = { k: keyOf(b), t: performance.now() };
      this.onToolbarClick(b);
    });
    this.toolbar.addEventListener('click', (e) => {
      const b = buttonOf(e);
      if (b && !handled(b) && performance.now() - liftAt > 500) this.onToolbarClick(b);
      done = null;
    });
    this.root.querySelector('.zoom-pill')!.addEventListener('click', () => this.action('zoom-reset'));
    // the notebooks button also opens as the finger lands (the board's late click is then not a second press)
    const corner = this.root.querySelector('.nb-corner') as HTMLElement;
    let cornerAt = -1e9;
    corner.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      cornerAt = performance.now();
      this.action('library');
      // the click a touch screen sends when the finger lifts would land on the notebooks window now under it
      const eat = (c: Event) => {
        window.removeEventListener('click', eat, true);
        if (performance.now() - cornerAt < 1500) {
          c.preventDefault();
          c.stopPropagation();
        }
      };
      window.addEventListener('click', eat, true);
      window.setTimeout(() => window.removeEventListener('click', eat, true), 1500);
    });
    corner.addEventListener('click', () => performance.now() - cornerAt > 900 && this.action('library'));
    this.board.el.addEventListener('pointerdown', () => this.closePopover(), true);
    // A tap anywhere on the board closes the Pages panel (a drag, e.g. carrying things to a page, keeps it).
    let tapAt: { x: number; y: number; t: number } | null = null;
    this.board.el.addEventListener('pointerdown', (e) => (tapAt = { x: e.clientX, y: e.clientY, t: performance.now() }), true);
    this.board.el.addEventListener(
      'pointerup',
      (e) => {
        const tap = tapAt && Math.hypot(e.clientX - tapAt.x, e.clientY - tapAt.y) < 10 && performance.now() - tapAt.t < 600;
        // (Tapping a thing to select it keeps the panel, so it can be carried to a page.)
        if (tap && this.pages.open) setTimeout(() => !store.selection.size && this.pages.open && this.pages.close(), 0);
        tapAt = null;
      },
      true,
    );
  }

  private updatePageLabel(): void {
    const label = this.root.querySelector('.page-label') as HTMLElement | null;
    if (label) label.textContent = `${store.index + 1} / ${store.doc.pages.length}`;
  }

  /** "Middle" on one line: centre the two halves again for the tool half's width `L` (now, or where a pill's slide
   *  will end, then gliding there with it). Only when the width really changed; nothing else is measured or redrawn. */
  private placeMiddle(L?: number, soft = false): void {
    if (this.root.dataset.tbalign !== 'middle' || this.root.classList.contains('tb-stacked') || !this.root.hasAttribute('data-tbjoin')) return;
    const left = this.toolbar.querySelector('.tb-left') as HTMLElement;
    const right = this.toolbar.querySelector('.tb-right') as HTMLElement;
    const w = L ?? left.offsetWidth, R = right.offsetWidth, k = ui();
    const lx = Math.max(0, (window.innerWidth - (w + R) * k) / 2);
    const to = `${lx}px`;
    if (left.style.left === to && left.style.getPropertyValue('--tbj-w') === `${w + R}px`) return;
    clearTimeout(this.slideT);
    this.root.classList.toggle('tb-sliding', soft);
    if (soft) this.slideT = window.setTimeout(() => this.root.classList.remove('tb-sliding'), 320);
    left.style.left = to;
    right.style.left = `${lx + w * k}px`;
    left.style.setProperty('--tbj-w', `${w + R}px`);
  }
  private slideT = 0;

  /** "Middle" on one line: ONE background is drawn behind both halves (the left half's ::before, as wide as both), so
   *  no seam or colour step shows where they meet (an iPad drew the two scaled backgrounds side by side with a hairline). */
  private joinBars(left: HTMLElement, right: HTMLElement, on: boolean): void {
    this.root.toggleAttribute('data-tbjoin', false);
    if (!on) return;
    const cs = getComputedStyle(left), rs = getComputedStyle(right);
    const v: Record<string, string> = {
      '--tbj-w': `${left.offsetWidth + right.offsetWidth}px`,
      '--tbj-rad': `${cs.borderTopLeftRadius} ${rs.borderTopRightRadius} ${rs.borderBottomRightRadius} ${cs.borderBottomLeftRadius}`,
      '--tbj-bw': `${cs.borderTopWidth} ${rs.borderRightWidth} ${cs.borderBottomWidth} ${cs.borderLeftWidth}`,
      '--tbj-bt': cs.borderTopWidth,
      '--tbj-bl': cs.borderLeftWidth,
      '--tbj-shadow': cs.boxShadow,
    };
    for (const k in v) left.style.setProperty(k, v[k]);
    this.root.toggleAttribute('data-tbjoin', true);
  }

  /** Size the toolbar and panels for this screen (phone → 86" panel). */
  /** Room the open Pages panel takes at the side (only on wide screens and not on classroom boards: there the panel
   *  floats over the page as before). The page moves aside so nothing on it is hidden, like a book pushed over. */
  /**
   * Clean screen (for the projector): the toolbar and everything around the board fade away; only the page shows.
   * Writing still works with the tool that was chosen. A small dot in the toolbar's corner (or Esc) brings it all back.
   * The board keeps its size, so nothing on the page moves.
   */
  /**
   * Colour picker: the next touch on the board takes the colour under it (ink, PDF page or the page) for the pen in use
   * (or the highlighter), instead of writing. A ring follows the finger with the colour under it.
   */
  private startDropper(): void {
    const host = this.board.el;
    const ring = document.createElement('div');
    ring.className = 'drop-ring';
    ring.hidden = true;
    document.body.appendChild(ring);
    toast('Tap the page to take a colour from it');
    const at = (e: PointerEvent): [string, number, number] => {
      const r = host.getBoundingClientRect();
      return [this.board.colorAt(e.clientX - r.left, e.clientY - r.top), e.clientX, e.clientY];
    };
    const show = (e: PointerEvent) => {
      const [c, x, y] = at(e);
      ring.hidden = false;
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      ring.style.setProperty('--c', c);
    };
    const stop = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const end = () => {
      for (const [k, f] of handlers) window.removeEventListener(k, f as EventListener, true);
      fadeOut(ring, 150);
    };
    const handlers: [string, (e: PointerEvent) => void][] = [
      ['pointerdown', (e) => {
        if (!host.contains(e.target as Node)) return end();
        stop(e);
        show(e);
      }],
      ['pointermove', (e) => {
        if (!ring.hidden && e.buttons) {
          stop(e);
          show(e);
        }
      }],
      ['pointerup', (e) => {
        if (ring.hidden) return;
        stop(e);
        const [c] = at(e);
        addRecentColor(c);
        store.setTool(store.tool.penStyle === 'highlighter' ? { hlColor: c } : { color: c, ...(store.tool.tool === 'pen' ? {} : { tool: 'pen' }) });
        toast(`Colour ${c.toUpperCase()} taken`);
        end();
      }],
    ];
    for (const [k, f] of handlers) window.addEventListener(k, f as EventListener, true);
  }

  /** Where the last page change started (same notebook only), for the "back" pill. */
  private jumpFrom: { doc: string; id: string; i: number; n: number } | null = null;
  private backPill: HTMLElement | null = null;
  private backT = 0;

  /**
   * After a jump of more than one page (Outline, Search, the scrubber, a page link), a small pill above the page
   * number offers the way back ("‹ Page 3"). Tapping it jumps back, and the pill then offers the page you came from:
   * two pages (a question and its solution) are one tap apart. It fades after a while.
   */
  private noteJump(): void {
    const doc = store.doc.id ?? '', n = store.doc.pages.length, i = store.index;
    const from = this.jumpFrom;
    this.jumpFrom = { doc, id: store.page.id, i, n };
    if (this.backPill && this.backPill.dataset.id === store.page.id) this.hideBack();
    if (!from || from.doc !== doc || from.n !== n || Math.abs(from.i - i) < 2 || IS_PANE) return;
    const idx = store.doc.pages.findIndex((p) => p.id === from.id);
    if (idx < 0) return;
    this.hideBack(true);
    const label = this.root.querySelector('.page-label') as HTMLElement | null;
    const r = label?.getBoundingClientRect();
    if (!r || !r.width) return;
    const top = tbEdge() === 'top', bar = barEdges(label!);
    const b = document.createElement('button');
    b.className = 'back-pill';
    b.dataset.id = from.id;
    b.innerHTML = `${icon(idx < i ? 'prev' : 'next', 16)}<span>Page ${idx + 1}</span>`;
    b.setAttribute('aria-label', `Back to page ${idx + 1}`);
    b.style.left = `${r.left + r.width / 2}px`;
    b.style.top = `${top ? bar.bottom + 10 : bar.top - 48}px`;
    b.addEventListener('click', () => {
      const to = store.doc.pages.findIndex((p) => p.id === from.id);
      this.hideBack(true);
      if (to >= 0 && to !== store.index) this.board.turn(to < store.index ? 'prev' : 'next', () => store.goTo(to));
    });
    this.root.appendChild(b);
    this.backPill = b;
    clearTimeout(this.backT);
    this.backT = window.setTimeout(() => this.hideBack(), 12000);
  }

  private hideBack(now = false): void {
    const b = this.backPill;
    if (!b) return;
    this.backPill = null;
    clearTimeout(this.backT);
    if (now) b.remove();
    else fadeOut(b, 200);
  }

  private cleanScreen(on: boolean): void {
    if (on === this.root.classList.contains('clean')) return;
    this.root.classList.toggle('clean', on);
    this.root.querySelector('.clean-exit')?.remove();
    if (!on) return;
    const b = document.createElement('button');
    b.className = 'clean-exit';
    b.title = 'Show the toolbar';
    b.setAttribute('aria-label', 'Show the toolbar');
    b.innerHTML = icon('menu', 20);
    b.addEventListener('click', () => this.cleanScreen(false));
    this.root.appendChild(b);
    toast('Clean screen. Tap the small button in the corner to bring the toolbar back');
  }

  /** The tool the toolbar showed as chosen last time (a newly chosen one lifts). */
  private toolShown = '';
  private sideOpen = false;
  /** The Pages panel opened or closed: give the page its new free area (it glides there). */
  private pushSide(): void {
    const sr = this.sideRoom();
    if (!sr.glide) return;
    this.board.setInsets({ ...this.board.insets, left: sr.left, right: sr.right }, true);
  }
  private sideRoom(): { left: number; right: number; glide: boolean } {
    const p = this.pages?.open ? (this.root.querySelector('.pages-panel:not(.leaving)') as HTMLElement | null) : null;
    const on = !!p && window.innerWidth >= 900 && !document.documentElement.classList.contains('lite');
    const glide = on !== this.sideOpen;
    this.sideOpen = on;
    if (!on) return { left: 0, right: 0, glide };
    // its place in the layout (not where its slide-in animation has it right now)
    const W = window.innerWidth, x0 = (p!.offsetParent as HTMLElement | null)?.getBoundingClientRect().left ?? 0;
    const l = x0 + p!.offsetLeft, rr = l + p!.offsetWidth;
    return l + p!.offsetWidth / 2 > W / 2 ? { left: 0, right: Math.max(0, Math.round(W - l + 8)), glide } : { left: Math.max(0, Math.round(rr + 8)), right: 0, glide };
  }

  private applyScale(keepPopover = false): void {
    // The toolbar touches the bottom edge, or the top edge if chosen in Edit toolbar.
    const pos: string = tbEdge();
    this.root.dataset.tb = pos;
    const vertical = pos === 'left' || pos === 'right';
    const left = this.toolbar.querySelector('.tb-left') as HTMLElement;
    const right = this.toolbar.querySelector('.tb-right') as HTMLElement;
    // Measure the halves as they are on ONE line: in two-row mode each half is stretched to the whole screen width, so
    // measuring them then always said "too wide" and the toolbar stayed stuck in two rows (huge buttons) after the
    // screen had been narrow once, e.g. for a moment at start-up or while rotating an iPad.
    // Whole, too (tb-tight): what the toolbar was like before must not decide (the first start on a phone made every window
    // smaller than all later ones, and a phone turned on its side got another toolbar than one opened that way).
    this.root.classList.remove('tb-stacked');
    left.classList.remove('tb-tight');
    // Sizes are unaffected by the CSS scale transform.
    const L = vertical ? left.offsetHeight : left.offsetWidth;
    const R = vertical ? right.offsetHeight : right.offsetWidth;
    const avail = vertical ? window.innerHeight : window.innerWidth;
    // One line when both halves fit at a comfortable size; otherwise the
    // action bar moves into a second row (or column) beside the tools.
    const one = L + R + 40;
    const stacked = avail / one < 0.85;
    this.root.classList.toggle('tb-stacked', stacked);
    // Buttons stay the compact size everywhere (big boards still scale them up); "Large buttons" in Settings makes them bigger.
    // (a row that shows only what fits needs no smaller scale)
    computeUiScale(store.settings.bigControls ? 'large' : 'small', stacked ? Math.max(this.tighten(left) ? 0 : L, R) + 20 : one, avail);
    // "Middle": both halves together in the middle as one bar (two centred
    // rows on narrow screens). "Sides": each half in its corner.
    const mid = tbMiddle();
    this.root.dataset.tbalign = mid ? 'middle' : 'sides';
    if (mid) {
      const k = ui(), W = window.innerWidth;
      const lx = stacked ? (W - L * k) / 2 : (W - (L + R) * k) / 2;
      left.style.left = `${Math.max(0, lx)}px`;
      right.style.left = `${Math.max(0, stacked ? (W - R * k) / 2 : lx + L * k)}px`;
      right.style.right = 'auto';
    } else {
      left.style.left = right.style.left = right.style.right = '';
    }
    // Placed freely with the Height slider: the bars float over the board at
    // that height (no strip is reserved for them).
    const free = tbFree();
    this.root.toggleAttribute('data-tbfree', free);
    if (free) this.placeBars(left, right, stacked);
    // Phones, two rows: the dock rows sit exactly on each other (their real heights); placed freely, both are centred.
    this.root.style.setProperty('--tb-row', `${right.offsetHeight}px`);
    this.root.style.setProperty('--tb-row-top', `${left.offsetHeight}px`);
    if (stacked && free) {
      const k = ui(), W = window.innerWidth;
      left.style.left = `${Math.max(0, (W - left.offsetWidth * k) / 2)}px`;
      right.style.left = `${Math.max(0, (W - right.offsetWidth * k) / 2)}px`;
      right.style.right = 'auto';
    }
    // Stuck to an edge: the CSS places the bars (only a freely placed bar keeps the height set above).
    if (!free) for (const bar of [left, right]) bar.style.top = bar.style.bottom = '';
    // Toolbar at the bottom: the page fills the whole screen and the bars
    // float over it. Toolbar on top: the page starts just below the bar (it
    // is never covered), and "Physica Notes" stays in the top right,
    // moving under the bar only when the bar reaches that corner.
    let barBottom = 0;
    if (pos === 'top' && !free && (!roLayout || this.root.classList.contains('ro-keep'))) {
      // The bar touches the top edge when it stays clear of the status bar's
      // time (left) and battery (right) on iPad / iPhone; otherwise it sits
      // just below the status bar.
      const W = window.innerWidth, clear = 190;
      const clearOfStatus = mid && !stacked && left.getBoundingClientRect().left >= clear && W - right.getBoundingClientRect().right >= clear;
      this.root.toggleAttribute('data-tbflush', clearOfStatus);
      for (const bar of [left, right]) barBottom = Math.max(barBottom, bar.getBoundingClientRect().bottom);
      const corner = this.root.querySelector('.corner') as HTMLElement | null;
      const cw = (corner?.offsetWidth ?? 120) * ui() + 24;
      const reaches = Math.max(left.getBoundingClientRect().right, right.getBoundingClientRect().right) > window.innerWidth - cw;
      this.root.style.setProperty('--corner-top', reaches ? `${Math.round(barBottom + 6)}px` : '');
      this.root.style.setProperty('--bar-end', `${Math.round(barBottom)}px`);
      this.root.style.setProperty('--board-top', `${Math.round(barBottom)}px`);
    } else {
      this.root.removeAttribute('data-tbflush');
      this.root.style.removeProperty('--corner-top');
      this.root.style.removeProperty('--bar-end');
      this.root.style.removeProperty('--board-top');
    }
    this.joinBars(left, right, mid && !stacked && !vertical);
    const side = this.sideRoom();
    this.board.setInsets({ top: Math.round(barBottom), right: side.right, bottom: 0, left: side.left }, side.glide);
    this.board.resize();
    if (!keepPopover) this.closePopover();
    else if (this.popover) {
      const anchor = this.toolbar.querySelector('[data-pop=menu]') as HTMLElement | null;
      if (anchor) this.positionPopover(anchor);
    }
    this.indAt = null;
    this.moveIndicator(left);
    this.positionProps();
  }

  /** Height of the free toolbar: 0 = top edge, 1 = bottom edge of the screen. */
  private placeBars(left: HTMLElement, right: HTMLElement, stacked: boolean): void {
    const k = ui(), H = window.innerHeight;
    const lh = left.offsetHeight * k, rh = right.offsetHeight * k;
    const total = stacked ? lh + rh + 6 : Math.max(lh, rh);
    const y = Math.round((store.settings.tbY ?? 0) * Math.max(0, H - total));
    left.style.bottom = right.style.bottom = 'auto';
    left.style.top = `${y}px`;
    right.style.top = `${stacked ? y + lh + 6 : y}px`; // two rows: a small gap between them
  }

  /** Put the toolbars on another edge (they glide in there). */
  private setToolbarPos(pos: 'bottom' | 'top' | 'left' | 'right'): void {
    if (pos === tbEdge() && !tbFree()) return;
    store.setSettings({ tbPos: pos, tbY: undefined });
    this.applyScale(true);
    for (const bar of this.toolbar.querySelectorAll<HTMLElement>('.toolbar')) {
      bar.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
  }

  /** Logo and clock switch to light text on green / black boards. */
  private updateBoardTone(): void {
    this.root.dataset.board = isDarkColor(store.page.bg) ? 'dark' : 'light';
  }

  /** On another page or at start: a white pen on a white page (or black on black) would write "nothing", so it switches. */
  private fixInk(): void {
    const c = readableInk(store.tool.color, store.page.bg);
    if (c !== store.tool.color) store.setTool({ color: c });
  }

  private startClock(): void {
    const time = this.root.querySelector('[data-time]') as HTMLElement;
    // Just the time, e.g. "9:05" — no date, no AM/PM.
    const tick = () => {
      const d = new Date();
      time.textContent = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    tick();
    window.setInterval(tick, 5_000);
  }

  private zoomShown = '';
  private zoomTimer = 0;

  /**
   * The zoom label appears while the board is being zoomed or moved and
   * fades away 2 seconds after the last change (it stays out of the way
   * while writing). `show` is false for a page change or start-up.
   */
  private updateZoom(show: boolean): void {
    const pill = this.root.querySelector('.zoom-pill') as HTMLElement;
    const z = Math.round((store.camera.z / this.board.fitZ) * 100);
    pill.hidden = this.board.isHome;
    pill.textContent = z === 100 ? '⟲  Back to page' : `${z}%  ·  Whole page`;
    // Only a real zoom / move shows it again (not a page change or re-fit).
    const key = `${store.page.id}:${store.camera.z.toFixed(3)}:${Math.round(store.camera.x)}:${Math.round(store.camera.y)}`;
    const changed = key !== this.zoomShown;
    this.zoomShown = key;
    if (!show || !changed || pill.hidden) {
      if (!show) pill.classList.remove('show');
      return;
    }
    pill.classList.add('show');
    clearTimeout(this.zoomTimer);
    this.zoomTimer = window.setTimeout(() => pill.classList.remove('show'), 2000);
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // Read only: no key changes the page (undo, paste, delete, duplicate, tool keys).
      if (store.readOnly && ((ctrl && 'zyvd'.includes(k) && k.length === 1) || (!ctrl && (e.key === 'Delete' || e.key === 'Backspace' || ('vpest'.includes(k) && k.length === 1))))) {
        e.preventDefault();
        return;
      }
      if (e.key === ' ' && !this.board.spaceDown) {
        this.board.spaceDown = true;
        this.board.updateCursor();
      } else if (ctrl && k === 'z' && !e.shiftKey) this.board.turn('fade', () => store.undo());
      else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) this.board.turn('fade', () => store.redo());
      else if (ctrl && k === 's') void saveNotebookDialog(this.root).catch(notStored);
      else if (ctrl && k === 'c') copySelection();
      else if (ctrl && k === 'v') return; // handled by the paste event
      else if (ctrl && k === 'd') this.duplicate();
      else if (!ctrl && (e.key === 'Delete' || e.key === 'Backspace')) this.deleteSelection();
      else if (e.key === 'Escape') {
        // One layer at a time: an open menu, then the Pages panel (when nothing is selected), then the selection.
        if (this.popover) this.closePopover();
        else if (this.root.classList.contains('clean')) this.cleanScreen(false);
        else if (this.pages.open && !store.selection.size) this.pages.close();
        else store.clearSelection();
      } else if (e.key === 'PageDown') this.action('next');
      else if (e.key === 'PageUp') this.action('prev');
      else if (!ctrl && ({ v: 'select', p: 'pen', e: 'eraser', s: 'shape', t: 'text' } as Record<string, ToolId>)[k]) {
        store.setTool({ tool: ({ v: 'select', p: 'pen', e: 'eraser', s: 'shape', t: 'text' } as Record<string, ToolId>)[k] });
      } else return;
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        this.board.spaceDown = false;
        this.board.updateCursor();
      }
    });
    window.addEventListener('paste', async (e) => {
      if ((e.target as HTMLElement).closest('input, textarea') || store.readOnly) return;
      const img = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'));
      const file = img?.getAsFile();
      if (file) {
        e.preventDefault();
        return void insertImages(this.board, [file]);
      }
      if (pasteElements(this.board)) {
        e.preventDefault();
        return;
      }
      const text = e.clipboardData?.getData('text/plain');
      if (text) {
        e.preventDefault();
        const v = this.board.viewRect();
        const fs = store.tool.fontSize * inkScale();
        const sz = measureText(text, fs, false, 900, false);
        const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
        const el: El = { id: uid(), type: 'text', text, x: cx - sz.w / 2, y: cy - sz.h / 2, w: sz.w, h: sz.h, rot: 0, color: store.tool.color, fontSize: fs };
        store.addEls([el]);
        store.setTool({ tool: 'select' });
        store.select([el.id]);
      }
    });
  }

  private bindDrop(): void {
    const hint = this.root.querySelector('.drop-hint') as HTMLElement;
    let depth = 0;
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      depth++;
      hint.hidden = false;
    });
    window.addEventListener('dragleave', () => {
      depth = Math.max(0, depth - 1);
      if (!depth) hint.hidden = true;
    });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      depth = 0;
      hint.hidden = true;
      if (store.readOnly) return toast('Read only is on: tap Read only to change the page');
      const pg = e.dataTransfer?.getData(PAGE_DRAG);
      if (pg) return this.dropPage(Number(pg), e.clientX, e.clientY);
      const files = [...(e.dataTransfer?.files ?? [])];
      const images = files.filter((f) => f.type.startsWith('image/'));
      if (images.length) await insertImages(this.board, images);
      for (const f of files) {
        if (images.includes(f)) continue;
        if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) await this.addPdf(f);
        else if (OFFICE_RE.test(f.name)) await this.openWord(f);
        else if (PPT_RE.test(f.name)) toast(NO_PPT, 5000);
        else if (/\.(teachly|json|pnbackup)$/i.test(f.name)) await openFile(f);
        else toast(notHere(f.name), 4500);
      }
    });
  }

  /** A page dragged from the page sorter: its writing is copied at full quality. */
  private dropPage(i: number, cx: number, cy: number): void {
    const page = store.doc.pages[i];
    const src = page?.els ?? [];
    if (!src.length) return toast('That page is empty');
    const b = unionRects(src.map(bbox));
    if (!b) return;
    const v = this.board.viewRect();
    const k = Math.min(1, (v.w * 0.5) / Math.max(1, b.w), (v.h * 0.5) / Math.max(1, b.h));
    const r = this.board.el.getBoundingClientRect();
    const [wx, wy] = this.board.toWorld(cx - r.left, cy - r.top);
    const dx = wx - (b.x + (b.w * k) / 2), dy = wy - (b.y + (b.h * k) / 2);
    const group = uid();
    const els = src.map((e) => {
      const out = translateEl(resizeEl({ ...e, id: uid(), group, locked: false } as El, b.x, b.y, k, k), dx, dy);
      // Lines shrink with the page, so the copy looks exactly like the page.
      return out.type === 'path' ? { ...out, size: Math.max(0.6, out.size * k) } : out;
    });
    store.addEls(els);
    store.setTool({ tool: 'select' });
    store.select(els.map((e) => e.id));
  }

}

/** A lazily loaded part of the app could not be loaded (an older version is still open). */
function isStaleCode(e: unknown): boolean {
  return /Importing a module script failed|dynamically imported module|Unable to preload|module script|Loading chunk/i.test(String((e as Error)?.message ?? e));
}

/** Save, then reload once to get the current version. False if that was just tried. */
function reloadForUpdate(): boolean {
  try {
    const last = Number(sessionStorage.getItem('teachly.updateReload') || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem('teachly.updateReload', String(Date.now()));
    sessionStorage.setItem('teachly.quickStart', '1');
    sessionStorage.setItem('teachly.afterUpdate', '1');
  } catch {
    return false;
  }
  toast('Physica Notes was updated: reloading…', 3000);
  // Save first (not on idle), then reload.
  void saveNow()
    .catch(() => {
      /* storage full or unavailable: the session copy still restores the lesson */
    })
    .finally(() => location.reload());
  return true;
}

