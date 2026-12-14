// Emberline Tactics — all canvas drawing: board, units, panels, screens.
import { BOARD, CLASSES, COLS, H, LEVELS, PANEL, ROWS, TERRAIN, UPGRADES, W } from './data.js';
import { alive, beaconTile, damageOf, enemies, forecast, levelOf, movePoints, players, rangeOf, reachable, selected, targetsInRange, terrainAt, turnOrder, unitAt } from './engine.js';
import { clamp, key } from './rng.js';

export const tileCenter = (x, y) => ({ x: BOARD.x + x * BOARD.tw + BOARD.tw / 2, y: BOARD.y + y * BOARD.th + BOARD.th / 2 });
export function pixelToTile(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tw), y = Math.floor((py - BOARD.y) / BOARD.th);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

const INK = '#f7ead9', DIM = '#c9a98c', TEAL = '#39d6c0', EMBER = '#ff7a2f', RED = '#ff5a4d';

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function text(c, str, x, y, size, color, align = 'left', weight = 600) {
  c.fillStyle = color; c.font = weight + ' ' + size + 'px system-ui, sans-serif';
  c.textAlign = align; c.textBaseline = 'middle'; c.fillText(str, x, y);
}
function wrap(c, str, x, y, maxW, size, color, lh = 19) {
  c.font = '500 ' + size + 'px system-ui, sans-serif';
  const words = str.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (c.measureText(line + ' ' + w).width > maxW && line) { text(c, line, x, yy, size, color, 'left', 500); line = w; yy += lh; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) text(c, line, x, yy, size, color, 'left', 500);
  return yy;
}
const hash = (x, y, n) => { const v = Math.sin(x * 127.1 + y * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); };

// Clickable regions, shared by drawing and input.
export function buttons(s) {
  const list = [];
  if (s.screen === 'title') {
    list.push({ id: 'start', x: 490, y: 470, w: 300, h: 58, label: '▶  Begin the campaign' });
    list.push({ id: 'help', x: 490, y: 542, w: 300, h: 46, label: 'How to play' });
  } else if (s.screen === 'help') {
    list.push({ id: 'back', x: 490, y: 612, w: 300, h: 50, label: 'Back' });
  } else if (s.screen === 'upgrade') {
    UPGRADES.forEach((u, i) => list.push({ id: 'upgrade:' + u.id, x: 190 + i * 310, y: 330, w: 280, h: 150, label: u.label, desc: u.desc }));
  } else if (s.screen === 'victory' || s.screen === 'defeat') {
    list.push({ id: 'restart', x: 490, y: 540, w: 300, h: 56, label: s.screen === 'victory' ? 'Play again' : 'Retry the campaign' });
  } else if (s.screen === 'battle') {
    const u = selected(s), px = PANEL.x + 16, bw = (PANEL.w - 44) / 2;
    const canAct = s.phase === 'player' && !s.busy && u && u.ap > 0 && !s.preview;
    list.push({ id: 'skill', x: px, y: 308, w: bw, h: 46, label: u ? '✦ ' + CLASSES[u.cls].skill : '✦ Skill', enabled: !!(canAct && u.skillCd === 0) });
    list.push({ id: 'overwatch', x: px + bw + 12, y: 308, w: bw, h: 46, label: '◎ Overwatch', enabled: !!canAct });
    list.push({ id: 'wait', x: px, y: 362, w: bw, h: 42, label: 'Wait', enabled: !!canAct });
    list.push({ id: 'help', x: px + bw + 12, y: 362, w: bw, h: 42, label: 'How to play', enabled: true });
    if (s.preview) {
      list.push({ id: 'confirm', x: px, y: 556, w: bw, h: 54, label: '✓ Confirm', enabled: true, hot: true });
      list.push({ id: 'cancel', x: px + bw + 12, y: 556, w: bw, h: 54, label: '✕ Cancel', enabled: true });
    } else {
      list.push({ id: 'endturn', x: px, y: 556, w: PANEL.w - 32, h: 54, label: s.phase === 'player' ? 'End turn  (Space)' : 'Enemy turn…', enabled: s.phase === 'player' && !s.busy, hot: true });
    }
  }
  return list;
}

function drawButton(c, b, s) {
  const hover = s.hoverBtn === b.id;
  const grad = c.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  if (b.enabled === false) { grad.addColorStop(0, '#3a2a30'); grad.addColorStop(1, '#2c2026'); }
  else if (b.hot) { grad.addColorStop(0, hover ? '#ffa04d' : '#ff7a2f'); grad.addColorStop(1, '#d94f16'); }
  else { grad.addColorStop(0, hover ? '#5a3d46' : '#4a3038'); grad.addColorStop(1, '#38242c'); }
  rr(c, b.x, b.y, b.w, b.h, 12); c.fillStyle = grad; c.fill();
  c.strokeStyle = b.enabled === false ? '#55404a' : 'rgba(255,200,150,.55)'; c.lineWidth = 1.5; c.stroke();
  const col = b.enabled === false ? '#8d7468' : '#fff4e6';
  if (b.desc) {
    text(c, b.label, b.x + b.w / 2, b.y + 42, 21, col, 'center', 800);
    wrap(c, b.desc, b.x + 24, b.y + 82, b.w - 48, 15, DIM, 20);
  } else text(c, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.h > 52 ? 19 : 16, col, 'center', 750);
}

