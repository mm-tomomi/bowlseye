import { BOARD } from '../config.js';

// A hit is { n, m }: n = 1..20 or 25 (bull), m = multiplier (0 = no score).
export const MISS = Object.freeze({ n: 0, m: 0 });

// dx, dy: offset from the board centre as the player sees it (dx right, dy up).
export function hitAt(dx, dy) {
  const r = Math.hypot(dx, dy) / BOARD.radius;
  if (r > 1) return MISS;
  if (r <= BOARD.bull) return { n: 25, m: 2 };
  if (r <= BOARD.outerBull) return { n: 25, m: 1 };
  let a = Math.atan2(dx, dy); // clockwise from 12 o'clock
  if (a < 0) a += Math.PI * 2;
  const n = BOARD.order[Math.floor((a + Math.PI / 20) / (Math.PI / 10)) % 20];
  let m = 1;
  if (r >= BOARD.tripleIn && r <= BOARD.tripleOut) m = 3;
  else if (r >= BOARD.doubleIn) m = 2;
  return { n, m };
}

// Centre of a target on the board, as an offset from the board centre.
// ring: 'S' | 'D' | 'T' | 'B'
export function targetPoint(n, ring = 'S') {
  if (n === 25 || ring === 'B') return { x: 0, y: 0 };
  const i = BOARD.order.indexOf(n);
  const a = (i * Math.PI) / 10;
  const f =
    ring === 'T'
      ? (BOARD.tripleIn + BOARD.tripleOut) / 2
      : ring === 'D'
        ? (BOARD.doubleIn + 1) / 2
        : (BOARD.tripleOut + BOARD.doubleIn) / 2;
  return { x: Math.sin(a) * f * BOARD.radius, y: Math.cos(a) * f * BOARD.radius };
}

export function hitLabel(h) {
  if (!h.m) return 'MISS';
  if (h.n === 25) return h.m === 2 ? 'BULLSEYE' : 'BULL';
  return (h.m === 3 ? 'TRIPLE ' : h.m === 2 ? 'DOUBLE ' : '') + h.n;
}

export const hitPoints = (h) => h.n * h.m;
