import { icon } from './icons';
import { fadeOut } from './panel';
import { startTour } from './tour';

// The Physica Notes guide (the "i" button in the Menu): every feature in plain English, with steps and a tip, on a calm
// white page that scrolls; a search box finds a button by its name. And the short welcome shown the first time
// Physica Notes opens. Loaded only when needed (nothing of this runs while the teacher writes).

interface Entry {
  name: string;
  /** Extra words people may search for. */
  keys?: string;
  what: string;
  steps: string[];
  tip: string;
}
interface Section {
  title: string;
  items: Entry[];
}

const GUIDE: Section[] = [
  {
    title: 'Start here',
    items: [
      { name: 'Toolbar', keys: 'bar buttons bottom top', what: 'All your tools sit in the bar at the edge of the screen.', steps: ['Tap a tool to use it.', 'Tap the same tool again to see its options.'], tip: 'Hide buttons you never use: Menu ▸ Edit toolbar. You can also move the bar to the top.' },
      { name: 'Notebooks', keys: 'library folder cover favourite trash', what: 'Every topic lives in a notebook, like a real copy.', steps: ['Menu ▸ Notebooks.', 'Tap New, give it a name and pick a cover.', 'Star a notebook to keep it in Favourites; make folders for each subject or class.'], tip: 'One notebook per chapter keeps a whole year easy to find. Deleted notebooks wait in Trash until you empty it.' },
      { name: 'Notebook tabs', keys: 'tabs switch open recent class', what: 'The notebooks you opened lately sit as tabs at the top.', steps: ['Open a second notebook: the tabs appear.', 'Tap a tab to switch; tap × to close a tab (the notebook stays in Notebooks).'], tip: 'Going from Physics to Maths in the next period takes one tap. Turn the tabs off in Menu ▸ Settings.' },
      { name: 'Saving', keys: 'autosave saved backup', what: 'Physica Notes saves by itself while you work. Nothing leaves your device.', steps: ['Just write: the small “Saved” sign shows it is done.'], tip: 'Menu ▸ Backup all makes one file with every notebook; Open file (or Restore a backup in My notebooks) brings them all back, even after the app was removed. The Android app also keeps that file up to date by itself in Downloads / Physica Notes.' },
    ],
  },
  {
    title: 'Write',
    items: [
      { name: 'Pen', keys: 'pens pencil fineliner ball pen crayon fountain marker watercolour brush calligraphy write', what: 'Ten real pens: pencil, fine liner, ball pen, crayon, fountain pen, marker, watercolour, brush, calligraphy and highlighter.', steps: ['Tap the pen button.', 'Tap a pen in the tray. It rises to show it is in use.', 'Pick a colour and set the size with the slider.'], tip: 'Each pen remembers its own colour. Keep a blue ball pen for writing and a red fine liner for corrections, then switch with one tap.' },
      { name: 'Colour flower', keys: 'colour color rainbow any colour picker', what: 'Any colour you like, from a flower of colours.', steps: ['In the pen bar, tap the rainbow circle.', 'Slide your finger over the flower: a bubble shows the colour under it.', 'Lift your finger to pick it.'], tip: 'Soft colours near the middle are great for highlighting areas; deep colours near the edge read well from the back of the class.' },
      { name: 'Colour picker', keys: 'dropper eyedropper pick colour from page pdf', what: 'Take any colour from the page: from writing, a picture or a PDF page.', steps: ['In the pen bar, tap the rainbow circle.', 'Tap the dropper beside the extra colours.', 'Tap the page: the pen writes in that colour.'], tip: 'Match the colours of a book page when you write on its PDF.' },
      { name: 'Highlighter', keys: 'mark see-through', what: 'A see-through pen that marks without hiding the text below.', steps: ['Pen ▸ Highlighter.', 'Drag over words.'], tip: 'Mark key lines on PDF pages while you study, or while the class follows in their books.' },
      { name: 'Perfect shapes by hand', keys: 'hold shape circle line', what: 'Draw a rough circle, line or box and hold still: it becomes neat.', steps: ['Turn on Menu ▸ Settings ▸ Hold pen to make a shape.', 'Draw, keep the pen still for a moment at the end.'], tip: 'Perfect for quick diagrams in your notes or while you explain.' },
      { name: 'Group writing', keys: 'many students multi touch together', what: 'Several people write on the board at the same time.', steps: ['Tools ▸ Group writing.'], tip: 'Run a “who solves it first” race with two students at the board.' },
      { name: 'Stylus only', keys: 'palm apple pencil fingers', what: 'With a stylus, only the stylus writes; fingers and palms do not.', steps: ['Menu ▸ Settings ▸ Stylus only.'], tip: 'Keep it off on classroom boards, so the board pen and fingers both write.' },
    ],
  },
  {
    title: 'Erase and undo',
    items: [
      { name: 'Eraser', keys: 'rub delete clean', what: 'Removes writing.', steps: ['Tap the eraser.', 'Drag over what you want to remove. Tap the eraser again for its options.'], tip: 'Faster: scribble over writing with the pen to erase it, or rub with your palm (both can be turned on in Settings).' },
      { name: 'Undo and Redo', keys: 'back mistake', what: 'Step back or forward.', steps: ['Tap the curved arrows.', 'Or tap the board twice with two fingers to undo, with three fingers to redo.'], tip: 'Undo also brings back a deleted page or a moved picture. The finger taps can be turned off in Menu ▸ Settings.' },
    ],
  },
  {
    title: 'Shapes, text and colour',
    items: [
      { name: 'Shapes', keys: 'rectangle circle arrow line triangle', what: 'Clean lines, arrows, boxes, circles and more.', steps: ['Tap Shapes and pick one.', 'Drag on the board.'], tip: 'Draw a box, then use Fill colour to make a coloured label.' },
      { name: 'Text', keys: 'type keyboard words', what: 'Typed text for titles and notes.', steps: ['Tap Text, then tap the board where it should go.', 'Type. Tap outside when done.'], tip: 'Typed headings with handwritten notes look clean in the saved PDF.' },
      { name: 'Fill colour', keys: 'bucket paint inside', what: 'Colours the inside of a shape or a closed drawing.', steps: ['Tap the bucket and pick a colour.', 'Tap inside the shape.'], tip: 'Colour the parts of a diagram (lens, prism, cell): easier to remember, and visible from far away on a board.' },
      { name: 'Select', keys: 'move resize rotate copy lock group', what: 'Move, resize, turn, copy, recolour or delete things.', steps: ['Tap the select arrow.', 'Tap an item, or draw around several.', 'Use the handles and the buttons that appear.'], tip: 'Lock a picture you write on so it does not move by accident.' },
      { name: 'Page links', keys: 'link jump go to page button', what: 'A button on anything that opens another page.', steps: ['Select it (a heading, a box, a question).', 'Tap Link and choose the page.', 'Tap the small Page button on it to go there.'], tip: 'Link each question to its solution page: one tap there, and the back button brings you back.' },
      { name: 'My elements', keys: 'keep save reuse diagram sticker element library', what: 'Keep a drawing and put it on any page later.', steps: ['Select the drawing and tap Keep; give it a name.', 'On any page of any notebook: Insert (+) ▸ My elements, tap it.'], tip: 'Draw a circuit or a ray diagram once; use it in every class.' },
      { name: 'Table', keys: 'rows columns grid style look theme colour stripes', what: 'A table you can type into, in many looks.', steps: ['Insert ▸ Table, pick a look, then slide to choose rows and columns.', 'Select the table and tap Table style to change its look, stripes, lines and text.'], tip: 'Great for observation tables in practicals and for marks or timetables.' },
    ],
  },
  {
    title: 'Pages',
    items: [
      { name: 'Scroll through pages', keys: 'scroll wheel mouse swipe up down next previous page', what: 'Go to the next or previous page without the buttons.', steps: ['Mouse: turn the wheel.', 'Touch with Stylus only on: sweep one finger up or down.', 'Turn it off in Settings.'], tip: 'Each page change is smooth; at the first or last page it gives a small bump.' },
      { name: 'Pages panel', keys: 'all pages reorder drag move copy', what: 'Every page of the notebook at the side.', steps: ['Tap the stacked-pages button.', 'Tap a page to open it.', 'Hold a page and move it to change the order.', 'The list icon at the top shows one page per row instead of two.'], tip: 'Drag a page out onto the board to copy everything on it into the page you are on.' },
      { name: 'Templates', keys: 'template question solution formula sheet weekly test lesson plan page layout', what: 'Ready-made teacher pages: Question / Solution, Formula sheet, Weekly test and Lesson plan.', steps: ['Open the Menu (☰).', 'Tap a template under the board patterns.', 'New pages keep it; tap Plain to go back to an empty page.'], tip: 'Question / Solution: write the question on the left, solve it on the right, so the class sees both at once.' },
      { name: 'Outline', keys: 'chapter topic name bookmark index contents', what: 'Give pages names (a chapter, a topic) and jump to them by name.', steps: ['Open the Pages panel and tap Outline.', 'Tap Name this page.', 'Tap a name in the Outline to open that page.'], tip: 'Name the first page of each chapter: a 100-page notebook becomes easy to move around in class.' },
      { name: 'All pages (full screen)', keys: 'grid expand overview', what: 'All pages as a grid.', steps: ['Pages panel ▸ Expand.'], tip: 'Use it for a quick recap: the whole topic at a glance before an exam or at the end of a class.' },
      { name: 'New page and page arrows', keys: 'add next previous', what: 'Add pages and move between them.', steps: ['Tap + for a new page; use the arrows to go back and forth.'], tip: 'Keep one idea per page: revising later is much easier.' },
      { name: 'Back to page', keys: 'back return previous jump', what: 'After a jump (Outline, Search, a link), a button above the page number takes you back.', steps: ['Jump to another page.', 'Tap the green Page button to go back; tap again to return.'], tip: 'Two pages, like a question and its solution, are one tap apart.' },
      { name: 'Board colour and paper', keys: 'background black white lines grid dots', what: 'Black, white or green boards with lines, grid or dots.', steps: ['Open the Menu and pick a colour and a paper.'], tip: 'Graph paper for physics plots, four lines for handwriting practice.' },
    ],
  },
  {
    title: 'PDF, slides and pictures',
    items: [
      { name: 'PDF / Book', keys: 'pdf book chapter import add end', what: 'Open a PDF and write on its pages.', steps: ['Insert ▸ PDF / Book and choose the file.', 'Choose where its pages go: at the end, after this page or at the start.'], tip: 'Add the next chapter at the end of the same notebook, so the whole book and your notes stay in one place.' },
      { name: 'PowerPoint', keys: 'slides pptx presentation', what: 'Show your slides and write on them.', steps: ['Insert ▸ PowerPoint and choose the file.'], tip: 'Write notes or answers right on the slides.' },
      { name: 'Picture and Crop', keys: 'image photo crop cut', what: 'Add a picture and keep only the part you need.', steps: ['Insert ▸ Picture.', 'Select the picture ▸ Crop, drag the corners, Done.'], tip: 'Crop a question from a photo of a book and solve it beside it.' },
    ],
  },
  {
    title: 'Tools',
    items: [
      { name: 'Laser pointer', keys: 'point show red', what: 'A glowing pointer that fades away.', steps: ['Tools ▸ Laser pointer.', 'Point and move.'], tip: 'Point without leaving marks when you explain a diagram to others.' },
      { name: 'Fading ink', keys: 'magic disappearing temporary vanish ink', what: 'Write like a pen; it fades away by itself.', steps: ['Tools ▸ Fading ink.', 'Write. Tap the tool again to change its colour or how long it stays.'], tip: 'Circle a step or draw an arrow while you explain, with nothing to erase afterwards.' },
      { name: 'Tape', keys: 'hide answer reveal cover', what: 'Hide answers, tap to show them.', steps: ['Tools ▸ Tape.', 'Drag a strip over the answer. Tap it to reveal.'], tip: 'Hide answers to test yourself while revising, or ask the class first and then reveal.' },
      { name: 'Spotlight and Screen cover', keys: 'focus dim curtain', what: 'Show only one part of the board.', steps: ['Tools ▸ Spotlight or Screen cover.'], tip: 'Reveal a long solution step by step.' },
      { name: 'Magnifier', keys: 'zoom lens big', what: 'A lens that makes small details big.', steps: ['Tools ▸ Magnifier and move it over the board.'], tip: 'Read small labels in a diagram, or show them to the back rows.' },
      { name: 'Zoom writing', keys: 'zoom write small big strip formula phone', what: 'Write big in a strip at the bottom; it lands small and neat on the page.', steps: ['Tools ▸ Zoom writing.', 'Write in the strip: the teal frame on the page shows where it goes.', 'Near the end the frame moves on; ↵ starts the next line, + and − change the size.'], tip: 'Long formulas on a phone, or labels in a crowded diagram.' },
      { name: 'Ruler, Protractor, Compass', keys: 'straight line angle circle geometry', what: 'Real drawing instruments on the board.', steps: ['Tools ▸ Ruler, Protractor or Compass.', 'Draw along the edge with the pen.'], tip: 'The pen snaps to the ruler edge: perfectly straight ray diagrams.' },
      { name: 'Equation', keys: 'latex formula maths fraction integral chemistry type', what: 'Type a formula (LaTeX) and get it sharp on the board.', steps: ['Insert ▸ Equation.', 'Type, or tap the keys (a/b, √, xⁿ, ∫ …) and examples.', 'Put on board. Select it ▸ Edit to change it.'], tip: 'Sharp on a big board and in a saved PDF; \\ce{H2O} writes chemistry too.' },
      { name: 'Graph', keys: 'plot function y = equation curve', what: 'Draws y = f(x) curves.', steps: ['Tools ▸ Graph.', 'Type an equation or tap an example.', 'Put on board.'], tip: 'Plot two curves together and ask where they meet.' },
      { name: 'Calculator', keys: 'math numbers', what: 'A calculator on the board.', steps: ['Tools ▸ Calculator.'], tip: 'Solve numericals without leaving your notes.' },
      { name: 'Timer', keys: 'clock countdown time', what: 'A countdown everyone can see.', steps: ['Tap Timer and set the minutes.'], tip: 'Time yourself on practice questions, or run quick class tests.' },
      { name: 'Subject helpers', keys: 'physics chemistry maths class 8 9 10 11 12 chapter pieces diagrams stamps lab beaker flask atom molecule benzene triangle circle cone graph vector', what: 'Ready pieces for every chapter of Physics, Chemistry and Maths, Classes 8 to 12: lab apparatus, atoms and molecules, lenses and circuits, triangles, graphs and solids.', steps: ['Menu ▸ Subject shapes, pick the subject\'s class, then the chapter.', 'Tap a piece, or drag it onto the board.'], tip: 'Build free-body diagrams or a cone with its labels in seconds.' },
    ],
  },
  {
    title: 'Class and groups',
    items: [
      { name: 'Poll A B C D', keys: 'vote quiz question', what: 'Quick hand-count of answers.', steps: ['Tools ▸ Poll and tap the counts.'], tip: 'Shows at once which wrong idea most students have.' },
      { name: 'Random picker', keys: 'name student choose dice', what: 'Picks a student at random.', steps: ['Tools ▸ Random picker and add names.'], tip: 'Fair turns: nobody feels left out.' },
      { name: 'Scoreboard', keys: 'team points game', what: 'Scores for teams.', steps: ['Tools ▸ Scoreboard.'], tip: 'Turn revision into a team quiz.' },
    ],
  },
  {
    title: 'Move, zoom and show',
    items: [
      { name: 'Read only', keys: 'lock view look protect safe', what: 'Look at the notes without changing them by mistake.', steps: ['Tap the page with the eye.', 'Slide, pinch and double tap to zoom; nothing is written or erased.', 'Tap Read only again to write.'], tip: 'Good for showing finished notes to the class.' },
      { name: 'Slide mode (hand)', keys: 'move pan zoom pinch', what: 'Move and zoom the board.', steps: ['Tap the hand.', 'Drag to move, pinch to zoom, double tap to zoom in or out.'], tip: 'Tap the frame button to see the whole page again.' },
      { name: 'Screenshot', keys: 'capture picture area', what: 'Saves a picture of part of the board.', steps: ['Tap the camera-frame button and drag over an area.'], tip: 'Save a key diagram to revise later or share with friends.' },
      { name: 'Full screen', keys: 'big hide browser', what: 'Hides everything except Physica Notes.', steps: ['Menu ▸ Full screen.'], tip: 'Use it on boards and projectors for a clean view.' },
    ],
  },
  {
    title: 'Save and share',
    items: [
      { name: 'Import files', keys: 'pdf picture photo powerpoint open book notebook', what: 'Turn a PDF, a picture or slides into a notebook.', steps: ['My notebooks ▸ the round + at the bottom ▸ Import files.', 'Pick one or more files: each becomes its own notebook.'], tip: 'The pages take the file\'s shape, and even a book of thousands of pages opens in seconds.' },
      { name: 'List or covers', keys: 'my notebooks rows grid view', what: 'See your notebooks as covers or as a list.', steps: ['My notebooks ▸ tap the list button at the top.'], tip: 'The list shows long names in full.' },
      { name: 'Save PDF', keys: 'export download print whatsapp telegram small send', what: 'Your notes as a sharp PDF.', steps: ['Menu ▸ Save PDF.', 'Choose this page, all pages or a range.', 'Turn on Small file to send it on WhatsApp or Telegram.'], tip: 'Small file makes photos and scanned book pages light; writing stays sharp.' },
      { name: 'Class screen', keys: 'projector tv second screen hdmi present audience students', what: 'A second window for the projector that shows only the page.', steps: ['Connect the projector to the laptop.', 'Menu ▸ Class screen. Move the new window to the projector and tap it for full screen.'], tip: 'You keep every tool on your laptop; the class sees only your writing, live.' },
      { name: 'Save picture', keys: 'png image export', what: 'The page as a picture.', steps: ['Menu ▸ Save picture.'], tip: 'Good for a single diagram or a homework question.' },
      { name: 'Share Physica Notes', keys: 'link friend teacher', what: 'Tell friends and teachers about Physica Notes.', steps: ['Menu ▸ Share.'], tip: 'Physica Notes is free for everyone.' },
    ],
  },
  {
    title: 'Settings',
    items: [
      { name: 'Edit toolbar', keys: 'customise buttons top bottom hexagon', what: 'Choose which buttons show, and where the bar sits.', steps: ['Menu ▸ Edit toolbar.'], tip: 'Put your six favourite tools on the floating hexagon to reach them anywhere.' },
      { name: 'Large buttons', keys: 'big board fingers', what: 'Bigger buttons for classroom boards.', steps: ['Menu ▸ Settings ▸ Large buttons.'], tip: 'Easier to hit from a step away from the board.' },
      { name: 'Your privacy', keys: 'privacy data safe', what: 'No account, no tracking. Everything stays on your device.', steps: ['Menu ▸ Privacy to read the full policy.'], tip: 'Clearing the app’s data or uninstalling removes the notebooks inside the app: keep a backup (Menu ▸ Backup all).' },
    ],
  },
];

