// Emberline Tactics — battle rules: grid, movement, forecasts, objectives.
import { CLASSES, COLS, LEVELS, ROWS, SQUAD, TERRAIN } from './data.js';
import { clamp, dist, key, makeRng } from './rng.js';

let nextId = 1;
function makeUnit(side, cls, name, x, y, ai) {
  const c = CLASSES[cls];
  return {
    id: nextId++, side, cls, name, ai: ai || null,
    x, y, fx: x, fy: y, anchor: { x, y },
    hp: c.hp, maxHp: c.hp, ap: 2, overwatch: false, skillCd: 0,
    flash: 0, lunge: 0, dead: false,
  };
}

export function createCampaign(seed) {
  nextId = 1;
  return {
    seed, rng: makeRng(seed),
    screen: 'title', levelIdx: 0, round: 1, phase: 'player',
    units: [], selectedId: null, mode: 'idle', preview: null,
    cursor: { x: 0, y: 3 }, hover: null, busy: false, demo: false,
    beaconHold: 0, log: [], floats: [], shots: [], message: '',
    upgrades: { dmg: 0, move: 0 }, carryHp: null,
    stats: { rounds: 0, kills: 0, fired: 0, hit: 0, taken: 0 },
    outcome: null, time: 0, showHelp: false,
  };
}

export function levelOf(s) { return LEVELS[s.levelIdx]; }
export function terrainAt(s, x, y) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return levelOf(s).map[y][x];
}
export const alive = (u) => u && !u.dead && u.hp > 0;
export const players = (s) => s.units.filter((u) => u.side === 'player' && alive(u));
export const enemies = (s) => s.units.filter((u) => u.side === 'enemy' && alive(u));
export const foesOf = (s, u) => s.units.filter((v) => v.side !== u.side && alive(v));
export const unitAt = (s, x, y) => s.units.find((u) => alive(u) && u.x === x && u.y === y) || null;
export const selected = (s) => s.units.find((u) => u.id === s.selectedId && alive(u)) || null;

export function startLevel(s, idx) {
  s.levelIdx = idx; s.round = 1; s.phase = 'player'; s.beaconHold = 0;
  s.preview = null; s.mode = 'idle'; s.outcome = null; s.floats = []; s.shots = [];
  const lv = LEVELS[idx];
  s.units = SQUAD.map((m, i) => {
    const u = makeUnit('player', m.cls, m.name, lv.squadAt[i][0], lv.squadAt[i][1]);
    if (s.carryHp && s.carryHp[i] != null) u.hp = clamp(s.carryHp[i], 1, u.maxHp);
    return u;
  });
  for (const f of lv.foes) s.units.push(makeUnit('enemy', f.cls, CLASSES[f.cls].label, f.x, f.y, f.ai));
  s.selectedId = s.units[0].id;
  s.cursor = { x: s.units[0].x, y: s.units[0].y };
  s.log = [lv.title + ' — ' + lv.objective];
  s.screen = 'battle';
}

export function movePoints(s, u) {
  return CLASSES[u.cls].move + (u.side === 'player' ? s.upgrades.move : 0);
}
export function rangeOf(s, u, from) {
  const base = CLASSES[u.cls].range;
  const hill = terrainAt(s, from ? from.x : u.x, from ? from.y : u.y) === 'H';
  return base + (hill && base > 1 ? 1 : 0);
}
export function damageOf(s, u) {
  return CLASSES[u.cls].dmg + (u.side === 'player' ? s.upgrades.dmg : 0);
}

// Breadth-first reachable tiles with the path to each (river and bodies block).
export function reachable(s, u) {
  const limit = movePoints(s, u);
  const seen = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [] }]]);
  const queue = [{ x: u.x, y: u.y, cost: 0, path: [] }];
  while (queue.length) {
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy, k = key(x, y);
      const t = terrainAt(s, x, y);
      if (!t || seen.has(k)) continue;
      const step = TERRAIN[t].move;
      if (!isFinite(step) || cur.cost + step > limit) continue;
      const occ = unitAt(s, x, y);
      if (occ && occ.id !== u.id) continue;
      const node = { x, y, cost: cur.cost + step, path: [...cur.path, { x, y }] };
      seen.set(k, node); queue.push(node);
    }
  }
  seen.delete(key(u.x, u.y));
  return seen;
}

export function targetsInRange(s, u, from) {
  const at = from || u, r = rangeOf(s, u, at);
  return foesOf(s, u).filter((v) => dist(at, v) <= r && dist(at, v) >= 1);
}

// The honest forecast shown before any attack is confirmed.
export function forecast(s, att, def, opts = {}) {
  const dmg = opts.dmg != null ? opts.dmg : damageOf(s, att);
  let hit = CLASSES[att.cls].hit;
  const notes = [];
  if (terrainAt(s, att.x, att.y) === 'H') { hit += 10; notes.push('hill +10%'); }
  if (terrainAt(s, def.x, def.y) === 'F' && !opts.ignoreCover) { hit -= 20; notes.push('forest cover −20%'); }
  if (opts.ignoreCover) notes.push('ignores cover');
  if (opts.overwatch) { hit -= 10; notes.push('overwatch −10%'); }
  hit = clamp(hit, 35, 97);
  let counter = null;
  if (!opts.noCounter && dist(att, def) <= rangeOf(s, def) && dmg < def.hp) {
    counter = { dmg: Math.ceil(damageOf(s, def) / 2), hit: clamp(CLASSES[def.cls].hit - 10, 30, 95) };
  }
  return { dmg, hit, notes, counter, lethal: dmg >= def.hp };
}

export function applyDamage(s, target, amount, label) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  s.floats.push({ x: target.x, y: target.y, text: label || ('-' + amount), color: '#ffd9a0', t: 0 });
  if (target.hp <= 0 && !target.dead) {
    target.dead = true; target.overwatch = false;
    s.floats.push({ x: target.x, y: target.y, text: 'DOWN', color: '#ff5a4d', t: 0 });
    if (target.side === 'enemy') s.stats.kills++;
    return true;
  }
  return false;
}

// Returns 'victory' | 'defeat' | null for the current level.
export function checkOutcome(s) {
  if (players(s).length === 0) return 'defeat';
  const lv = levelOf(s);
  if (lv.kind === 'rout' && enemies(s).length === 0) return 'victory';
  if (lv.kind === 'beacon' && s.beaconHold >= 2) return 'victory';
  if (lv.kind === 'captain' && !enemies(s).some((u) => u.cls === 'captain')) return 'victory';
  return null;
}

export function beaconTile(s) {
  const lv = levelOf(s);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
    if (lv.map[y][x] === 'O') return { x, y };
  return null;
}

export function turnOrder(s) {
  return s.units.filter(alive).slice().sort((a, b) =>
    CLASSES[b.cls].speed - CLASSES[a.cls].speed || a.id - b.id);
}

export function logLine(s, text) {
  s.log.unshift(text);
  if (s.log.length > 5) s.log.length = 5;
}
