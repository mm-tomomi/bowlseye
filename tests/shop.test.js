import { describe, it, expect } from 'vitest';
import { createGame, applyThrow } from '../src/core/match.js';
import { useItem, canUse, modsFor, spendItems, activeItems, rollCrate, ITEMS } from '../src/core/items.js';
import { trickShots } from '../src/rewards.js';
import { Throw } from '../src/core/physics.js';
import { BALLS, cleanBall, BLANK, statPips } from '../src/balls.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
const BULL = { n: 25, m: 2 };
const T20 = { n: 20, m: 3 };
const MISS = { n: 0, m: 0 };

describe('items', () => {
  it('arms one powerup for the thrower and clears it after the throw', () => {
    const g = createGame('x01', {}, P(2));
    expect(useItem(g, 1, 'ghost')).toBe(false); // not their turn
    expect(useItem(g, 0, 'ghost')).toBe(true);
    expect(canUse(g, 0, 'safety')).toBe(false);
    expect(modsFor(g)).toMatchObject({ ghost: true, noMiss: false, jumps: 0, density: 1 });
    spendItems(g, 0);
    expect(activeItems(g)).toEqual([]);
  });

  it('lands hazards on every other player for exactly one throw', () => {
    const g = createGame('x01', {}, P(3));
    expect(useItem(g, 0, 'drunk')).toBe(true);
    expect(useItem(g, 0, 'drunk')).toBe(false); // already waiting for everyone
    expect(useItem(g, 0, 'crowd')).toBe(true);
    expect(modsFor(g, 0)).toMatchObject({ drunk: false, density: 1 });
    expect(modsFor(g, 1)).toMatchObject({ drunk: true, density: 2 });
    for (let i = 0; i < 3; i++) {
      applyThrow(g, MISS);
      spendItems(g, 0);
    }
    expect(g.turn).toBe(1);
    expect(modsFor(g).drunk).toBe(true);
    applyThrow(g, MISS);
    spendItems(g, 1);
    expect(modsFor(g).drunk).toBe(false);
    expect(modsFor(g, 2).drunk).toBe(true);
    expect(JSON.parse(JSON.stringify(g)).hz[2]).toEqual(['drunk', 'crowd']);
  });

  it('has nobody to hit in a solo match', () => {
    expect(canUse(createGame('clock', {}, P(1)), 0, 'reverse')).toBe(false);
  });

  it('crates give every item', () => {
    const seen = new Set(ITEMS.map((_, i) => rollCrate(() => i / ITEMS.length)));
    expect(seen.size).toBe(ITEMS.length);
  });
});

describe('trick shots', () => {
  const labels = (hits, bumps) => trickShots(hits, bumps).map((t) => t.label);
  it('pays for bulls, hat tricks and ton 80', () => {
    expect(labels([BULL])).toEqual(['BULLSEYE']);
    expect(labels([BULL, { n: 25, m: 1 }, BULL])).toEqual(['HAT TRICK']);
    expect(labels([T20, T20, T20])).toEqual(['TON 80']);
    expect(labels([{ n: 5, m: 1 }, { n: 5, m: 1 }, { n: 5, m: 1 }])).toEqual(['THREE IN A BED']);
    expect(labels([T20, MISS])).toEqual([]);
  });
  it('pays for banking a big one off the bumper', () => {
    expect(labels([T20], 1)).toEqual(['BANK SHOT']);
    expect(labels([{ n: 20, m: 1 }], 2)).toEqual([]);
    expect(trickShots([BULL], 1).find((t) => t.label === 'BANK SHOT').trophy).toBe('bank');
  });
});

describe('balls', () => {
  it('all reach and can hit the board, and none match the house ball', () => {
    const house = JSON.stringify(statPips(BALLS[0]));
    for (const ball of BALLS) {
      let hits = 0;
      for (let p = 0; p <= 1; p += 0.02) if (new Throw({ x: 0, z: 1.4, angle: 0, power: p, spin: 0 }, { ball }).resolve().hit.m) hits++;
      expect(hits, ball.id).toBeGreaterThan(4);
      if (ball.id !== 'house') expect(JSON.stringify(statPips(ball))).not.toBe(house);
    }
  });

  it('only lets clean designs through', () => {
    expect(cleanBall({ id: 'nope', design: 'x' })).toEqual({ id: 'house', design: '' });
    expect(cleanBall({ id: 'disco', design: BLANK })).toEqual({ id: 'disco', design: '' });
    const d = '3'.repeat(256);
    expect(cleanBall({ id: 'moon', design: d })).toEqual({ id: 'moon', design: d });
    expect(cleanBall({ id: 'moon', design: '<'.repeat(256) }).design).toBe('');
  });
});

describe('magnet', () => {
  it('always scores, whatever the throw', () => {
    const mods = { noGutter: true, noMiss: true };
    for (const ball of [BALLS[0], BALLS[BALLS.length - 1]])
      for (const power of [0, 0.3, 0.6, 1])
        for (const angle of [-0.12, -0.05, 0, 0.05, 0.12])
          for (const x of [-0.4, 0, 0.4])
            for (const spin of [-1, 0, 1]) {
              const r = new Throw({ x, z: 2, angle, power, spin }, { ball, mods }).resolve();
              expect(r.hit.m, JSON.stringify({ power, angle, x, spin, miss: r.miss })).toBeGreaterThan(0);
            }
  });
  it('leaves a good throw alone', () => {
    const aim = { x: 0, z: 1.4, angle: 0, power: 0.5, spin: 0 };
    const a = new Throw(aim, {}).resolve();
    const b = new Throw(aim, { mods: { noGutter: true, noMiss: true } }).resolve();
    if (a.hit.m && Math.hypot(a.x, a.y) < 0.9) expect(b).toEqual(a);
  });
});