function backdrop(c, s) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2b1420'); g.addColorStop(0.55, '#1d0f18'); g.addColorStop(1, '#140a10');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // drifting embers
  for (let i = 0; i < 46; i++) {
    const ex = hash(i, 3, 1) * W, ey = (hash(i, 7, 2) * H + s.time * (6 + hash(i, 1, 3) * 14)) % H;
    c.fillStyle = 'rgba(255,' + (120 + Math.floor(hash(i, 5, 4) * 90)) + ',50,' + (0.12 + hash(i, 9, 5) * 0.3) + ')';
    c.beginPath(); c.arc(ex, H - ey, 1 + hash(i, 2, 6) * 2.2, 0, 7); c.fill();
  }
  const glow = c.createRadialGradient(430, 660, 40, 430, 660, 620);
  glow.addColorStop(0, 'rgba(255,110,40,.20)'); glow.addColorStop(1, 'rgba(255,110,40,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, H);
}

const TILE_COLORS = {
  '.': ['#4d3428', '#3d281e'], F: ['#2e4630', '#223826'], H: ['#6b4a2e', '#553a24'],
  R: ['#1d4e63', '#153a4d'], B: ['#7a5c3e', '#63492f'], O: ['#5c3a26', '#47301f'],
};
function drawTile(c, s, x, y) {
  const t = terrainAt(s, x, y), px = BOARD.x + x * BOARD.tw, py = BOARD.y + y * BOARD.th;
  const [a, b] = TILE_COLORS[t];
  const g = c.createLinearGradient(px, py, px, py + BOARD.th);
  g.addColorStop(0, a); g.addColorStop(1, b);
  rr(c, px + 2, py + 2, BOARD.tw - 4, BOARD.th - 4, 10); c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(255,215,170,.14)'; c.lineWidth = 1; c.stroke();
  const cx = px + BOARD.tw / 2, cy = py + BOARD.th / 2;
  if (t === '.') {
    c.fillStyle = 'rgba(255,180,110,.16)';
    for (let i = 0; i < 4; i++) c.fillRect(px + 10 + hash(x, y, i) * 70, py + 8 + hash(y, x, i + 9) * 56, 3, 3);
  } else if (t === 'F') {
    for (const [ox, oy, sc] of [[-26, 8, 1], [0, -6, 1.25], [27, 10, 0.9]]) {
      c.fillStyle = '#17301e';
      c.beginPath(); c.moveTo(cx + ox, cy + oy - 26 * sc); c.lineTo(cx + ox - 15 * sc, cy + oy + 14 * sc); c.lineTo(cx + ox + 15 * sc, cy + oy + 14 * sc); c.closePath(); c.fill();
      c.fillStyle = '#2f6b3e';
      c.beginPath(); c.moveTo(cx + ox, cy + oy - 26 * sc); c.lineTo(cx + ox - 9 * sc, cy + oy + 2 * sc); c.lineTo(cx + ox + 9 * sc, cy + oy + 2 * sc); c.closePath(); c.fill();
    }
    text(c, 'COVER', px + BOARD.tw - 6, py + 12, 10, 'rgba(160,255,190,.75)', 'right', 800);
  } else if (t === 'H') {
    c.strokeStyle = 'rgba(255,205,140,.5)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx - 30, cy + 16); c.lineTo(cx, cy - 20); c.lineTo(cx + 30, cy + 16); c.stroke();
    c.beginPath(); c.moveTo(cx - 17, cy + 16); c.lineTo(cx, cy - 4); c.lineTo(cx + 17, cy + 16); c.stroke();
    text(c, '+RANGE', px + BOARD.tw - 6, py + 12, 10, 'rgba(255,215,150,.85)', 'right', 800);
  } else if (t === 'R') {
    c.strokeStyle = 'rgba(140,220,255,.55)'; c.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      for (let k = 0; k <= 4; k++) {
        const wx = px + 10 + k * 18, wy = py + 18 + i * 20 + Math.sin(k * 1.6 + i) * 3;
        k === 0 ? c.moveTo(wx, wy) : c.lineTo(wx, wy);
      }
      c.stroke();
    }
  } else if (t === 'B') {
    c.fillStyle = 'rgba(60,38,20,.55)';
    for (let i = 0; i < 4; i++) c.fillRect(px + 8, py + 10 + i * 16, BOARD.tw - 16, 4);
    c.strokeStyle = 'rgba(255,220,170,.6)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(px + 6, py + 8); c.lineTo(px + 6, py + BOARD.th - 8); c.moveTo(px + BOARD.tw - 6, py + 8); c.lineTo(px + BOARD.tw - 6, py + BOARD.th - 8); c.stroke();
  } else if (t === 'O') {
    const pulse = 1 + Math.sin(s.time * 3) * 0.08;
    c.strokeStyle = EMBER; c.lineWidth = 3.5;
    c.beginPath(); c.ellipse(cx, cy + 8, 30 * pulse, 15 * pulse, 0, 0, 7); c.stroke();
    c.strokeStyle = 'rgba(255,200,120,.7)'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(cx, cy + 8, 19 * pulse, 9 * pulse, 0, 0, 7); c.stroke();
    // beacon flame
    const fg = c.createRadialGradient(cx, cy - 12, 2, cx, cy - 12, 26);
    fg.addColorStop(0, 'rgba(255,230,160,.95)'); fg.addColorStop(0.5, 'rgba(255,140,50,.75)'); fg.addColorStop(1, 'rgba(255,90,30,0)');
    c.fillStyle = fg; c.beginPath(); c.ellipse(cx, cy - 12, 13, 22 + Math.sin(s.time * 6) * 3, 0, 0, 7); c.fill();
    text(c, 'BEACON', cx, py + 12, 11, '#ffd9a0', 'center', 800);
  }
}