/** The icon each feature has in the app (shown beside its name). */
const ICON: Record<string, string> = {
  Toolbar: 'tools', Notebooks: 'notebook', Saving: 'save', Pen: 'pk_pen', 'Colour flower': 'palette', Highlighter: 'pk_highlighter',
  'Perfect shapes by hand': 'magic', 'Group writing': 'pen', 'Stylus only': 'pk_pencil', Eraser: 'eraser', 'Undo and Redo': 'undo',
  Shapes: 'shapes', Text: 'text', 'Fill colour': 'bucket', Select: 'select', Table: 'table', 'Pages panel': 'pages',
  'All pages (full screen)': 'expand', 'New page and page arrows': 'plus', 'Board colour and paper': 'background', 'PDF / Book': 'pdf',
  PowerPoint: 'slides', 'Picture and Crop': 'crop', 'Laser pointer': 'laser', 'Fading ink': 'pen', Equation: 'calc', 'Class screen': 'fullscreen', Tape: 'tape', 'Spotlight and Screen cover': 'spotlight',
  Magnifier: 'magnifier', 'Ruler, Protractor, Compass': 'ruler', Graph: 'graph', Calculator: 'calc', Timer: 'timer', 'Subject helpers': 'atom',
  'Poll A B C D': 'poll', 'Random picker': 'dice', Scoreboard: 'score', 'Record lesson': 'record', 'Slide mode (hand)': 'pan', 'Read only': 'readonly',
  Screenshot: 'shot', 'Full screen': 'fullscreen', 'Import files': 'download', 'List or covers': 'list', 'Save PDF': 'download', 'Save picture': 'image', 'Share Physica Notes': 'share',
  'Edit toolbar': 'settings', 'Large buttons': 'bigger', 'Your privacy': 'shield',
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const words = (e: Entry) => `${e.name} ${e.keys ?? ''} ${e.what}`.toLowerCase();

/** Opens the guide over everything (white page, search on top). */
export function openGuide(host: HTMLElement): void {
  if (host.querySelector('.guide')) return;
  const el = document.createElement('section');
  el.className = 'guide';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Physica Notes guide');
  el.innerHTML = `
    <header class="gd-top">
      <div class="gd-bar"><h1>Guide</h1><button class="gd-tour" data-gd="tour">Take the tour</button><button class="gd-x" data-gd="close" aria-label="Close the guide">✕</button></div>
      <label class="gd-search"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5L21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input type="search" placeholder="Search a button, e.g. pen, PDF, tape" aria-label="Search the guide"></label>
    </header>
    <div class="gd-body">
      <p class="gd-intro">Everything Physica Notes can do, with the quickest way to do it.</p>
      ${GUIDE.map((s, si) => `<div class="gd-sec" data-s="${si}"><h2>${esc(s.title)}</h2>${s.items
        .map((e, i) => `<article class="gd-item" data-k="${esc(words(e))}" data-i="${si}-${i}"><h3><span class="gd-ic" aria-hidden="true">${icon(ICON[e.name] ?? 'help', 20)}</span>${esc(e.name)}</h3><p>${esc(e.what)}</p><ol>${e.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><p class="gd-tip"><b>Tip</b> ${esc(e.tip)}</p></article>`)
        .join('')}</div>`).join('')}
      <p class="gd-none" hidden>Nothing found. Try another word, like “colour” or “page”.</p>
    </div>`;
  host.appendChild(el);
  const input = el.querySelector('input') as HTMLInputElement;
  const none = el.querySelector('.gd-none') as HTMLElement;
  // Search as you type: matching features stay, sections without a match hide.
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    el.querySelectorAll<HTMLElement>('.gd-sec').forEach((sec) => {
      let any = false;
      sec.querySelectorAll<HTMLElement>('.gd-item').forEach((it) => {
        const ok = !q || q.split(/\s+/).every((w) => (it.dataset.k ?? '').includes(w));
        it.hidden = !ok;
        if (ok) any = true;
      });
      sec.hidden = !any;
      if (any) shown++;
    });
    none.hidden = shown > 0;
  });
  const close = () => {
    document.removeEventListener('keydown', onKey);
    fadeOut(el, 200);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-gd=close]')) close();
    else if ((e.target as HTMLElement).closest('[data-gd=tour]')) {
      close();
      window.setTimeout(() => startTour(host), 220);
    }
  });
}

