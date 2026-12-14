// Emberline Tactics — static design data: layout, classes, terrain, levels.
export const W = 1280, H = 720;
export const COLS = 9, ROWS = 7;
export const BOARD = { x: 34, y: 92, tw: 92, th: 76 };
export const PANEL = { x: 884, y: 92, w: 362, h: 532 };

export const TERRAIN = {
  '.': { name: 'Ember plain', move: 1 },
  F: { name: 'Ashwood forest · cover −20% to be hit', move: 1, cover: 20 },
  H: { name: 'Cinder hill · +1 range, +10% hit', move: 1, hill: true },
  R: { name: 'River · blocks movement', move: Infinity },
  B: { name: 'Stone bridge', move: 1 },
  O: { name: 'Beacon · hold it for 2 rounds', move: 1, beacon: true },
};

export const CLASSES = {
  blade:  { label: 'Blade',  hp: 34, move: 3, range: 1, dmg: 11, hit: 88, speed: 6, color: '#ffb03a', skill: 'Whirlwind', skillDesc: '8 dmg, all adjacent foes' },
  archer: { label: 'Archer', hp: 24, move: 3, range: 3, dmg: 9,  hit: 85, speed: 9, color: '#39d6c0', skill: 'Piercing Shot', skillDesc: 'range 4, ignores cover' },
  pyre:   { label: 'Pyre',   hp: 22, move: 3, range: 2, dmg: 8,  hit: 86, speed: 5, color: '#ff6a4d', skill: 'Ember Nova', skillDesc: '9 dmg cross, range 3' },
  raider: { label: 'Raider', hp: 17, move: 3, range: 1, dmg: 5,  hit: 74, speed: 7, color: '#c94f6d' },
  slinger:{ label: 'Slinger',hp: 13, move: 3, range: 3, dmg: 4,  hit: 72, speed: 8, color: '#9b6dd6' },
  brute:  { label: 'Brute',  hp: 28, move: 2, range: 1, dmg: 7,  hit: 70, speed: 3, color: '#8a4b3a' },
  captain:{ label: 'Captain Vex', hp: 34, move: 3, range: 2, dmg: 7, hit: 78, speed: 6, color: '#e23b3b' },
};

export const SQUAD = [
  { cls: 'blade', name: 'Mara' },
  { cls: 'archer', name: 'Juno' },
  { cls: 'pyre', name: 'Sef' },
];

export const LEVELS = [
  {
    title: 'Level 1 · Ember Ford',
    objective: 'Defeat every enemy across the river.',
    kind: 'rout',
    map: [
      '..F...F..',
      '.H..R..H.',
      '..F.R.F..',
      '....B....',
      '.F..R..F.',
      '..H.R.H..',
      '..F...F..',
    ],
    squadAt: [[0, 2], [0, 3], [0, 4]],
    foes: [
      { cls: 'raider', x: 8, y: 1, ai: 'aggressive' },
      { cls: 'slinger', x: 7, y: 3, ai: 'guard' },
      { cls: 'brute', x: 6, y: 3, ai: 'guard' },
      { cls: 'raider', x: 8, y: 5, ai: 'flanker' },
    ],
  },
  {
    title: 'Level 2 · Hold the Beacon',
    objective: 'End your turn with a unit on the beacon, 2 rounds.',
    kind: 'beacon',
    map: [
      '..F...F..',
      '.H.....H.',
      '...F.F...',
      '.F..O..F.',
      '...F.F...',
      '.H.....H.',
      '..F...F..',
    ],
    squadAt: [[0, 2], [0, 3], [0, 4]],
    foes: [
      { cls: 'raider', x: 6, y: 2, ai: 'guard' },
      { cls: 'slinger', x: 8, y: 3, ai: 'guard' },
      { cls: 'raider', x: 6, y: 4, ai: 'guard' },
      { cls: 'raider', x: 8, y: 0, ai: 'flanker' },
      { cls: 'slinger', x: 8, y: 6, ai: 'aggressive' },
    ],
  },
  {
    title: 'Level 3 · Captain Vex',
    objective: 'Defeat Captain Vex. Her guard will not yield.',
    kind: 'captain',
    map: [
      '.F...F...',
      '..H.R.H..',
      '.F..R..F.',
      '....B....',
      '.F..R..F.',
      '..H.R.H..',
      '...F.F...',
    ],
    squadAt: [[0, 2], [0, 3], [0, 4]],
    foes: [
      { cls: 'captain', x: 8, y: 3, ai: 'guard' },
      { cls: 'brute', x: 6, y: 3, ai: 'guard' },
      { cls: 'slinger', x: 8, y: 1, ai: 'guard' },
      { cls: 'slinger', x: 8, y: 5, ai: 'aggressive' },
      { cls: 'raider', x: 7, y: 6, ai: 'flanker' },
    ],
  },
];

export const UPGRADES = [
  { id: 'mend', label: 'Mend the squad', desc: 'Heal every living unit by 10 HP' },
  { id: 'edge', label: 'Ember edge', desc: '+2 damage for the whole squad' },
  { id: 'boots', label: 'Ashrunner boots', desc: '+1 movement for the whole squad' },
];