function drawUnit(c, s, u) {
  const ctr = tileCenter(u.fx, u.fy);
  const cx = ctr.x, base = ctr.y + 22;
  const cls = CLASSES[u.cls];
  const big = u.cls === 'brute' || u.cls === 'captain' ? 1.18 : 1;
  c.save();
  if (u.dead) c.globalAlpha = 0.28;
  // team ring + shadow
  c.fillStyle = 'rgba(0,0,0,.4)';
  c.beginPath(); c.ellipse(cx, base + 4, 24 * big, 8, 0, 0, 7); c.fill();
  c.strokeStyle = u.side === 'player' ? TEAL : RED; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, base + 4, 25 * big, 9, 0, 0, 7); c.stroke();
  const bob = alive(u) ? Math.sin(s.time * 2.4 + u.id * 1.7) * 1.6 : 0;
  const lungeX = u.lunge ? Math.sin(u.lunge * Math.PI) * 10 * (u.side === 'player' ? 1 : -1) : 0;
  c.translate(cx + lungeX, base + bob);
  c.scale(big, big);
  // cloak / body
  const body = c.createLinearGradient(0, -44, 0, 2);
  body.addColorStop(0, cls.color); body.addColorStop(1, '#241419');
  c.fillStyle = u.flash > 0.4 ? '#ffffff' : body;
  c.beginPath();
  c.moveTo(-15, 2); c.quadraticCurveTo(-17, -26, -8, -38); c.lineTo(8, -38);
  c.quadraticCurveTo(17, -26, 15, 2); c.quadraticCurveTo(0, 7, -15, 2); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1.5; c.stroke();
  // belt + chest emblem
  c.fillStyle = 'rgba(20,10,12,.65)'; c.fillRect(-11, -16, 22, 5);
  c.fillStyle = '#ffe2b0'; c.beginPath(); c.arc(0, -26, 4, 0, 7); c.fill();
  // head + hood/helm
  c.fillStyle = '#f0c39a'; c.beginPath(); c.arc(0, -45, 9, 0, 7); c.fill();
  c.fillStyle = cls.color;
  c.beginPath(); c.arc(0, -47, 10.5, Math.PI * 0.95, Math.PI * 2.05); c.lineTo(10.5, -42); c.lineTo(-10.5, -42); c.closePath(); c.fill();
  c.fillStyle = '#2a1a20';
  c.beginPath(); c.arc(-3.4, -45, 1.4, 0, 7); c.arc(3.4, -45, 1.4, 0, 7); c.fill();
  // class weapon / silhouette
  c.lineCap = 'round';
  if (u.cls === 'blade' || u.cls === 'captain') {
    c.strokeStyle = '#e8f2ff'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(13, -24); c.lineTo(28, -46); c.stroke();
    c.strokeStyle = '#8a5a2e'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(10, -20); c.lineTo(16, -28); c.stroke();
    c.fillStyle = u.side === 'player' ? '#2a7f76' : '#7c2d3a';
    c.beginPath(); c.moveTo(-22, -34); c.lineTo(-11, -34); c.lineTo(-12, -12); c.lineTo(-17, -6); c.lineTo(-22, -12); c.closePath(); c.fill();
    c.strokeStyle = '#ffd9a0'; c.lineWidth = 1.5; c.stroke();
  } else if (u.cls === 'archer') {
    c.strokeStyle = '#a9743c'; c.lineWidth = 3.5;
    c.beginPath(); c.arc(17, -28, 17, -1.25, 1.25); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(17 + Math.cos(-1.25) * 17, -28 + Math.sin(-1.25) * 17);
    c.lineTo(17 + Math.cos(1.25) * 17, -28 + Math.sin(1.25) * 17); c.stroke();
    c.strokeStyle = '#e8f2ff'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(4, -28); c.lineTo(30, -28); c.stroke();
  } else if (u.cls === 'pyre') {
    c.strokeStyle = '#6b4226'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(15, 0); c.lineTo(19, -52); c.stroke();
    const fg = c.createRadialGradient(19, -58, 1, 19, -58, 13);
    fg.addColorStop(0, '#fff3c4'); fg.addColorStop(0.55, '#ff8a3d'); fg.addColorStop(1, 'rgba(255,80,30,0)');
    c.fillStyle = fg; c.beginPath(); c.ellipse(19, -58, 8, 13 + Math.sin(s.time * 7 + u.id) * 2, 0, 0, 7); c.fill();
  } else if (u.cls === 'raider') {
    c.strokeStyle = '#6b4226'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(12, -14); c.lineTo(24, -40); c.stroke();
    c.fillStyle = '#cfd8e6';
    c.beginPath(); c.moveTo(24, -46); c.quadraticCurveTo(38, -40, 34, -26); c.quadraticCurveTo(27, -32, 22, -32); c.closePath(); c.fill();
  } else if (u.cls === 'slinger') {
    c.strokeStyle = '#d8c8ff'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(12, -30); c.quadraticCurveTo(30, -52, 34, -34); c.stroke();
    c.fillStyle = '#e8e2ff'; c.beginPath(); c.arc(31, -44, 4.5, 0, 7); c.fill();
  } else if (u.cls === 'brute') {
    c.fillStyle = '#5c3626';
    c.beginPath(); c.arc(-17, -36, 9, 0, 7); c.arc(17, -36, 9, 0, 7); c.fill();
    c.strokeStyle = '#8a5a2e'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(16, -20); c.lineTo(30, -38); c.stroke();
    c.fillStyle = '#9aa4b5'; c.beginPath(); c.arc(32, -41, 7, 0, 7); c.fill();
  }
  if (u.cls === 'captain') {
    c.fillStyle = '#ffd24d';
    c.beginPath();
    c.moveTo(-9, -54); c.lineTo(-9, -64); c.lineTo(-4, -57); c.lineTo(0, -67); c.lineTo(4, -57); c.lineTo(9, -64); c.lineTo(9, -54);
    c.closePath(); c.fill();
  }
  c.restore();
  if (!alive(u)) return;
  // HP bar + name + AP pips
  const bw = 52, bx = cx - bw / 2, by = ctr.y - 40;
  c.fillStyle = 'rgba(10,6,8,.72)'; rr(c, bx - 2, by - 2, bw + 4, 10, 4); c.fill();
  c.fillStyle = u.side === 'player' ? TEAL : RED;
  rr(c, bx, by, bw * clamp(u.hp / u.maxHp, 0, 1), 6, 3); c.fill();
  text(c, u.name + ' ' + u.hp, cx, by - 11, 11.5, INK, 'center', 800);
  for (let i = 0; i < 2; i++) {
    c.fillStyle = i < u.ap ? '#ffd24d' : 'rgba(255,255,255,.22)';
    c.beginPath(); c.arc(cx - 8 + i * 16, base + 16, 4, 0, 7); c.fill();
  }
  if (u.overwatch) {
    c.fillStyle = '#ffd24d'; c.beginPath(); c.arc(cx + 27, ctr.y - 34, 10, 0, 7); c.fill();
    text(c, '◎', cx + 27, ctr.y - 33, 14, '#3a2200', 'center', 900);
  }
}