const CARDS: [string, string, string][] = [
  ['✨', 'Notes that feel like magic', 'Write, draw and explain. On phone, tablet or board.'],
  ['🖊️', 'Ten real pens', 'Each pen keeps its own colour.'],
  ['📚', 'Everything in one notebook', 'Notes, PDFs and pictures together. Saves by itself.'],
  ['ⓘ', 'Everything, in one guide', 'Next: every button, explained. Find it again any time with the i in the Menu.'],
];

/**
 * Faint grey pictures scattered at angles behind the first card: tools and school subjects. [what, left %, top %, turn°, size px]
 * `what` is an app icon name, or a symbol in quotes ("π", "H₂O"): written as text in the correct maths/science form.
 */
const BG: [string, number, number, number, number][] = [
  // science
  ['atom', 24, 22, -10, 38], ['flask', 6, 36, 14, 42], ['"H₂O"', 50, 94, 0, 30], ['"E=mc²"', 60, 44, -6, 28],
  ['"π"', 90, 10, 12, 44], ['"∫"', 70, 6, 10, 46], ['"√x"', 94, 36, -10, 34], ['bolt', 30, 8, 16, 34], ['"θ"', 18, 46, 0, 34],
  // arts and languages
  ['palette', 8, 8, -14, 42], ['pk_brush', 88, 60, 28, 44], ['"♪"', 44, 26, -8, 38], ['map', 22, 88, -10, 40],
  ['"अ"', 4, 64, 0, 40], ['"Ψ"', 80, 46, 10, 34], ['abc', 96, 82, 14, 34],
  // commerce
  ['"₹"', 62, 24, 8, 38], ['"$"', 3, 88, -12, 36], ['"%"', 54, 72, 8, 30], ['graph', 36, 47, -10, 36],
  ['calc', 78, 88, -16, 38], ['"€"', 68, 66, 12, 32], ['"P & L"', 30, 72, -6, 24],
];

