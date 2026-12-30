import DSO_TUPLES from '../data/dsos.json' with { type: 'json' };
import MINOR_TUPLES from '../data/minorBodies.json' with { type: 'json' };
import STAR_TUPLES from '../data/stars.json' with { type: 'json' };

const DSO_TYPE_LABELS = {
  Gx: 'Galaxy',
  GC: 'Globular Cluster',
  OC: 'Open Cluster',
  'C+N': 'Cluster + Nebula',
  PN: 'Planetary Nebula',
  EN: 'Emission / HII Nebula',
  RN: 'Reflection Nebula',
  DN: 'Dark Nebula',
  SNR: 'Supernova Remnant',
  QSO: 'Quasar / Active Galaxy',
  DSO: 'Deep Sky Object',
};

const DSO_TYPE_INDEX = {
  Gx: 0,
  GC: 1,
  OC: 2,
  'C+N': 3,
  PN: 4,
  EN: 5,
  RN: 6,
  DN: 7,
  SNR: 8,
  QSO: 9,
  DSO: 10,
};

const MINOR_TYPE_LABELS = {
  DP: 'Dwarf Planet / Plutino',
  TNO: 'Trans-Neptunian Object',
  AST: 'Minor Planet (Asteroid)',
  COM: 'Periodic Comet',
};

// Decode compact Stellarium Hipparcos/Gaia DR3 star tuples:
// [id, raHours, decDeg, mag, bv, name?, bayer?, con?]
export const STARS = STAR_TUPLES.map((t) => ({
  id: t[0],
  ra: t[1],
  dec: t[2],
  mag: t[3],
  bv: t[4],
  name: t[5] || '',
  bayer: t[6] || '',
  con: t[7] || '',
}));

// Decode compact Stellarium DSO tuples:
// [id, desig, name, typeCode, raHours, decDeg, mag, majAxArcmin, distKpc, aliases]
export const DSOS = DSO_TUPLES.map((t) => {
  const typeCode = t[3];
  const desig = t[1];
  const name = t[2] || '';
  return {
    id: t[0],
    desig,
    name,
    displayName: name ? `${name} (${desig})` : desig,
    shortLabel: name ? (desig.startsWith('M ') ? `${desig} ${name}` : name) : desig,
    typeCode,
    typeIndex: DSO_TYPE_INDEX[typeCode] ?? 10,
    typeLabel: DSO_TYPE_LABELS[typeCode] || 'Deep Sky Object',
    ra: t[4],
    dec: t[5],
    mag: t[6],
    majAx: t[7] || 0,
    distKpc: t[8],
    aliases: t[9] || '',
    isMessier: desig.startsWith('M '),
    isCaldwell: /^C \d+$/.test(desig) || /(^|, )C \d+(,|$)/.test(t[9] || ''),
  };
});

// Decode compact Stellarium minor body orbital-element tuples:
// [id, name, typeCode, absMag, slope, epochJD, iDeg, nodeDeg, argDeg, e, aAU, M0Deg, nDegDay]
export const MINOR_BODIES = MINOR_TUPLES.map((t) => {
  const id = t[0];
  const typeCode = t[2];
  return {
    id,
    name: t[1],
    typeCode,
    typeLabel: id === '1ceres' ? 'Dwarf Planet / Asteroid' : MINOR_TYPE_LABELS[typeCode] || 'Minor Body',
    absMag: t[3],
    slope: t[4],
    epochJD: t[5],
    iDeg: t[6],
    nodeDeg: t[7],
    argDeg: t[8],
    e: t[9],
    aAU: t[10],
    M0Deg: t[11],
    nDegDay: t[12],
  };
});

export const DSO_TYPE_COLORS = [
  [0.98, 0.72, 0.42], // 0 Gx: warm amber
  [1.0, 0.86, 0.44], // 1 GC: gold
  [0.98, 0.92, 0.56], // 2 OC: pale yellow
  [0.92, 0.62, 0.88], // 3 C+N: lilac
  [0.38, 0.92, 0.84], // 4 PN: cyan-teal
  [0.96, 0.44, 0.56], // 5 EN: rose
  [0.48, 0.74, 1.0], // 6 RN: sky blue
  [0.45, 0.52, 0.62], // 7 DN: muted slate
  [0.98, 0.52, 0.36], // 8 SNR: coral
  [0.76, 0.58, 1.0], // 9 QSO: violet
  [0.7, 0.78, 0.92], // 10 DSO: neutral
];
