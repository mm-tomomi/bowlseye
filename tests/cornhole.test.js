import { describe, it, expect } from 'vitest';
import { createGame, applyThrow, fieldOf } from '../src/core/match.js';
import { Throw } from '../src/core/physics.js';
import { ON, HOLE, OFF, bagPoints } from '../src/core/corn.js';
import { CORN } from '../src/config.js';
import { solveThrow } from '../src/core/solver.js';
import { modsFor } from '../src/core/items.js';
import { earnedTrophies } from '../src/rewards.js';
import { MODE_LIST } from '../src/core/rules/index.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
const IN = { n: 3, m: 1 };
const BOARD = { n: 1, m: 1 };
const MISS = { n: 0, m: 0 };
const env = (bags = [], seat = 0, more = {}) => ({ target: 'cornhole', bags, seat, ...more });
const roll = (power, e = env(), more = {}) => {
  const t = new Throw({ x: 0, z: 1.4, angle: 0, power, spin: 0, ...more }, e);
  return { t, r: t.resolve() };
};
// play one inning from a list of throws per seat
const inning = (g, ...perSeat) => {
  let out;
  for (let k = 0; k < 4; k++) for (const hits of perSeat) out = applyThrow(g, hits[k]);
  return out;
};

describe('cornhole rules', () => {
  it('alternates one ball at a time, four each per inning', () => {
    const g = createGame('cornhole', {}, P(2));
    expect(applyThrow(g, BOARD).turnEnded).toBe(true);
    expect(g.turn).toBe(1);
    expect(g.data.bags).toHaveLength(1);
    expect(fieldOf(g)).toMatchObject({ target: 'cornhole', seat: 1 });
  });

  it('scores an inning by cancellation', () => {
    const g = createGame('cornhole', {}, P(2));
    // seat 0: hole + 2 on the board = 5; seat 1: hole + miss = 3
    const out = inning(g, [IN, BOARD, BOARD, MISS], [IN, MISS, MISS, MISS]);
    expect(g.data.score).toEqual([2, 0]);
    expect(out.note).toBe('P0 +2');
    expect(g.data.bags).toEqual([]);
    expect(g.turn).toBe(0);
  });

  it('calls a level inning a wash', () => {
    const g = createGame('cornhole', {}, P(2));
    expect(inning(g, [IN, MISS, MISS, MISS], [BOARD, BOARD, BOARD, MISS]).note).toBe('WASH');
    expect(g.data.score).toEqual([0, 0]);
  });

  it('with three or more players the leader scores their margin over second place', () => {
    const g = createGame('cornhole', {}, P(3));
    inning(g, [BOARD, MISS, MISS, MISS], [IN, IN, MISS, MISS], [IN, MISS, MISS, MISS]);
    expect(g.data.score).toEqual([0, 3, 0]);
  });


  it('wins at 21 and not before the inning is counted', () => {
    const g = createGame('cornhole', {}, P(2));
    const all = [IN, IN, IN, IN];
    const none = [MISS, MISS, MISS, MISS];
    inning(g, all, none);
    expect(g.over).toBe(false);
    for (let k = 0; k < 7; k++) applyThrow(g, k % 2 ? MISS : IN);
    expect(g.over).toBe(false);
    expect(applyThrow(g, MISS)).toMatchObject({ over: true });
    expect(g.winners).toEqual([0]);
    expect(g.data.score).toEqual([24, 0]);
  });

  it('is a side mode: the dart-games trophy does not need it', () => {
    const modes = MODE_LIST.filter((m) => !m.side).map((m) => m.id);
    expect(modes).not.toContain('cornhole');
    const p = { stats: { wins: 0, crates: 0, designs: 0, modes }, owned: [] };
    expect(earnedTrophies(p)).toContain('tour');
  });
});

describe('goo board physics', () => {
  it('a soft throw lands, slides a little and stalls on the board', () => {
    const { t, r } = roll(0.15);
    expect(r.hit.n).toBe(1);
    expect(t.me.st).toBe(ON);
    const slid = t.me.s - t.cross.y;
    expect(slid).toBeGreaterThan(0.1);
    expect(slid).toBeLessThan(0.7);
    expect(r.hit.bags).toHaveLength(1);
  });

  it('drops in the hole, slides off the back, or misses, depending on power', () => {
    expect(roll(0.3).r.hit.n).toBe(3);
    expect(roll(0.4).r).toMatchObject({ miss: 'off', hit: { n: 0 } });
    expect(roll(0).r.miss).toBe('short');
    expect(roll(0.9).r.miss).toBe('long');
  });

  it('is deterministic', () => {
    const a = roll(0.22, env(), { angle: 0.01, spin: 0.3 }).r;
    const b = roll(0.22, env(), { angle: 0.01, spin: 0.3 }).r;
    expect(a).toEqual(b);
  });

  it('knocks a ball that is already on the board, without touching the input', () => {
    const first = roll(0.15);
    const bags = first.r.hit.bags;
    const copy = JSON.parse(JSON.stringify(bags));
    // a slightly softer throw lands just behind it and slides into it
    let r;
    for (let p = 0.12; p < 0.15; p += 0.004) {
      r = roll(p, env(bags, 1)).r;
      if (r.hit.bags[0].s > bags[0].s + 0.02) break;
    }
    expect(bags).toEqual(copy);
    expect(r.hit.bags).toHaveLength(2);
    expect(r.hit.bags[0].s).toBeGreaterThan(bags[0].s + 0.02);
    expect(r.hit.bags[1].p).toBe(1);
    expect(bagPoints(r.hit.bags, 2)).toEqual([1, 1]);
  });

  it('can push a waiting ball into the hole', () => {
    const bags = [{ p: 0, x: 0, s: CORN.holeS - CORN.hole - 0.05, st: ON }];
    let pushed = false;
    for (let p = 0.2; p < 0.3 && !pushed; p += 0.005) pushed = roll(p, env(bags, 1)).r.hit.bags[0].st === HOLE;
    expect(pushed).toBe(true);
  });

  it('keeps a missed ball out of the count', () => {
    const { r } = roll(0.9, env([{ p: 0, x: 0.3, s: 1, st: ON }], 1));
    expect(r.hit.bags.map((b) => b.st)).toEqual([ON, OFF]);
  });

  it('the solver can put a ball on a chosen spot, and MAGNET never misses the board', () => {
    const base = { x: 0.2, z: 1.2, spin: 0.2 };
    const aim = solveThrow({ x: 0.3, y: 1.0 }, base, env());
    const t = new Throw(aim, env());
    t.resolve();
    expect(Math.abs(t.cross.x - 0.3)).toBeLessThan(0.05);
    expect(Math.abs(t.cross.y - 1.0)).toBeLessThan(0.05);
    const g = createGame('cornhole', {}, P(2));
    g.pw = 'safety';
    for (const power of [0, 0.5, 1]) {
      for (const angle of [-0.1, 0, 0.1]) {
        const r = new Throw({ x: 0.3, z: 1, angle, power, spin: 0.5 }, env([], 0, { mods: modsFor(g) })).resolve();
        expect(r.hit.n).toBeGreaterThan(0);
      }
    }
  });
});
