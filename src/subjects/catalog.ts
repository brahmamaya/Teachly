import { NLM_CATEGORIES, NLM_COMPONENTS, type Comp } from './nlm';
import * as B from './basics';
import * as M from './maths';
import * as P from './physics-school';
import * as CH from './chemistry';
import * as MS from './maths-school';
import { compose, type Kit } from './compose';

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

/** A class of chapters: names, the short names on the dock, and their pieces. Ids are `${prefix}-${n}`. */
const chs = (prefix: string, list: [string, string, Kit][]): Chapter[] => list.map(([name, short, kit], i) => ({ id: `${prefix}-${i + 1}`, name, short, ...kit }));
const cls = (id: string, n: string, chapters: Chapter[]) => ({ id, name: `Class ${n}`, chapters });
const all = (kit: Kit): Kit => compose([[kit, kit.comps.map((c) => c.id)]]);

export const SUBJECTS: Subject[] = [
  {
    id: 'physics',
    name: 'Physics',
    classes: [
      cls('8', '8', chs('phy-8', [
        ['Force and Pressure', 'Force', P.FORCE8], ['Friction', 'Friction', P.FRICTION8], ['Sound', 'Sound', P.SOUND],
        ['Light', 'Light', P.LIGHT8], ['Some Natural Phenomena', 'Lightning', P.NATURE8], ['Stars and the Solar System', 'Solar system', P.STARS8],
      ])),
      cls('9', '9', chs('phy-9', [
        ['Motion', 'Motion', P.MOTION9], ['Force and Laws of Motion', 'Laws of motion', P.LAWS9], ['Gravitation', 'Gravitation', P.GRAV9],
        ['Work and Energy', 'Work & energy', P.ENERGY9], ['Sound', 'Sound', P.SOUND9],
      ])),
      cls('10', '10', chs('phy-10', [
        ['Light: Reflection and Refraction', 'Light', P.LIGHT10], ['The Human Eye and the Colourful World', 'Human eye', P.EYE10],
        ['Electricity', 'Electricity', P.ELEC10], ['Magnetic Effects of Electric Current', 'Magnetic effects', P.MAG10],
      ])),
      { id: '11', name: 'Class 11', chapters: c11 },
      { id: '12', name: 'Class 12', chapters: c12 },
    ],
  },
  {
    id: 'chemistry',
    name: 'Chemistry',
    classes: [
      cls('chem-8', '8', chs('chem-8', [
        ['Lab apparatus', 'Lab', CH.LAB], ['Metals and Non-metals', 'Metals', CH.METALS8], ['Combustion and Flame', 'Flame', CH.FLAME8],
        ['Chemical Effects of Electric Current', 'Electroplating', CH.ELECCHEM8], ['Acids, Bases and Indicators', 'Acids & bases', CH.ACIDS8],
      ])),
      cls('chem-9', '9', chs('chem-9', [
        ['Matter in Our Surroundings', 'Matter', CH.MATTER9], ['Is Matter Around Us Pure?', 'Separation', CH.PURE9],
        ['Atoms and Molecules', 'Molecules', CH.ATOMS9], ['Structure of the Atom', 'Atom', CH.STRUCT9],
      ])),
      cls('chem-10', '10', chs('chem-10', [
        ['Chemical Reactions and Equations', 'Reactions', CH.REACT10], ['Acids, Bases and Salts', 'Acids & bases', CH.ACIDS10],
        ['Metals and Non-metals', 'Metals', CH.METALS10], ['Carbon and its Compounds', 'Carbon', CH.CARBON10],
      ])),
      cls('chem-11', '11', chs('chem-11', [
        ['Some Basic Concepts of Chemistry', 'Basic concepts', CH.BASIC11], ['Structure of Atom', 'Atom', CH.STRUCT11],
        ['Classification of Elements', 'Periodic table', CH.PERIODIC], ['Chemical Bonding', 'Bonding', CH.BONDING],
        ['Thermodynamics', 'Thermodynamics', CH.THERMO11], ['Equilibrium', 'Equilibrium', CH.EQUIL], ['Redox Reactions', 'Redox', CH.REDOX],
        ['Organic Chemistry: Basic Principles', 'Organic', CH.ORGANIC11], ['Hydrocarbons', 'Hydrocarbons', CH.HYDRO],
      ])),
      cls('chem-12', '12', chs('chem-12', [
        ['Solutions', 'Solutions', CH.SOLUTIONS], ['Electrochemistry', 'Electrochemistry', CH.ELECTRO], ['Chemical Kinetics', 'Kinetics', CH.KINETICS],
        ['The d- and f-Block Elements', 'd & f block', CH.DBLOCK], ['Coordination Compounds', 'Coordination', CH.COORDN],
        ['Haloalkanes and Haloarenes', 'Haloalkanes', CH.HALO], ['Alcohols, Phenols and Ethers', 'Alcohols', CH.ALCOHOLS],
        ['Aldehydes, Ketones and Carboxylic Acids', 'Carbonyls', CH.CARBONYL], ['Amines', 'Amines', CH.AMINES], ['Biomolecules', 'Biomolecules', CH.BIO],
      ])),
    ],
  },
  {
    id: 'maths',
    name: 'Maths',
    classes: [
      cls('math-8', '8', chs('math-c8', [
        ['Quadrilaterals', 'Quadrilaterals', MS.QUAD8], ['Data Handling', 'Graphs & charts', MS.DATA8], ['Mensuration', 'Mensuration', MS.MENS8],
        ['Introduction to Graphs', 'Graphs', MS.GRAPH8], ['Visualising Solid Shapes', 'Solids', all(M.SOLIDS)],
      ])),
      cls('math-9', '9', chs('math-c9', [
        ['Number Systems', 'Number line', MS.NUM9], ['Coordinate Geometry', 'Coordinates', all(M.COORD)], ['Lines and Angles', 'Lines & angles', MS.LINES9],
        ['Triangles', 'Triangles', all(M.TRIANGLES)], ['Quadrilaterals', 'Quadrilaterals', MS.QUAD8], ['Circles', 'Circles', MS.CIRC9],
        ['Surface Areas and Volumes', 'Solids', all(M.SOLIDS)], ['Statistics', 'Statistics', MS.STATS9],
      ])),
      cls('math-10', '10', chs('math-c10', [
        ['Polynomials', 'Polynomials', MS.POLY10], ['Pair of Linear Equations', 'Linear equations', MS.PAIR10], ['Triangles', 'Triangles', MS.TRI10],
        ['Coordinate Geometry', 'Coordinates', MS.COORD10], ['Trigonometry, Heights and Distances', 'Trigonometry', MS.TRIG10], ['Circles', 'Circles', all(M.CIRCLES)],
        ['Areas Related to Circles', 'Circle areas', MS.AREAS10], ['Surface Areas and Volumes', 'Solids', all(M.SOLIDS)], ['Statistics', 'Statistics', MS.STATS10],
        ['Probability', 'Probability', MS.PROB12],
      ])),
      cls('math-11', '11', chs('math-c11', [
        ['Sets', 'Sets', MS.SETS11], ['Trigonometric Functions', 'Trigonometry', all(M.TRIG)], ['Straight Lines', 'Straight lines', MS.LINES11],
        ['Conic Sections', 'Conics', all(M.CONICS)], ['Introduction to Three Dimensional Geometry', '3D', MS.THREED], ['Limits and Derivatives', 'Limits', MS.LIMITS11],
        ['Statistics', 'Statistics', MS.STATS11], ['Probability', 'Probability', MS.PROB12],
      ])),
      cls('math-12', '12', chs('math-c12', [
        ['Relations and Functions', 'Functions', MS.REL12], ['Inverse Trigonometric Functions', 'Inverse trig', MS.INVTRIG], ['Application of Derivatives', 'Derivatives', MS.DERIV12],
        ['Integrals and their Applications', 'Integrals', MS.INTEG12], ['Differential Equations', 'Diff. equations', MS.DIFFEQ], ['Vector Algebra', 'Vectors', MS.VEC12],
        ['Three Dimensional Geometry', '3D', MS.THREED], ['Linear Programming', 'LPP', MS.LPP12], ['Probability', 'Probability', MS.PROB12],
      ])),
    ],
  },
];

/** Find a chapter by its id (the one saved in the settings). */
export function chapterById(id: string | null | undefined): { subject: Subject; chapter: Chapter } | null {
  if (!id) return null;
  for (const s of SUBJECTS) for (const c of s.classes) for (const ch of c.chapters) if (ch.id === id) return { subject: s, chapter: ch };
  return null;
}