function drawBoard(c, s) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(c, s, x, y);
  const u = selected(s);
  const showMoves = s.phase === 'player' && u && u.ap > 0 && !s.busy && !s.preview;
  if (showMoves && s.mode === 'idle') {
    const reach = reachable(s, u);
    for (const t of reach.values()) {
      const px = BOARD.x + t.x * BOARD.tw, py = BOARD.y + t.y * BOARD.th;
      c.fillStyle = 'rgba(57,214,192,.34)'; rr(c, px + 4, py + 4, BOARD.tw - 8, BOARD.th - 8, 9); c.fill();
      c.strokeStyle = 'rgba(120,255,230,.55)'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = 'rgba(140,255,235,.85)';
      c.beginPath(); c.arc(px + BOARD.tw / 2, py + BOARD.th / 2 + 24, 4, 0, 7); c.fill();
    }
    // path preview to hovered / cursor tile
    const goal = s.hover && reach.get(key(s.hover.x, s.hover.y)) ? s.hover : s.cursor;
    const node = reach.get(key(goal.x, goal.y));
    if (node) {
      c.strokeStyle = 'rgba(180,255,240,.95)'; c.lineWidth = 4; c.setLineDash([2, 7]); c.lineCap = 'round';
      c.beginPath();
      let p = tileCenter(u.x, u.y); c.moveTo(p.x, p.y + 18);
      for (const step of node.path) { p = tileCenter(step.x, step.y); c.lineTo(p.x, p.y + 18); }
      c.stroke(); c.setLineDash([]);
    }
    // enemies in attack range: red brackets
    for (const v of targetsInRange(s, u)) {
      const px = BOARD.x + v.x * BOARD.tw, py = BOARD.y + v.y * BOARD.th;
      c.strokeStyle = RED; c.lineWidth = 3.5;
      for (const [ox, oy, sx, sy] of [[6, 6, 1, 1], [BOARD.tw - 6, 6, -1, 1], [6, BOARD.th - 6, 1, -1], [BOARD.tw - 6, BOARD.th - 6, -1, -1]]) {
        c.beginPath(); c.moveTo(px + ox + 14 * sx, py + oy); c.lineTo(px + ox, py + oy); c.lineTo(px + ox, py + oy + 14 * sy); c.stroke();
      }
    }
  }
  if (showMoves && s.mode === 'skill') {
    c.fillStyle = 'rgba(190,120,255,.22)';
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (Math.abs(x - u.x) + Math.abs(y - u.y) <= 4 && !(x === u.x && y === u.y)) {
        rr(c, BOARD.x + x * BOARD.tw + 4, BOARD.y + y * BOARD.th + 4, BOARD.tw - 8, BOARD.th - 8, 9); c.fill();
      }
    }
  }
  if (u && alive(u)) {
    const ctr = tileCenter(u.x, u.y);
    c.strokeStyle = '#ffd24d'; c.lineWidth = 3; c.setLineDash([8, 6]); c.lineDashOffset = -s.time * 22;
    rr(c, BOARD.x + u.x * BOARD.tw + 3, BOARD.y + u.y * BOARD.th + 3, BOARD.tw - 6, BOARD.th - 6, 10); c.stroke();
    c.setLineDash([]);
    text(c, '▼', ctr.x, BOARD.y + u.y * BOARD.th + 2, 15, '#ffd24d', 'center', 900);
  }
  if (s.cursor && s.phase === 'player') {
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2;
    rr(c, BOARD.x + s.cursor.x * BOARD.tw + 7, BOARD.y + s.cursor.y * BOARD.th + 7, BOARD.tw - 14, BOARD.th - 14, 8); c.stroke();
  }
  // sorted by row so lower units overlap upper ones naturally
  for (const un of s.units.slice().sort((a, b) => a.fy - b.fy)) drawUnit(c, s, un);
  // projectiles
  for (const sh of s.shots) {
    const a = tileCenter(sh.x0, sh.y0), b = tileCenter(sh.x1, sh.y1);
    const t = clamp(sh.t, 0, 1);
    const px = a.x + (b.x - a.x) * t, py = a.y - 30 + (b.y - 30 - (a.y - 30)) * t - Math.sin(t * Math.PI) * 42;
    c.strokeStyle = sh.color; c.lineWidth = 3.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(px - (b.x - a.x) * 0.05, py + 6); c.lineTo(px, py); c.stroke();
    c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(px, py, 4, 0, 7); c.fill();
  }
  // floating combat text
  for (const f of s.floats) {
    const ctr = tileCenter(f.x, f.y);
    c.globalAlpha = clamp(1.25 - f.t, 0, 1);
    text(c, f.text, ctr.x, ctr.y - 58 - f.t * 34, f.text === 'DOWN' ? 20 : 19, f.color, 'center', 900);
    c.globalAlpha = 1;
  }
}

