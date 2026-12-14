// Emberline Tactics — input, turn flow, enemy AI, demo autopilot, boot.
import { CLASSES, COLS, LEVELS, ROWS } from './data.js';
import {
  alive, applyDamage, beaconTile, checkOutcome, createCampaign, damageOf, enemies,
  foesOf, forecast, levelOf, logLine, players, rangeOf, reachable, selected,
  startLevel, targetsInRange, terrainAt, unitAt,
} from './engine.js';
import { buttons, draw, pixelToTile } from './render.js';
import { sfx, unlockAudio } from './audio.js';
import { dist, key } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const demoSeed = params.get('demo');
const shot = params.get('shot');
const seed = demoSeed != null ? (parseInt(demoSeed, 10) || 1) : 20261213;
const s = createCampaign(seed);
s.hoverBtn = null; s.returnTo = 'title';
const speed = () => (s.demo ? 0.32 : 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms * speed()));
const byId = (id) => s.units.find((u) => u.id === id);

function toast(msg) { s.message = msg; setTimeout(() => { if (s.message === msg) s.message = ''; }, 1600); }

function refreshSelection() {
  const u = selected(s);
  if (!u || u.ap <= 0) {
    const next = players(s).find((p) => p.ap > 0);
    if (next) { s.selectedId = next.id; s.cursor = { x: next.x, y: next.y }; }
  }
}

