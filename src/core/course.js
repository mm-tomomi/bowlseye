import { LANE } from '../config.js';

// Courses: what crosses the lane, and where the coin and the bumper glow spot sit.
// Everything here is a pure function of (seed, course clock), so every client that
// knows the seed and the clock value at release replays exactly the same throw.

// kind: 'elf' is smashed for a bonus, 'worker' blocks for a penalty, 'rock' just gets in the way
export const KINDS = {
  elf: { r: 0.2, speed: 1.7, span: 1.25, bonus: 5 },
  worker: { r: 0.21, speed: 0.95, span: 1.35, bonus: -5 },
  rock: { r: 0.23, bonus: 0 },
  pin: { r: 0.13, speed: 0.8, span: 1.2, bonus: 0 }, // runaway pins: only out when a hazard crowds the alley
};
export const BONUS = { coin: 10, glow: 8 };
export const JUMP_CLEAR = 0.45; // a ball whose underside is this high clears everything

// slots are lane positions (z); the first `base` are out normally, all of them when a hazard crowds the lane
export const COURSES = {
  alley: { name: 'THE ALLEY', kind: 'pin', base: 0, slots: [-6, -10.5, -15] },
  winter: { name: 'NORTH POLE', kind: 'elf', base: 3, slots: [-5, -9.5, -14, -7.2, -11.8, -16] },
  canyon: { name: 'ROCKSLIDE', kind: 'rock', base: 2, slots: [-6.5, -12.5, -9.5, -15.5, -4.5] },
  city: { name: 'RUSH HOUR', kind: 'worker', base: 3, slots: [-5, -9.5, -14, -7.2, -11.8, -16] },
};
export const COURSE_LIST = Object.keys(COURSES);

const ROCK = { period: 8, warn: 1.7, fall: 0.75, sit: 2.2, height: 8 };

// integer hash -> 0..1
export function hash(...n) {
  let h = 0x9e3779b9;
  for (const v of n) {
    h ^= Math.imul((v | 0) + 0x7f4a7c15, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4294967296;
}

export function makeCourse(id, seed = 1) {
  const def = COURSES[id] || COURSES.alley;
  const obstacles = def.slots.map((z, i) => {
    const k = KINDS[def.kind];
    const o = { i, kind: def.kind, z, r: k.r, phase: hash(seed, 11, i) };
    if (def.kind !== 'rock') {
      o.speed = k.speed * (0.8 + hash(seed, 12, i) * 0.5);
      o.span = k.span;
    }
    return o;
  });
  return { id: COURSES[id] ? id : 'alley', name: def.name, seed, base: def.base, obstacles };
}

// how many obstacles are out for a density multiplier (hazards raise it)
export function activeCount(course, density = 1) {
  return density > 1 ? course.obstacles.length : course.base;
}

// Where an obstacle is at course time tau.
//   walkers: { x, dir, solid }          pacing across the lane and back
//   rocks:   { x, y, warn, solid, sink } y is the height of the rock's underside
export function obstacleAt(o, tau, seed) {
  if (o.kind === 'rock') {
    const t = tau + o.phase * ROCK.period;
    const c = Math.floor(t / ROCK.period);
    const u = t - c * ROCK.period;
    const x = (hash(seed, 21, o.i, c) - 0.5) * (LANE.width - 0.3);
    const k = Math.min(1, Math.max(0, (u - (ROCK.warn - ROCK.fall)) / ROCK.fall));
    const landed = u >= ROCK.warn;
    const gone = u >= ROCK.warn + ROCK.sit;
    return {
      x,
      y: landed ? 0 : ROCK.height * (1 - k * k),
      warn: landed ? 0 : u / ROCK.warn,
      solid: landed && !gone,
      sink: gone ? Math.min(1, (u - ROCK.warn - ROCK.sit) / 0.6) : 0,
      cycle: c,
    };
  }
  const lap = 4 * o.span;
  const p = (((tau * o.speed + o.phase * lap) % lap) + lap) % lap;
  const out = p < 2 * o.span;
  return { x: out ? p - o.span : 3 * o.span - p, dir: out ? 1 : -1, solid: true };
}

// The coin for a round: it sits in the same place for every player's turn. null on rounds without one.
export function coinFor(course, round) {
  if (hash(course.seed, 31, round) > 0.6) return null;
  return {
    x: (hash(course.seed, 32, round) - 0.5) * (LANE.width - 0.36),
    z: -3.5 - hash(course.seed, 33, round) * 11.5,
  };
}

// The glowing stretch of bumper for a turn.
export function glowFor(course, round, turn) {
  return {
    side: hash(course.seed, 41, round, turn) < 0.5 ? -1 : 1,
    z: -3 - hash(course.seed, 42, round, turn) * 13,
    len: 1.5,
  };
}
