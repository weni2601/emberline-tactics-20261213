// Tiny WebAudio synth: no audio files, starts only after a user gesture.
let ctx = null;
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
}
function tone(freq, dur, type, gain, slideTo) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}
export const sfx = {
  move: () => tone(220, 0.09, 'sine', 0.05, 300),
  select: () => tone(520, 0.06, 'triangle', 0.05),
  swing: () => tone(700, 0.12, 'sawtooth', 0.04, 180),
  shot: () => tone(980, 0.1, 'square', 0.035, 420),
  fire: () => tone(160, 0.28, 'sawtooth', 0.07, 60),
  hit: () => tone(140, 0.14, 'square', 0.07, 80),
  miss: () => tone(880, 0.08, 'sine', 0.03, 1200),
  down: () => tone(320, 0.35, 'triangle', 0.08, 70),
  win: () => { tone(523, .16, 'triangle', .07); setTimeout(() => tone(659, .16, 'triangle', .07), 130); setTimeout(() => tone(784, .3, 'triangle', .08), 260); },
  lose: () => { tone(392, .25, 'triangle', .07); setTimeout(() => tone(262, .4, 'triangle', .07), 220); },
};