function drawPanel(c, s) {
  rr(c, PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16);
  const g = c.createLinearGradient(PANEL.x, PANEL.y, PANEL.x, PANEL.y + PANEL.h);
  g.addColorStop(0, 'rgba(58,34,40,.94)'); g.addColorStop(1, 'rgba(34,20,28,.94)');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(255,190,130,.35)'; c.lineWidth = 1.5; c.stroke();
  const px = PANEL.x + 16;
  text(c, 'TURN ORDER', px, PANEL.y + 20, 13, DIM, 'left', 800);
  text(c, 'by speed', PANEL.x + PANEL.w - 16, PANEL.y + 20, 12, DIM, 'right', 500);
  const order = turnOrder(s);
  order.forEach((u, i) => {
    const cx = px + i * 41, cy = PANEL.y + 52;
    const active = (s.phase === 'player') === (u.side === 'player');
    c.fillStyle = active ? (u.side === 'player' ? 'rgba(57,214,192,.28)' : 'rgba(255,90,77,.28)') : 'rgba(255,255,255,.06)';
    rr(c, cx, cy - 17, 37, 34, 9); c.fill();
    c.strokeStyle = u.id === s.selectedId ? '#ffd24d' : 'rgba(255,255,255,.18)';
    c.lineWidth = u.id === s.selectedId ? 2.5 : 1; c.stroke();
    text(c, u.name.slice(0, 2).toUpperCase(), cx + 18.5, cy - 5, 13, u.side === 'player' ? TEAL : '#ff9a8a', 'center', 900);
    text(c, String(u.hp), cx + 18.5, cy + 9, 11, INK, 'center', 700);
  });
  const u = selected(s);
  // selected unit card
  rr(c, px, PANEL.y + 84, PANEL.w - 32, 104, 12);
  c.fillStyle = 'rgba(0,0,0,.28)'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.12)'; c.stroke();
  if (u) {
    const cls = CLASSES[u.cls];
    c.fillStyle = cls.color; c.beginPath(); c.arc(px + 30, PANEL.y + 118, 19, 0, 7); c.fill();
    text(c, cls.label[0], px + 30, PANEL.y + 119, 20, '#241419', 'center', 900);
    text(c, u.name + ' · ' + cls.label, px + 58, PANEL.y + 106, 19, INK, 'left', 800);
    text(c, 'HP ' + u.hp + '/' + u.maxHp + '   AP ' + u.ap + '/2' + (u.overwatch ? '   ◎ overwatch' : ''), px + 58, PANEL.y + 130, 14.5, DIM);
    text(c, 'Move ' + movePoints(s, u) + ' · Range ' + rangeOf(s, u) + ' · Dmg ' + damageOf(s, u) + ' · Hit ' + cls.hit + '%', px + 16, PANEL.y + 156, 14.5, INK);
    text(c, '✦ ' + cls.skill + (u.skillCd ? ' (ready in ' + u.skillCd + ')' : '') + ' — ' + cls.skillDesc, px + 16, PANEL.y + 176, 12.5, '#d9b8ff');
  }
  text(c, s.mode === 'skill' ? 'Choose a skill target (Esc to cancel)' : 'Teal tile = move · bracketed enemy = attack',
    px, PANEL.y + 208, 13.5, s.mode === 'skill' ? '#d9b8ff' : DIM);
  for (const b of buttons(s)) if (!['endturn', 'confirm', 'cancel'].includes(b.id)) drawButton(c, b, s);
  // preview card or battle log
  const ly = PANEL.y + 330;
  if (s.preview) {
    const p = s.preview;
    rr(c, px, ly, PANEL.w - 32, 124, 12);
    c.fillStyle = 'rgba(90,30,20,.55)'; c.fill();
    c.strokeStyle = EMBER; c.lineWidth = 2; c.stroke();
    text(c, '⚔ ATTACK PREVIEW', px + 14, ly + 18, 14, '#ffb03a', 'left', 900);
    text(c, p.title, px + 14, ly + 42, 17.5, INK, 'left', 800);
    text(c, 'Damage ' + p.fc.dmg + '    Hit chance ' + p.fc.hit + '%', px + 14, ly + 68, 16, INK);
    text(c, p.fc.notes.length ? p.fc.notes.join(' · ') : 'no terrain modifier', px + 14, ly + 90, 13.5, DIM);
    if (p.fc.lethal) text(c, '☠ Finishing blow — no counterattack.', px + 14, ly + 110, 13.5, '#8dffb0');
    else if (p.fc.counter) text(c, '⚠ Counterattack if it survives: ' + p.fc.counter.dmg + ' dmg at ' + p.fc.counter.hit + '%', px + 14, ly + 110, 13.5, '#ffb0a0');
    else text(c, 'No counterattack from this range.', px + 14, ly + 110, 13.5, '#8dffb0');
  } else {
    text(c, 'BATTLE LOG', px, ly + 6, 13, DIM, 'left', 800);
    s.log.slice(0, 4).forEach((line, i) => {
      wrap(c, '· ' + line, px, ly + 30 + i * 25, PANEL.w - 36, 13.5, i === 0 ? INK : DIM, 17);
    });
  }
  for (const b of buttons(s)) if (['endturn', 'confirm', 'cancel'].includes(b.id)) drawButton(c, b, s);
}