// ---------- combat execution ----------
async function animateShot(att, def, color) {
  const sh = { x0: att.x, y0: att.y, x1: def.x, y1: def.y, t: 0, color };
  s.shots.push(sh);
  const t0 = performance.now(), dur = 300 * speed();
  await new Promise((done) => {
    const step = (now) => {
      sh.t = Math.min(1, (now - t0) / dur);
      if (sh.t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
  s.shots = s.shots.filter((x) => x !== sh);
}

async function resolveHit(att, def, fc, opts = {}) {
  if (dist(att, def) > 1) { sfx.shot(); await animateShot(att, def, CLASSES[att.cls].color); }
  else { att.lunge = 0.01; sfx.swing(); await sleep(240); att.lunge = 0; }
  if (att.side === 'player') s.stats.fired++;
  const roll = s.rng() * 100;
  if (roll < fc.hit) {
    if (att.side === 'player') s.stats.hit++;
    if (def.side === 'player') s.stats.taken += fc.dmg;
    sfx.hit();
    const died = applyDamage(s, def, fc.dmg);
    logLine(s, att.name + ' hits ' + def.name + ' for ' + fc.dmg + (died ? ' — down!' : ' (' + def.hp + ' HP left)'));
    if (died) sfx.down();
    await sleep(320);
    return died;
  }
  sfx.miss();
  s.floats.push({ x: def.x, y: def.y, text: 'MISS', color: '#bfe8ff', t: 0 });
  logLine(s, att.name + ' misses ' + def.name + ' (' + fc.hit + '% shot)');
  await sleep(300);
  return false;
}

async function resolveAttack(att, def, opts = {}) {
  const fc = opts.fc || forecast(s, att, def, opts);
  const died = await resolveHit(att, def, fc, opts);
  if (!died && alive(att) && alive(def) && fc.counter && !opts.noCounter) {
    await sleep(180);
    logLine(s, def.name + ' counterattacks!');
    await resolveHit(def, att, { dmg: fc.counter.dmg, hit: fc.counter.hit }, { counter: true });
  }
  return died;
}

async function doMove(u, node) {
  u.ap--; sfx.move();
  for (const step of node.path) {
    const x0 = u.fx, y0 = u.fy, t0 = performance.now(), dur = 150 * speed();
    await new Promise((done) => {
      const tick = (now) => {
        const t = Math.min(1, (now - t0) / dur);
        u.fx = x0 + (step.x - x0) * t; u.fy = y0 + (step.y - y0) * t;
        if (t < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick);
    });
    u.x = step.x; u.y = step.y; u.fx = step.x; u.fy = step.y;
    // overwatch fire interrupts movement
    for (const w of foesOf(s, u).filter((v) => v.overwatch)) {
      if (dist(w, u) <= rangeOf(s, w)) {
        w.overwatch = false;
        toast('◎ ' + w.name + ' overwatch!');
        logLine(s, w.name + ' fires on overwatch at ' + u.name);
        await resolveAttack(w, u, { overwatch: true, dmg: Math.max(1, damageOf(s, w) - 2), noCounter: true });
        if (!alive(u)) return;
        if (checkOutcome(s)) return;
      }
    }
  }
  logLine(s, u.name + ' moves to ' + terrainName(u.x, u.y));
}
function terrainName(x, y) {
  return { '.': 'the plain', F: 'the forest (cover)', H: 'the hill (+range)', B: 'the bridge', O: 'the beacon' }[terrainAt(s, x, y)] || 'position';
}

async function doSkill(u, target) {
  u.ap--; u.skillCd = 3;
  if (u.cls === 'blade') {
    sfx.swing(); u.lunge = 0.01; await sleep(220); u.lunge = 0;
    const foes = foesOf(s, u).filter((v) => dist(u, v) === 1);
    logLine(s, u.name + ' unleashes Whirlwind!');
    for (const v of foes) await resolveHit(u, v, { dmg: 8 + s.upgrades.dmg, hit: 90 });
  } else if (u.cls === 'archer') {
    logLine(s, u.name + ' looses a Piercing Shot at ' + target.name);
    await resolveAttack(u, target, { dmg: damageOf(s, u) + 2, ignoreCover: true });
  } else if (u.cls === 'pyre') {
    sfx.fire();
    logLine(s, u.name + ' calls down Ember Nova');
    const tiles = [target, { x: target.x + 1, y: target.y }, { x: target.x - 1, y: target.y }, { x: target.x, y: target.y + 1 }, { x: target.x, y: target.y - 1 }];
    for (const t of tiles) s.floats.push({ x: t.x, y: t.y, text: '✦', color: '#ff9a4d', t: -0.2 });
    await sleep(300);
    for (const v of foesOf(s, u).filter((v) => tiles.some((t) => t.x === v.x && t.y === v.y)))
      await resolveHit(u, v, { dmg: 9 + s.upgrades.dmg, hit: 90 });
  }
}

// ---------- level flow ----------
function carryAndHeal() {
  s.carryHp = s.units.filter((u) => u.side === 'player').map((u) =>
    alive(u) ? Math.min(u.maxHp, u.hp + Math.ceil((u.maxHp - u.hp) * 0.6)) : Math.ceil(u.maxHp * 0.5));
}
function transitionIfEnded() {
  const out = checkOutcome(s);
  if (!out) return false;
  s.preview = null; s.busy = false;
  if (out === 'defeat') { s.screen = 'defeat'; sfx.lose(); return true; }
  carryAndHeal();
  if (s.levelIdx >= LEVELS.length - 1) { s.screen = 'victory'; sfx.win(); }
  else { s.screen = 'upgrade'; sfx.win(); }
  return true;
}
function applyUpgrade(id) {
  if (id === 'mend') s.carryHp = s.carryHp.map((hp, i) => Math.min(CLASSES[['blade', 'archer', 'pyre'][i]].hp, hp + 10));
  if (id === 'edge') s.upgrades.dmg += 2;
  if (id === 'boots') s.upgrades.move += 1;
  startLevel(s, s.levelIdx + 1);
  toast(levelOf(s).title);
}

// ---------- AI (enemies, and the demo autopilot for the squad) ----------
function attackScore(s2, u, v) {
  const fc = forecast(s2, u, v);
  let score = fc.dmg * fc.hit / 100;
  if (fc.dmg >= v.hp) score += 30;                    // secure the kill
  score += (1 - v.hp / v.maxHp) * 8;                   // focus the wounded
  if (v.cls === 'captain') score += 10;                // demo hunts the captain
  if (fc.counter) score -= fc.counter.dmg * 0.35;      // respect counterattacks
  return score;
}
function bestTarget(u) {
  const ts = targetsInRange(s, u);
  if (!ts.length) return null;
  return ts.sort((a, b) => attackScore(s, u, b) - attackScore(s, u, a))[0];
}
function skillOpportunity(u) {
  if (u.skillCd > 0 || u.side !== 'player') return null;
  if (u.cls === 'blade') {
    const adj = foesOf(s, u).filter((v) => dist(u, v) === 1);
    if (adj.length >= 2 || (adj.length === 1 && adj[0].hp <= 7)) return { target: null };
  }
  if (u.cls === 'archer') {
    const ts = foesOf(s, u).filter((v) => dist(u, v) <= 4 && dist(u, v) >= 2);
    const kill = ts.find((v) => damageOf(s, u) + 2 >= v.hp) || ts.find((v) => terrainAt(s, v.x, v.y) === 'F' && v.hp <= 12);
    if (kill) return { target: kill };
  }
  if (u.cls === 'pyre') {
    for (const v of foesOf(s, u)) {
      if (dist(u, v) > 3) continue;
      const hit = foesOf(s, u).filter((w) => dist(v, w) <= 1).length;
      if (hit >= 2 || v.hp <= 8) return { target: { x: v.x, y: v.y } };
    }
  }
  return null;
}
function goalFor(u) {
  const foes = foesOf(s, u);
  if (!foes.length) return { x: u.x, y: u.y };
  if (u.side === 'player' && levelOf(s).kind === 'beacon') {
    const b = beaconTile(s);
    const holder = players(s).some((p) => p.x === b.x && p.y === b.y);
    const closest = players(s).slice().sort((a, b2) => dist(a, b) - dist(b2, b))[0];
    if (!holder && closest && closest.id === u.id) return b;
    if (u.x === b.x && u.y === b.y) return b;
  }
  if (u.ai === 'guard') {
    const intruder = foes.filter((v) => dist(v, u.anchor) <= 4).sort((a, b) => a.hp - b.hp)[0];
    return intruder ? { x: intruder.x, y: intruder.y } : u.anchor;
  }
  if (u.ai === 'flanker') {
    const weak = foes.slice().sort((a, b) => a.hp - b.hp)[0];
    return { x: weak.x, y: weak.y };
  }
  if (u.side === 'player' && levelOf(s).kind === 'captain') {
    const cap = foes.find((v) => v.cls === 'captain');
    if (cap && u.cls !== 'blade') return { x: cap.x, y: cap.y };
  }
  const near = foes.slice().sort((a, b) => dist(u, a) - dist(u, b) || a.hp - b.hp)[0];
  return { x: near.x, y: near.y };
}
function bestMove(u) {
  const reach = reachable(s, u);
  const goal = goalFor(u);
  const beacon = levelOf(s).kind === 'beacon' ? beaconTile(s) : null;
  let best = null, bestScore = -Infinity;
  const consider = (tile, node) => {
    let score = -dist(tile, goal) * 3;
    const t = terrainAt(s, tile.x, tile.y);
    if (t === 'F') score += 4;
    if (t === 'H' && CLASSES[u.cls].range > 1) score += 5;
    if (beacon && tile.x === beacon.x && tile.y === beacon.y && u.side === 'player') score += 40;
    if (u.ai === 'guard' && dist(tile, u.anchor) > 2) score -= (dist(tile, u.anchor) - 2) * 6;
    // can we shoot from there next action?
    const fake = { ...u, x: tile.x, y: tile.y };
    const ts = targetsInRange(s, fake, tile);
    if (ts.length) score += 18 + Math.max(...ts.map((v) => attackScore(s, fake, v)));
    // danger: standing in many enemy ranges
    for (const v of foesOf(s, u)) if (dist(tile, v) <= rangeOf(s, v)) score -= u.side === 'player' ? (u.hp < 12 ? 8 : 3.4) : 1.6;
    if (u.cls !== 'blade' && foesOf(s, u).some((v) => dist(tile, v) === 1)) score -= 9;
    score += s.rng() * 0.6; // seeded tie-break keeps demos deterministic
    if (score > bestScore) { bestScore = score; best = node; }
  };
  consider({ x: u.x, y: u.y }, null);
  for (const node of reach.values()) consider(node, node);
  return best; // null means staying put scored best
}
async function actAI(u) {
  let attacked = false;
  while (alive(u) && u.ap > 0 && s.screen === 'battle' && !checkOutcome(s)) {
    // ranged heroes step back into cover after shooting instead of trading blows
    if (attacked && u.side === 'player' && u.cls !== 'blade' &&
        foesOf(s, u).some((v) => dist(u, v) <= rangeOf(s, v))) {
      const node = bestMove(u);
      if (node) { await doMove(u, node); continue; }
    }
    const skill = skillOpportunity(u);
    if (skill) { await doSkill(u, skill.target); continue; }
    const target = bestTarget(u);
    const onBeacon = levelOf(s).kind === 'beacon' && u.side === 'player' &&
      (() => { const b = beaconTile(s); return u.x === b.x && u.y === b.y; })();
    if (target && (u.ap === 1 || onBeacon || dist(u, goalFor(u)) <= rangeOf(s, u))) {
      u.ap--; attacked = true;
      await resolveAttack(u, target);
      continue;
    }
    if (u.ai === 'guard' && !target && foesOf(s, u).every((v) => dist(v, u.anchor) > 4)) {
      if (u.x !== u.anchor.x || u.y !== u.anchor.y) {
        const node = bestMove(u);
        if (node) { await doMove(u, node); continue; }
      }
      u.overwatch = true; u.ap = 0;
      logLine(s, u.name + ' holds position on overwatch ◎');
      break;
    }
    const node = bestMove(u);
    if (node) { await doMove(u, node); continue; }
    if (target) { u.ap--; await resolveAttack(u, target); continue; }
    // nothing useful: guard the lane
    u.overwatch = true; u.ap = 0;
    logLine(s, u.name + ' sets overwatch ◎');
    break;
  }
  u.ap = 0;
}

async function endTurn() {
  if (s.phase !== 'player' || s.busy || s.screen !== 'battle') return;
  s.preview = null; s.mode = 'idle'; s.busy = true;
  s.stats.rounds++;
  if (levelOf(s).kind === 'beacon') {
    const b = beaconTile(s);
    if (players(s).some((p) => p.x === b.x && p.y === b.y)) {
      s.beaconHold++;
      toast('Beacon held ' + s.beaconHold + ' / 2');
      logLine(s, 'The beacon burns brighter — held ' + s.beaconHold + '/2');
    } else if (s.beaconHold > 0) { s.beaconHold = 0; logLine(s, 'The beacon is abandoned — hold reset'); }
  }
  if (transitionIfEnded()) { s.busy = false; return; }
  s.phase = 'enemy';
  toast('Enemy turn');
  await sleep(650);
  for (const e of enemies(s).sort((a, b) => CLASSES[b.cls].speed - CLASSES[a.cls].speed)) {
    if (s.screen !== 'battle' || checkOutcome(s)) break;
    e.ap = 2; e.overwatch = false;
    if (e.skillCd > 0) e.skillCd--;
    await actAI(e);
    await sleep(160);
  }
  if (transitionIfEnded()) { s.busy = false; return; }
  s.round++; s.phase = 'player';
  for (const p of players(s)) { p.ap = 2; p.overwatch = false; if (p.skillCd > 0) p.skillCd--; }
  s.selectedId = players(s)[0] ? players(s)[0].id : null;
  if (selected(s)) s.cursor = { x: selected(s).x, y: selected(s).y };
  toast('Your turn — round ' + s.round);
  logLine(s, 'Round ' + s.round + ' begins');
  s.busy = false;
}

// ---------- player input ----------
async function playerAction(fn) {
  if (s.busy || s.phase !== 'player' || s.screen !== 'battle') return;
  s.busy = true;
  await fn();
  s.busy = false;
  if (!transitionIfEnded()) refreshSelection();
}
function openPreview(att, def, kind, targetTile) {
  let fc, title;
  if (kind === 'attack') { fc = forecast(s, att, def); title = att.name + ' → ' + def.name + ' (' + def.hp + ' HP)'; }
  else if (kind === 'pierce') { fc = forecast(s, att, def, { dmg: damageOf(s, att) + 2, ignoreCover: true }); title = 'Piercing Shot → ' + def.name + ' (' + def.hp + ' HP)'; }
  else if (kind === 'whirlwind') { fc = { dmg: 8 + s.upgrades.dmg, hit: 90, notes: ['every adjacent enemy'], counter: null, lethal: false }; title = att.name + ' · Whirlwind'; }
  else { fc = { dmg: 9 + s.upgrades.dmg, hit: 90, notes: ['cross around the marked tile'], counter: null, lethal: false }; title = att.name + ' · Ember Nova'; }
  s.preview = { attId: att.id, defId: def ? def.id : null, kind, targetTile, fc, title };
  sfx.select();
}
function clickTile(tile) {
  if (s.screen !== 'battle' || s.phase !== 'player' || s.busy || s.preview) return;
  s.cursor = { ...tile };
  const u = selected(s);
  const clicked = unitAt(s, tile.x, tile.y);
  if (clicked && clicked.side === 'player') {
    s.selectedId = clicked.id; s.mode = 'idle'; sfx.select();
    return;
  }
  if (!u || u.ap <= 0) return;
  if (s.mode === 'skill') {
    if (u.cls === 'archer') {
      if (clicked && clicked.side === 'enemy' && dist(u, clicked) <= 4) openPreview(u, clicked, 'pierce');
      else toast('Pick an enemy within range 4');
    } else if (u.cls === 'pyre') {
      if (dist(u, tile) <= 3 && terrainAt(s, tile.x, tile.y) !== 'R') openPreview(u, null, 'nova', tile);
      else toast('Pick a tile within range 3');
    }
    return;
  }
  if (clicked && clicked.side === 'enemy') {
    if (dist(u, clicked) <= rangeOf(s, u)) openPreview(u, clicked, 'attack');
    else toast(clicked.name + ' is out of range (' + rangeOf(s, u) + ') — move closer');
    return;
  }
  const node = reachable(s, u).get(key(tile.x, tile.y));
  if (node) playerAction(() => doMove(u, node));
  else toast('That tile is out of reach');
}
function pressButton(id) {
  unlockAudio();
  if (id === 'start') { s.carryHp = null; s.upgrades = { dmg: 0, move: 0 }; s.stats = { rounds: 0, kills: 0, fired: 0, hit: 0, taken: 0 }; startLevel(s, 0); toast(levelOf(s).title); }
  else if (id === 'help') { s.returnTo = s.screen === 'battle' ? 'battle' : 'title'; s.screen = 'help'; }
  else if (id === 'back') s.screen = s.returnTo;
  else if (id === 'restart') { s.screen = 'title'; }
  else if (id.startsWith('upgrade:')) applyUpgrade(id.slice(8));
  else if (id === 'endturn') endTurn();
  else if (id === 'cancel') { s.preview = null; s.mode = 'idle'; }
  else if (id === 'confirm' && s.preview) {
    const p = s.preview; s.preview = null; s.mode = 'idle';
    const att = byId(p.attId), def = p.defId ? byId(p.defId) : null;
    playerAction(async () => {
      att.ap--;
      if (p.kind === 'attack') await resolveAttack(att, def);
      else { att.ap++; await doSkill(att, p.kind === 'nova' ? p.targetTile : def); }
    });
  } else if (id === 'skill') {
    const u = selected(s);
    if (!u || u.ap <= 0 || u.skillCd > 0) return;
    if (u.cls === 'blade') {
      if (foesOf(s, u).some((v) => dist(u, v) === 1)) openPreview(u, null, 'whirlwind');
      else toast('Whirlwind needs an adjacent enemy');
    } else { s.mode = 'skill'; toast('Choose a target for ' + CLASSES[u.cls].skill); }
  } else if (id === 'overwatch') {
    const u = selected(s);
    if (u && u.ap > 0) { u.ap--; u.overwatch = true; logLine(s, u.name + ' sets overwatch ◎'); sfx.select(); refreshSelection(); }
  } else if (id === 'wait') {
    const u = selected(s);
    if (u) { u.ap = 0; logLine(s, u.name + ' waits'); refreshSelection(); }
  }
}
function canvasPos(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * 1280 / r.width, y: (ev.clientY - r.top) * 720 / r.height };
}
canvas.addEventListener('pointerdown', (ev) => {
  unlockAudio();
  const p = canvasPos(ev);
  const b = buttons(s).find((bb) => p.x >= bb.x && p.x <= bb.x + bb.w && p.y >= bb.y && p.y <= bb.y + bb.h);
  if (b) { if (b.enabled !== false) pressButton(b.id); return; }
  const tile = pixelToTile(p.x, p.y);
  if (tile) clickTile(tile);
});
canvas.addEventListener('pointermove', (ev) => {
  const p = canvasPos(ev);
  s.hover = pixelToTile(p.x, p.y);
  const b = buttons(s).find((bb) => p.x >= bb.x && p.x <= bb.x + bb.w && p.y >= bb.y && p.y <= bb.y + bb.h);
  s.hoverBtn = b ? b.id : null;
  canvas.style.cursor = b || s.hover ? 'pointer' : 'default';
});
window.addEventListener('keydown', (ev) => {
  unlockAudio();
  const k = ev.key.toLowerCase();
  if (['tab', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) ev.preventDefault();
  if (s.screen === 'title' && (k === 'enter' || k === ' ')) return pressButton('start');
  if (s.screen === 'help' && (k === 'escape' || k === 'enter')) return pressButton('back');
  if (s.screen === 'upgrade' && ['1', '2', '3'].includes(k)) return pressButton('upgrade:' + ['mend', 'edge', 'boots'][+k - 1]);
  if ((s.screen === 'victory' || s.screen === 'defeat') && k === 'enter') return pressButton('restart');
  if (s.screen !== 'battle') return;
  if (k === 'h') return pressButton('help');
  if (k === 'escape') { if (s.preview) pressButton('cancel'); else s.mode = 'idle'; return; }
  if (s.preview && k === 'enter') return pressButton('confirm');
  if (k === ' ') return pressButton('endturn');
  if (k === 'o') return pressButton('overwatch');
  if (k === 'tab' || ['1', '2', '3'].includes(k)) {
    const ps = players(s);
    const idx = k === 'tab' ? (ps.findIndex((p) => p.id === s.selectedId) + 1) % ps.length : +k - 1;
    if (ps[idx]) { s.selectedId = ps[idx].id; s.cursor = { x: ps[idx].x, y: ps[idx].y }; s.mode = 'idle'; sfx.select(); }
    return;
  }
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) {
    s.cursor = { x: Math.max(0, Math.min(COLS - 1, s.cursor.x + moves[k][0])), y: Math.max(0, Math.min(ROWS - 1, s.cursor.y + moves[k][1])) };
    s.hover = { ...s.cursor };
    return;
  }
  if (k === 'enter') clickTile({ ...s.cursor });
});

// ---------- demo autopilot + screenshot staging ----------
async function runDemo() {
  s.demo = true;
  startLevel(s, 0);
  let guard = 0;
  while (guard++ < 400) {
    await sleep(120);
    if (s.screen === 'upgrade') {
      const hurt = s.carryHp.some((hp, i) => hp < CLASSES[['blade', 'archer', 'pyre'][i]].hp * 0.55);
      applyUpgrade(hurt ? 'mend' : 'edge');
      continue;
    }
    if (s.screen === 'victory' || s.screen === 'defeat') break;
    if (s.screen !== 'battle' || s.busy || s.phase !== 'player') continue;
    s.busy = true;
    for (const p of players(s)) {
      if (s.screen !== 'battle' || checkOutcome(s)) break;
      s.selectedId = p.id; s.cursor = { x: p.x, y: p.y };
      await actAI(p);
      await sleep(80);
    }
    s.busy = false;
    if (transitionIfEnded()) continue;
    await endTurn();
  }
}
function place(u, x, y, hp) { u.x = x; u.y = y; u.fx = x; u.fy = y; if (hp != null) u.hp = hp; }
function stageShot(name) {
  if (name === 'cover' || name === 'preview') {
    startLevel(s, 0); s.round = 3;
    const [mara, juno, sef, r1, sl, br, r2] = s.units;
    place(mara, 3, 3, 24); place(juno, 3, 2, 20); place(sef, 1, 4, 15);
    place(r1, 6, 1, 12); place(sl, 7, 3, 13); place(br, 6, 2, 22); place(r2, 6, 5, 16);
    mara.ap = 1; juno.ap = 2; sef.ap = 2;
    s.selectedId = juno.id; s.cursor = { x: 4, y: 3 }; s.hover = { x: 2, y: 1 };
    s.log = ['Juno lines up a shot across the ford', 'Mara holds the bridge approach', 'Round 3 begins'];
    if (name === 'preview') openPreview(juno, br, 'attack');
  } else if (name === 'beacon') {
    startLevel(s, 1); s.round = 4; s.beaconHold = 1;
    const [mara, juno, sef] = s.units;
    place(mara, 4, 3, 21); mara.overwatch = true; mara.ap = 1;
    place(juno, 2, 3, 17); juno.overwatch = true; juno.ap = 1;
    place(sef, 3, 4, 18); sef.ap = 2;
    const foes = enemies(s);
    place(foes[0], 6, 2, 13); place(foes[1], 7, 3, 13); place(foes[2], 5, 4, 16);
    place(foes[3], 7, 1, 16); place(foes[4], 7, 5, 9);
    s.selectedId = sef.id; s.cursor = { x: 5, y: 4 }; s.hover = { x: 4, y: 4 };
    s.log = ['Beacon held 1/2 — one more round!', 'Mara and Juno guard on overwatch ◎', 'Round 4 begins'];
  } else if (name === 'victory') {
    startLevel(s, 2);
    const [mara, juno, sef] = s.units;
    place(mara, 7, 3, 19); place(juno, 6, 2, 14); place(sef, 6, 4, 11);
    for (const e of enemies(s)) { e.hp = 0; e.dead = true; }
    s.stats = { rounds: 14, kills: 13, fired: 31, hit: 26, taken: 34 };
    s.screen = 'victory';
  }
}

// ---------- main loop + test hook ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  s.time += dt;
  for (const u of s.units) { if (u.flash > 0) u.flash -= dt * 2.4; if (u.lunge > 0) u.lunge = Math.min(1, u.lunge + dt * 3.2); }
  s.floats = s.floats.filter((f) => (f.t += dt) < 1.3);
  draw(ctx, s);
  window.__EMBER__ = {
    screen: s.screen, level: s.levelIdx + 1, round: s.round, phase: s.phase,
    outcome: checkOutcome(s), beaconHold: s.beaconHold, stats: { ...s.stats },
    squad: players(s).map((p) => p.name + ':' + p.hp), foes: enemies(s).length,
  };
  requestAnimationFrame(frame);
}
if (shot) stageShot(shot);
else if (demoSeed != null) runDemo();
requestAnimationFrame(frame);