/** The short welcome shown the first time Physica Notes opens: four calm cards, then the full guide (Skip goes straight to it). */
export function showWelcome(host: HTMLElement, done: () => void): void {
  const back = document.createElement('div');
  back.className = 'welcome';
  const bg = BG.map(([n, x, y, r, z]) => `<i style="left:${x}%;top:${y}%;transform:translate(-50%,-50%) rotate(${r}deg);font-size:${z}px">${n.startsWith('"') ? esc(n.slice(1, -1)) : icon(n, z)}</i>`).join('');
  back.innerHTML = `<div class="wl-card" role="dialog" aria-label="Welcome to Physica Notes"><div class="wl-bg" aria-hidden="true">${bg}</div><div class="wl-ic" aria-hidden="true"></div><h2></h2><p></p><div class="wl-dots">${CARDS.map(() => '<i></i>').join('')}</div><div class="wl-btns"><button class="wl-skip" data-wl="skip">Skip</button><button class="wl-next" data-wl="next">Next</button></div></div>`;
  host.appendChild(back);
  let i = 0;
  const card = back.querySelector('.wl-card') as HTMLElement;
  const paint = () => {
    const [ic, h, p] = CARDS[i];
    (card.querySelector('.wl-ic') as HTMLElement).textContent = ic;
    (card.querySelector('h2') as HTMLElement).textContent = h;
    (card.querySelector('p') as HTMLElement).textContent = p;
    card.querySelectorAll('.wl-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
    card.classList.toggle('first', i === 0);
    (card.querySelector('[data-wl=next]') as HTMLElement).textContent = i === CARDS.length - 1 ? 'Show me' : 'Next';
    card.classList.remove('turn');
    void card.offsetWidth;
    card.classList.add('turn');
  };
  const end = () => {
    fadeOut(back, 220);
    done();
    // the first time, a short tour shows each button where it really is (the full guide stays under Menu ▸ ⓘ)
    window.setTimeout(() => startTour(host), 260);
  };
  back.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-wl]') as HTMLElement | null;
    if (!b) return;
    if (b.dataset.wl === 'skip' || i === CARDS.length - 1) return end();
    i++;
    paint();
  });
  paint();
}