function drawBattle(c, s) {
  const lv = levelOf(s);
  text(c, 'EMBERLINE TACTICS', 34, 30, 25, '#ffb03a', 'left', 900);
  text(c, lv.title, 34, 60, 16.5, INK, 'left', 700);
  wrap(c, 'Objective: ' + lv.objective + (lv.kind === 'beacon' ? '  Held: ' + s.beaconHold + '/2' : ''), 330, 30, 520, 15, DIM, 19);
  // phase banner
  const mine = s.phase === 'player';
  rr(c, 884, 16, 362, 58, 14);
  c.fillStyle = mine ? 'rgba(23,90,80,.9)' : 'rgba(110,32,32,.9)'; c.fill();
  c.strokeStyle = mine ? TEAL : RED; c.lineWidth = 2; c.stroke();
  text(c, mine ? '◆ YOUR TURN' : '◆ ENEMY TURN', 1065, 36, 21, '#ffffff', 'center', 900);
  text(c, 'Round ' + s.round + ' · Enemies left ' + enemies(s).length + ' · Squad ' + players(s).length + '/3', 1065, 60, 13.5, 'rgba(255,255,255,.85)', 'center');
  drawBoard(c, s);
  drawPanel(c, s);
  // legend strip under the board
  const ly = 648;
  rr(c, 34, ly, 828, 56, 12); c.fillStyle = 'rgba(40,24,30,.88)'; c.fill();
  c.strokeStyle = 'rgba(255,190,130,.25)'; c.stroke();
  const items = [
    ['#2e4630', 'Forest = cover −20%', 52], ['#6b4a2e', 'Hill = +range, +10% hit', 248],
    ['#1d4e63', 'River blocks · bridge crosses', 470], ['#ff7a2f', '◎ = overwatch', 724],
  ];
  items.forEach(([col, label, x]) => {
    c.fillStyle = col; rr(c, x, ly + 12, 20, 20, 5); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.3)'; c.stroke();
    text(c, label, x + 27, ly + 22, 12.5, INK);
  });
  text(c, 'Tab / 1–3 select unit · Arrows/WASD cursor · Enter confirm · Esc cancel · O overwatch · Space end turn', 448, ly + 44, 12.5, DIM, 'center');
  if (s.message) {
    rr(c, 264, 330, 400, 64, 14); c.fillStyle = 'rgba(20,10,14,.88)'; c.fill();
    c.strokeStyle = EMBER; c.lineWidth = 2; c.stroke();
    text(c, s.message, 464, 362, 23, INK, 'center', 850);
  }
  if (s.demo) {
    rr(c, 34, 648 - 0, 0, 0, 0);
    rr(c, 1130, 680, 116, 28, 8); c.fillStyle = 'rgba(0,0,0,.55)'; c.fill();
    text(c, '● DEMO ' + s.seed, 1188, 694, 13, '#ffd24d', 'center', 800);
  }
}

