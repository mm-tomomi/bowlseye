import { describe, it, expect } from 'vitest';
import { Throw } from '../src/core/physics.js';
import { makeCourse, obstacleAt, activeCount, coinFor, glowFor, COURSE_LIST } from '../src/core/course.js';

const aim = (o = {}) => ({ x: 0, z: 1.4, angle: 0, power: 0.6, spin: 0, t: 0, ...o });
const run = (params, env) => {
  const t = new Throw(params, env);
  const events = [];
  let guard = 240 * 30;
  while (!t.result && guard-- > 0) {
    t.events.length = 0;
    t.step();
    events.push(...t.events.map((e) => e.type));
  }
  return { t, events };
};
// first release time at which a straight ball meets (or misses) an obstacle
const findT = (course, want, mods = {}) => {
  for (let t0 = 0; t0 < 12; t0 += 0.05) {
    const { events } = run(aim({ t: t0 }), { course, mods });
    if (events.some((e) => e === 'smash' || e === 'block') === want) return t0;
  }
  throw new Error('no such release time');
};

describe('courses', () => {
  it('lay out the same from the same seed', () => {
    for (const id of COURSE_LIST) {
      const a = makeCourse(id, 77);
      const b = makeCourse(id, 77);
      expect(a).toEqual(b);
      for (const o of a.obstacles) expect(obstacleAt(o, 3.21, a.seed)).toEqual(obstacleAt(b.obstacles[o.i], 3.21, b.seed));
      expect(coinFor(a, 4)).toEqual(coinFor(b, 4));
      expect(glowFor(a, 2, 1)).toEqual(glowFor(b, 2, 1));
    }
  });
  it('keep the alley clear unless a hazard crowds it', () => {
    const c = makeCourse('alley', 5);
    expect(activeCount(c, 1)).toBe(0);
    expect(activeCount(c, 2)).toBe(3);
    expect(activeCount(makeCourse('city', 5), 2)).toBe(6);
  });
  it('replay a throw identically', () => {
    const course = makeCourse('city', 9);
    const a = run(aim({ t: 2.5, x: 0.1 }), { course });
    const b = run(aim({ t: 2.5, x: 0.1 }), { course });
    expect(a.t.result).toEqual(b.t.result);
    expect(a.events).toEqual(b.events);
  });
});

describe('obstacles', () => {
  it('elves are smashed and the ball carries on', () => {
    const course = makeCourse('winter', 3);
    const { t, events } = run(aim({ t: findT(course, true) }), { course });
    expect(events).toContain('smash');
    expect(events).toContain('launch');
    expect(t.blocked).toBeFalsy();
  });
  it('office workers knock the ball off line', () => {
    const course = makeCourse('city', 3);
    const clean = run(aim({ t: findT(course, false) }), { course });
    const hit = run(aim({ t: findT(course, true) }), { course });
    expect(hit.events).toContain('block');
    expect(hit.t.blocked).toBe(true);
    expect(hit.t.result).not.toEqual(clean.t.result);
  });
  it('rocks only matter once they have landed', () => {
    const course = makeCourse('canyon', 3);
    expect(run(aim({ t: findT(course, true) }), { course }).events).toContain('block');
    expect(run(aim({ t: findT(course, false) }), { course }).events).not.toContain('block');
  });
  it('ghost balls pass through', () => {
    const course = makeCourse('city', 3);
    const t0 = findT(course, true);
    expect(run(aim({ t: t0 }), { course, mods: { ghost: true } }).events).not.toContain('block');
  });
  it('more obstacles come out at double density', () => {
    const course = makeCourse('alley', 3);
    expect(() => findT(course, true)).toThrow();
    expect(run(aim({ t: findT(course, true, { density: 2 }) }), { course, mods: { density: 2 } }).events).toContain('block');
  });
});

describe('coin, glow spot and hops', () => {
  it('pays the coin once when the ball rolls over it', () => {
    const course = { ...makeCourse('alley', 1), coin: { x: 0, z: -8 } };
    expect(run(aim(), { course }).events.filter((e) => e === 'coin')).toHaveLength(1);
    expect(run(aim({ x: 0.4 }), { course }).events).not.toContain('coin');
  });
  it('pays the glow spot when a bumper is hit inside it', () => {
    const base = makeCourse('alley', 1);
    const shot = aim({ angle: 0.1 });
    const first = run(shot, { bumpers: true, course: base });
    const t = new Throw(shot, { bumpers: true });
    let hit = null;
    while (!t.result && !hit) {
      t.events.length = 0;
      t.step();
      hit = t.events.find((e) => e.type === 'bumper');
    }
    expect(first.events).not.toContain('glow');
    const on = { ...base, glow: { side: hit.side, z: hit.z, len: 1.5 } };
    const off = { ...base, glow: { side: -hit.side, z: hit.z, len: 1.5 } };
    expect(run(shot, { bumpers: true, course: on }).events.filter((e) => e === 'glow')).toHaveLength(1);
    expect(run(shot, { bumpers: true, course: off }).events).not.toContain('glow');
  });
  it('a hop clears an obstacle, and only as many hops as were granted', () => {
    const course = makeCourse('city', 3);
    const t0 = findT(course, true);
    const z = course.obstacles[0].z;
    const hop = (jumps) => {
      const t = new Throw(aim({ t: t0 }), { course, mods: { jumps } });
      const seen = [];
      let asked = false;
      while (!t.result) {
        t.events.length = 0;
        if (!asked && t.z < z + 3.5) {
          asked = true;
          t.jump();
          t.jump();
        }
        t.step();
        seen.push(...t.events.map((e) => e.type));
      }
      return seen;
    };
    expect(hop(0)).toContain('block');
    const one = hop(1);
    expect(one.filter((e) => e === 'hop')).toHaveLength(1);
  });
});
