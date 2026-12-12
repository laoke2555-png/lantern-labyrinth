// Lantern Labyrinth — tuning constants and the palette.
// One place for every number the rest of the game reads, so a level's
// difficulty curve is a table, not a hunt through the code.

export const VIEW = {
  width: 1280,
  height: 800,
  mazeX: 28,
  mazeY: 28,
  mazeSize: 744,
  panelX: 796,
  panelW: 456,
};

export const PALETTE = {
  ink: '#0d1526',          // deepest background
  inkSoft: '#16223c',
  panel: '#131f38',
  panelEdge: '#2a3c63',
  paper: '#f2e4c4',        // warm parchment text
  paperDim: '#b8a888',
  gold: '#f5b942',
  goldBright: '#ffd97a',
  ember: '#ff7a3c',
  teal: '#2ec4b6',
  tealDeep: '#14665e',
  wallTop: '#2a3f68',
  wallFace: '#1b2a49',
  wallEdge: '#46679c',
  floorLit: '#97835f',
  floorSeen: '#4d4a5e',
  floorDark: '#0d1526',
  danger: '#e5484d',
  shade: '#8b7fd4',
  key: '#ffc93c',
  star: '#ffe9a3',
};

// Difficulty by level (1-based). `cells` is the maze in rooms; the tile
// grid is 2*cells+1 across. Levels past the table keep growing gently.
const LEVELS = [
  { cells: 11, keys: 1, stars: 5, shades: 1, braziers: 2, flasks: 2, braid: 0.10 },
  { cells: 13, keys: 2, stars: 6, shades: 2, braziers: 3, flasks: 2, braid: 0.09 },
  { cells: 15, keys: 2, stars: 7, shades: 2, braziers: 3, flasks: 3, braid: 0.08 },
  { cells: 16, keys: 3, stars: 7, shades: 3, braziers: 4, flasks: 3, braid: 0.07 },
  { cells: 18, keys: 3, stars: 8, shades: 4, braziers: 4, flasks: 3, braid: 0.06 },
  { cells: 20, keys: 3, stars: 9, shades: 5, braziers: 5, flasks: 4, braid: 0.05 },
];

export function levelSpec(level) {
  if (level <= LEVELS.length) return { ...LEVELS[level - 1] };
  const extra = level - LEVELS.length;
  const last = LEVELS[LEVELS.length - 1];
  return {
    cells: Math.min(26, last.cells + extra),
    keys: 3,
    stars: 9,
    shades: Math.min(8, last.shades + Math.floor(extra / 2)),
    braziers: 5,
    flasks: 4,
    braid: 0.05,
  };
}

export const CAMPAIGN_LEVELS = 6;

export const TUNING = {
  moveMs: 118,            // one tile step, animated
  shadeMoveMs: 430,       // shades drift slower than you walk
  oilMax: 100,
  oilDrainPerSec: 1.15,   // a full lantern lasts ~87 seconds
  flaskOil: 45,
  brazierOil: 100,        // braziers refill fully
  radiusFull: 5.6,        // lantern reveal radius in tiles, oil full
  radiusEmpty: 2.7,       // ...and sputtering
  pulseCharges: 3,        // compass pulses per level
  pulseShowMs: 2600,
  shadePenaltySec: 8,     // a shade's touch costs time
  invulnerableMs: 1600,
  starScore: 150,
  keyScore: 100,
  levelScore: 500,
};

export const CONTROLS_TEXT = [
  ['WASD / Arrow keys', 'walk the corridors'],
  ['Click a lit tile', 'pathfind there'],
  ['Space', 'compass pulse — show the way'],
  ['C or right-click', 'chalk a mark'],
  ['P', 'pause'],
  ['R', 'restart the level'],
  ['M', 'sound on / off'],
  ['H', 'help'],
];
