import { NLM_CATEGORIES, NLM_COMPONENTS, type Comp } from './nlm';
import * as B from './basics';
import * as M from './maths';

// Optional subject helpers. Pick Menu > Subject > Physics > Class > Chapter and a button for that
// chapter appears on the toolbar; it opens a tray of ready-made pieces to drag onto the board.

export interface Chapter {
  id: string;
  name: string;
  /** Short name on the toolbar button. */
  short: string;
  /** Pieces for this chapter (none yet = "coming soon"). */
  cats?: string[];
  comps?: Comp[];
  /** Ids of the most used pieces: shown as small symbols on the dock next to the toolbar. */
  quick?: string[];
}

export interface Subject {
  id: string;
  name: string;
  classes: { id: string; name: string; chapters: Chapter[] }[];
}

const soon = (names: string[], cls: string): Chapter[] => names.map((n, i) => ({ id: `phy-${cls}-${i + 1}`, name: n, short: n }));

const CLASS11 = [
  'Units and Measurements',
  'Motion in a Straight Line',
  'Motion in a Plane',
  'Laws of Motion',
  'Work, Energy and Power',
  'System of Particles and Rotational Motion',
  'Gravitation',
  'Mechanical Properties of Solids',
  'Mechanical Properties of Fluids',
  'Thermal Properties of Matter',
  'Thermodynamics',
  'Kinetic Theory',
  'Oscillations',
  'Waves',
];
const CLASS12 = [
  'Electric Charges and Fields',
  'Electrostatic Potential and Capacitance',
  'Current Electricity',
  'Moving Charges and Magnetism',
  'Magnetism and Matter',
  'Electromagnetic Induction',
  'Alternating Current',
  'Electromagnetic Waves',
  'Ray Optics and Optical Instruments',
  'Wave Optics',
  'Dual Nature of Radiation and Matter',
  'Atoms',
  'Nuclei',
  'Semiconductor Electronics',
];

/** Every chapter's basic pieces (see basics.ts), with the short name shown on the dock. */
const withPieces = (chs: Chapter[], kits: [string, { cats: string[]; comps: Comp[]; quick: string[] } | null][]): Chapter[] =>
  chs.map((c, i) => (kits[i]?.[1] ? { ...c, short: kits[i][0], ...kits[i][1] } : c));
const c11 = withPieces(soon(CLASS11, '11'), [
  ['Units', B.UNITS], ['Motion 1D', B.STRAIGHT], ['Motion 2D', B.PLANE], ['NLM', null], ['Work & energy', B.WORK], ['Rotation', B.ROTATION],
  ['Gravitation', B.GRAVITY], ['Solids', B.SOLIDS], ['Fluids', B.FLUIDS], ['Heat', B.THERMAL], ['Thermodynamics', B.THERMO], ['Kinetic theory', B.KINETIC],
  ['SHM', B.SHM], ['Waves', B.WAVES],
]);
// Chapter 4: Laws of Motion (Newton's laws) has its pieces ready.
c11[3] = { id: 'phy-11-nlm', name: "Laws of Motion (Newton's laws)", short: 'NLM', cats: NLM_CATEGORIES, comps: NLM_COMPONENTS, quick: ['b1', 'w30', 'sp', 'p0', 'pw', 'ground', 'ceil', 'wall', 'rope', 'atw', 'tab', 'ptwo', 'elev', 'mk'] };

const c12 = withPieces(soon(CLASS12, '12'), [
  ['Charges & fields', B.CHARGES], ['Capacitance', B.CAPACITANCE], ['Current', B.CURRENT], ['Magnetic effects', B.MAG_CURRENT], ['Magnetism', B.MAGNETISM],
  ['EMI', B.EMI], ['AC', B.AC], ['EM waves', B.EMWAVES], ['Ray optics', B.RAY], ['Wave optics', B.WAVE_OPTICS], ['Dual nature', B.DUAL], ['Atoms', B.ATOMS],
  ['Nuclei', B.NUCLEI], ['Semiconductors', B.SEMI],
]);

/** Maths: pieces for the diagrams drawn most often (see maths.ts). */
const mathsCh = (cls: string, list: [string, string, { cats: string[]; comps: Comp[]; quick: string[] }][]): Chapter[] =>
  list.map(([name, short, kit], i) => ({ id: `math-${cls}-${i + 1}`, name, short, ...kit }));

export const SUBJECTS: Subject[] = [
  {
    id: 'physics',
    name: 'Physics',
    classes: [
      { id: '11', name: 'Class 11', chapters: c11 },
      { id: '12', name: 'Class 12', chapters: c12 },
    ],
  },
  {
    id: 'maths',
    name: 'Maths',
    classes: [
      {
        id: '9-10',
        name: 'Class 9 – 10',
        chapters: mathsCh('10', [
          ['Coordinate Geometry', 'Coordinates', M.COORD],
          ['Triangles', 'Triangles', M.TRIANGLES],
          ['Circles', 'Circles', M.CIRCLES],
          ['Trigonometry, Heights and Distances', 'Trigonometry', M.TRIG],
          ['Surface Areas and Volumes', 'Solids', M.SOLIDS],
          ['Probability and Sets', 'Probability', M.PROB],
        ]),
      },
      {
        id: '11-12',
        name: 'Class 11 – 12',
        chapters: mathsCh('12', [
          ['Conic Sections', 'Conics', M.CONICS],
          ['Graphs of functions, Calculus', 'Graphs', M.GRAPHS],
          ['Vectors, 3D and Linear Programming', 'Vectors', M.VECTORS],
          ['Sets, Probability', 'Sets', M.PROB],
          ['Trigonometric Functions', 'Trigonometry', M.TRIG],
        ]),
      },
    ],
  },
];

/** Find a chapter by its id (the one saved in the settings). */
export function chapterById(id: string | null | undefined): { subject: Subject; chapter: Chapter } | null {
  if (!id) return null;
  for (const s of SUBJECTS) for (const c of s.classes) for (const ch of c.chapters) if (ch.id === id) return { subject: s, chapter: ch };
  return null;
}