function drawTitle(c, s) {
  // ember skyline of tactics tiles
  for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
    const x = 140 + i * 112, y = 560 + j * 44 - (i % 2) * 10;
    c.fillStyle = 'rgba(' + (70 + j * 16) + ',38,34,.55)';
    rr(c, x, y, 100, 36, 8); c.fill();
    c.strokeStyle = 'rgba(255,150,80,.25)'; c.stroke();
  }
  const sun = c.createRadialGradient(640, 300, 10, 640, 300, 300);
  sun.addColorStop(0, 'rgba(255,170,70,.5)'); sun.addColorStop(1, 'rgba(255,110,40,0)');
  c.fillStyle = sun; c.fillRect(300, 0, 680, 620);
  text(c, 'EMBERLINE', 640, 168, 92, '#ffb03a', 'center', 900);
  text(c, 'T A C T I C S', 640, 238, 54, INK, 'center', 900);
  text(c, 'Three heroes. Three battlefields. Every blow previewed, every tile earned.', 640, 300, 19, DIM, 'center', 500);
  const cards = [
    ['Mara · Blade', 'Melee whirlwind', '#ffb03a'], ['Juno · Archer', 'Piercing shot, range 4', '#39d6c0'], ['Sef · Pyre', 'Ember nova cross', '#ff6a4d'],
  ];
  cards.forEach(([name, desc, col], i) => {
    const x = 300 + i * 240;
    rr(c, x, 340, 210, 92, 14); c.fillStyle = 'rgba(40,24,30,.9)'; c.fill();
    c.strokeStyle = col; c.lineWidth = 2; c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(x + 105, 372, 17, 0, 7); c.fill();
    text(c, name[0], x + 105, 373, 18, '#241419', 'center', 900);
    text(c, name, x + 105, 402, 16.5, INK, 'center', 800);
    text(c, desc, x + 105, 422, 13, DIM, 'center', 500);
  });
  for (const b of buttons(s)) drawButton(c, b, s);
  text(c, 'Keyboard + mouse · fully offline · deterministic seeded battles', 640, 622, 14, DIM, 'center', 500);
}

