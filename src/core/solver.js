import { AIM, BOARD, LANE, DEFAULT_BALL } from '../config.js';
import { Throw } from './physics.js';

// Find the angle and power that land the ball on a point of the board
// (offset from the board centre), for a given start position and spin.
export function solveThrow(target, base, env) {
  const reach = base.z - BOARD.z;
  let angle = 0;
  let power = 0.55;
  const sim = (a, p) => {
    const t = new Throw({ ...base, angle: a, power: p }, env);
    t.resolve();
    return t;
  };
  let slope = reach * 2.2; // board metres per radian, refined as we go
  const fixAngle = () => {
    let prev = null;
    for (let i = 0; i < 5; i++) {
      const t = sim(angle, power);
      if (t.result.miss === 'gutter') {
        angle *= 0.5;
        prev = null;
        continue;
      }
      if (!t.cross) return;
      if (prev && Math.abs(angle - prev.a) > 1e-6) {
        const k = (t.cross.x - prev.x) / (angle - prev.a);
        if (k > reach * 0.5) slope = k;
      }
      prev = { a: angle, x: t.cross.x };
      if (Math.abs(target.x - t.cross.x) < 0.004) return;
      angle += (target.x - t.cross.x) / slope;
      angle = Math.max(-AIM.maxAngle, Math.min(AIM.maxAngle, angle));
    }
  };
  for (let pass = 0; pass < 4; pass++) {
    fixAngle();
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 11; i++) {
      power = (lo + hi) / 2;
      const t = sim(angle, power);
      if (t.result.miss === 'gutter') {
        angle *= 0.5;
        continue;
      }
      const low = t.cross ? t.cross.y < target.y : t.result.miss !== 'long';
      if (low) lo = power;
      else hi = power;
    }
  }
  return { ...base, angle, power };
}

// A sensible place to stand for a target: line up with it through the ramp's spread.
export function standFor(target, ball = DEFAULT_BALL) {
  const lim = LANE.width / 2 - ball.radius - 0.05;
  return Math.max(-lim, Math.min(lim, target.x / 2.5));
}
