import { DEFAULT_BALL } from './config.js';

// Shop balls. Same size as the house ball; only the feel changes.
//   maxSpeed  top launch speed          rev   how much of a roll it starts with (keeps its pace)
//   hook      side slip at full spin    grip  lane friction multiplier (bites sooner, slows more)
const ball = (id, name, price, stats) => ({ ...DEFAULT_BALL, id, name, price, ...stats });

export const BALLS = [
  ball('house', 'HOUSE BALL', 0, {}),
  ball('beach', 'BEACH BALL', 150, { maxSpeed: 16, rev: 0.42, hook: 2.3, grip: 0.7 }),
  ball('melon', 'MELON', 250, { maxSpeed: 13.5, rev: 0.55, hook: 4.6, grip: 1.15 }),
  ball('meatball', 'MEATBALL', 250, { maxSpeed: 12.5, rev: 0.82, hook: 3.0, grip: 1.5 }),
  ball('eyeball', 'EYEBALL', 400, { maxSpeed: 14.5, rev: 0.7, hook: 1.8, grip: 0.95 }),
  ball('moon', 'MOON', 600, { maxSpeed: 13, rev: 0.9, hook: 2.6, grip: 0.6 }),
  ball('eight', 'LUCKY 8', 800, { maxSpeed: 15.2, rev: 0.68, hook: 3.7, grip: 1.1 }),
  ball('disco', 'DISCO', 1200, { maxSpeed: 17, rev: 0.6, hook: 4.2, grip: 0.85 }),
];

const byId = Object.fromEntries(BALLS.map((b) => [b.id, b]));
export const ballById = (id) => byId[id] || BALLS[0];

const pips = (v, lo, hi) => 1 + Math.round(4 * Math.min(1, Math.max(0, (v - lo) / (hi - lo))));
export const statPips = (b) => [
  ['SPEED', pips(b.maxSpeed, 12.5, 17)],
  ['ROLL', pips(b.rev, 0.42, 0.9)],
  ['CURVE', pips(b.hook, 1.8, 4.6)],
  ['GRIP', pips(b.grip, 0.6, 1.5)],
];

// ---- pixel designs: GRID x GRID cells, one character each, '.' = see-through ----
export const GRID = 16;
export const PALETTE = ['#fff8ea', '#1a1022', '#8d8fa3', '#d8263c', '#ff3d7f', '#ff8a3d', '#ffd23f', '#4cd964', '#17936a', '#27e0c8', '#3a8dff', '#2447c9', '#7b5cff', '#c98bff', '#8a5a3c', '#f4c7a1'];
export const BLANK = '.'.repeat(GRID * GRID);

// What a seat carries around: which ball and the picture on it. Safe for anything off the wire.
export function cleanBall(b) {
  const id = byId[b?.id] ? b.id : 'house';
  const d = typeof b?.design === 'string' && b.design.length === GRID * GRID && /^[0-9a-f.]+$/.test(b.design) ? b.design : '';
  return { id, design: d === BLANK ? '' : d };
}
