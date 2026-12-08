import { CORN, DT } from '../config.js';

// The goo board. Balls on it are discs sliding on a tilted plane: { p, x, s, vx, vs, st }
// with p the seat that threw it, (x, s) the spot on the board and st one of the states below.
// Like the lane physics this is a fixed-step, random-free simulation, so every screen and
// the host agree on where every ball ends up.
export const ON = 0;
export const HOLE = 1;
export const OFF = 2;

// keep:  share of the landing speed that survives the splat
// mu:    steady drag of the goo (m/s^2); visc: extra drag per m/s
// slope: what is left of gravity's pull down the board; less than mu, so a stopped ball stays put
export const GOO = { keep: 0.42, mu: 1.5, visc: 0.9, slope: 0.7, bounce: 0.45, catch: 0.88 };

const SIN = Math.sin(CORN.tilt);
const COS = Math.cos(CORN.tilt);

// World position of a ball of radius R resting at (x, s).
export function cornPos(x, s, R) {
  return { x, y: CORN.frontY + s * SIN + R - CORN.sink, z: CORN.frontZ - s * COS };
}

// Height of the surface under world z (the plane carries on past both ends).
export const surfaceY = (z) => CORN.frontY + ((CORN.frontZ - z) / COS) * SIN;
export const slopeAt = (z) => (CORN.frontZ - z) / COS;

export const onBoard = (x, s) => Math.abs(x) <= CORN.width / 2 && s >= 0 && s <= CORN.length;

// A ball that has just landed with world velocity (vx, vy, vz).
export function landed(p, x, s, vx, vy, vz, keep = GOO.keep) {
  return { p, x, s, vx: vx * keep, vs: (vy * SIN - vz * COS) * keep, st: ON };
}

// One step for every ball on the board. Returns true while anything is still moving.
export function stepDiscs(discs, R, events) {
  let moving = false;
  for (const d of discs) {
    if (d.st !== ON || (!d.vx && !d.vs)) continue;
    d.vs -= GOO.slope * DT;
    const v = Math.hypot(d.vx, d.vs);
    const lose = (GOO.mu + GOO.visc * v) * DT;
    if (v <= lose) {
      d.vx = d.vs = 0;
      continue;
    }
    const k = (v - lose) / v;
    d.vx *= k;
    d.vs *= k;
    d.x += d.vx * DT;
    d.s += d.vs * DT;
    moving = true;
  }
  for (let i = 0; i < discs.length; i++) {
    const a = discs[i];
    if (a.st !== ON) continue;
    for (let j = i + 1; j < discs.length; j++) {
      const b = discs[j];
      if (b.st !== ON) continue;
      const dx = b.x - a.x;
      const ds = b.s - a.s;
      const d = Math.hypot(dx, ds);
      if (d >= 2 * R) continue;
      const nx = d > 1e-6 ? dx / d : 0;
      const ns = d > 1e-6 ? ds / d : 1;
      const push = (2 * R - d) / 2;
      a.x -= nx * push;
      a.s -= ns * push;
      b.x += nx * push;
      b.s += ns * push;
      const vn = (a.vx - b.vx) * nx + (a.vs - b.vs) * ns;
      if (vn <= 0) continue; // already parting
      const jn = ((1 + GOO.bounce) / 2) * vn;
      a.vx -= jn * nx;
      a.vs -= jn * ns;
      b.vx += jn * nx;
      b.vs += jn * ns;
      moving = true;
      if (vn > 0.25) events?.push({ type: 'knock', speed: vn });
    }
  }
  for (let i = 0; i < discs.length; i++) {
    const d = discs[i];
    if (d.st !== ON) continue;
    if (Math.hypot(d.x, d.s - CORN.holeS) < CORN.hole * GOO.catch) {
      d.st = HOLE;
      events?.push({ type: 'hole', i });
    } else if (!onBoard(d.x, d.s)) {
      d.st = OFF;
      events?.push({ type: 'off', i });
    }
  }
  return moving;
}

// Points sitting on the board for each seat: 3 in the hole, 1 on the board.
export function bagPoints(bags, seats) {
  const pts = Array(seats).fill(0);
  for (const b of bags) pts[b.p] += b.st === HOLE ? 3 : b.st === ON ? 1 : 0;
  return pts;
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const packBags = (discs) => discs.map((d) => ({ p: d.p, x: r4(d.x), s: r4(d.s), st: d.st }));