function drawHelp(c, s) {
  rr(c, 190, 56, 900, 540, 18); c.fillStyle = 'rgba(38,22,30,.96)'; c.fill();
  c.strokeStyle = 'rgba(255,190,130,.4)'; c.lineWidth = 2; c.stroke();
  text(c, 'How to play', 640, 98, 34, '#ffb03a', 'center', 900);
  const lines = [
    ['Goal', 'Win 3 battles: rout the ford, hold the beacon 2 rounds, defeat Captain Vex.'],
    ['Action points', 'Each hero has 2 AP per turn: move, attack, skill, overwatch, or wait — in any order.'],
    ['Move', 'Select a hero (click, Tab, or 1–3), then click a teal tile. The dotted line is the path.'],
    ['Attack', 'Click a red-bracketed enemy. You always see damage, hit %, cover and counterattack first.'],
    ['Terrain', 'Forest gives cover (−20% to be hit). Hills grant +1 ranged range and +10% hit. Rivers block; use bridges.'],
    ['Overwatch', 'Spend 1 AP to guard: fire on the first enemy that moves into your range (−10% hit).'],
    ['Skills', 'Whirlwind hits all adjacent foes · Piercing Shot ignores cover · Ember Nova burns a cross. 2-round cooldown.'],
    ['Enemy AI', 'Aggressive foes hunt you, guards hold their ground, flankers stalk your weakest hero.'],
    ['Keys', 'Arrows/WASD cursor · Enter confirm · Esc cancel · O overwatch · Space end turn · H help'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 148 + i * 50;
    text(c, k, 240, y, 16.5, TEAL, 'left', 800);
    wrap(c, v, 420, y, 610, 15.5, INK, 20);
  });
  for (const b of buttons(s)) drawButton(c, b, s);
}

function drawUpgrade(c, s) {
  text(c, 'Victory at ' + LEVELS[s.levelIdx].title.split('·')[1].trim() + '!', 640, 150, 44, '#ffb03a', 'center', 900);
  text(c, 'The squad catches its breath (wounds partly mended). Choose one boon for the road ahead:', 640, 205, 18, DIM, 'center', 500);
  text(c, 'Next: ' + LEVELS[s.levelIdx + 1].title + ' — ' + LEVELS[s.levelIdx + 1].objective, 640, 248, 17, INK, 'center', 700);
  for (const b of buttons(s)) drawButton(c, b, s);
  text(c, 'Click a card, or press 1 · 2 · 3', 640, 530, 15, DIM, 'center', 500);
}

function stars(s) {
  const aliveCount = players(s).length;
  if (aliveCount === 3 && s.stats.rounds <= 16) return 3;
  if (aliveCount >= 2) return 2;
  return 1;
}
function drawEnd(c, s) {
  const win = s.screen === 'victory';
  text(c, win ? '★ THE EMBERLINE HOLDS ★' : 'The ember fades…', 640, 150, 52, win ? '#ffb03a' : '#ff9a8a', 'center', 900);
  text(c, win ? 'Captain Vex is defeated and the ford, beacon and ridge are yours.' : 'Your squad has fallen. Rework the plan and try again.', 640, 208, 19, DIM, 'center', 500);
  if (win) {
    const n = stars(s);
    for (let i = 0; i < 3; i++) text(c, '★', 580 + i * 60, 268, 52, i < n ? '#ffd24d' : 'rgba(255,255,255,.18)', 'center', 900);
  }
  const rows = [
    ['Rounds fought', String(s.stats.rounds)],
    ['Enemies defeated', String(s.stats.kills)],
    ['Heroes standing', players(s).length + ' / 3'],
    ['Shots hit', s.stats.fired ? s.stats.hit + ' / ' + s.stats.fired + ' (' + Math.round(100 * s.stats.hit / s.stats.fired) + '%)' : '—'],
    ['Damage taken', String(s.stats.taken)],
  ];
  rr(c, 440, 310, 400, 196, 16); c.fillStyle = 'rgba(40,24,30,.92)'; c.fill();
  c.strokeStyle = 'rgba(255,190,130,.35)'; c.stroke();
  rows.forEach(([k, v], i) => {
    text(c, k, 480, 344 + i * 36, 16.5, DIM);
    text(c, v, 800, 344 + i * 36, 17, INK, 'right', 800);
  });
  for (const b of buttons(s)) drawButton(c, b, s);
}

export function draw(c, s) {
  backdrop(c, s);
  if (s.screen === 'title') drawTitle(c, s);
  else if (s.screen === 'help') { if (s.returnTo === 'battle') drawBattle(c, s); drawHelp(c, s); }
  else if (s.screen === 'upgrade') drawUpgrade(c, s);
  else if (s.screen === 'victory' || s.screen === 'defeat') drawEnd(c, s);
  else drawBattle(c, s);
}
export { TERRAIN, unitAt, forecast };
