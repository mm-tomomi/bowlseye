import { targetPoint } from './core/board.js';
import { solveThrow, standFor } from './core/solver.js';
import { modeOf } from './core/match.js';

// Scatter on the board, in metres.
const SPREAD = { easy: 0.38, medium: 0.22, hard: 0.11 };
export const CPU_LEVELS = ['easy', 'medium', 'hard'];

function gauss() {
  let u = 0;
  for (let i = 0; i < 6; i++) u += Math.random();
  return (u - 3) / Math.sqrt(0.5);
}

export function cpuPlan(g, level, env) {
  const want = modeOf(g).aim(g);
  const p = want.point || targetPoint(want.n, want.ring);
  // hazards rattle the CPU too
  const s = (SPREAD[level] ?? SPREAD.medium) * (want.loose || 1) * (env.mods?.drunk ? 2 : 1) * (env.mods?.reversed ? 1.6 : 1);
  const target = { x: p.x + gauss() * s, y: p.y + gauss() * s };
  const base = {
    x: standFor(target) + (Math.random() - 0.5) * 0.1,
    z: 0.8 + Math.random() * 1.2,
    spin: Math.round((Math.random() - 0.5) * 8) / 20,
  };
  return solveThrow(target, base, env);
}
