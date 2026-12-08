import { describe, it, expect } from 'vitest';
import { createGame, applyThrow } from '../src/core/match.js';
import { hitAt, targetPoint } from '../src/core/board.js';
import { BOARD } from '../src/config.js';

const P = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + i }));
const S = (n) => ({ n, m: 1 });
const D = (n) => ({ n, m: 2 });
const T = (n) => ({ n, m: 3 });
const MISS = { n: 0, m: 0 };
const BULL = { n: 25, m: 2 };
const play = (g, ...hits) => hits.map((h) => applyThrow(g, h)).pop();

describe('board', () => {
  it('maps every segment centre back to itself', () => {
    for (const n of BOARD.order)
      for (const [ring, m] of [['S', 1], ['D', 2], ['T', 3]]) {
        const p = targetPoint(n, ring);
        expect(hitAt(p.x, p.y)).toEqual({ n, m });
      }
    expect(hitAt(0, 0)).toEqual({ n: 25, m: 2 });
    expect(hitAt(0, BOARD.radius * 0.1)).toEqual({ n: 25, m: 1 });
    expect(hitAt(0, BOARD.radius * 1.01).m).toBe(0);
    expect(hitAt(0, 0.5).n).toBe(20);
    expect(hitAt(0.5, 0).n).toBe(6);
    expect(hitAt(0, -0.5).n).toBe(3);
    expect(hitAt(-0.5, 0).n).toBe(11);
  });
});

describe('x01', () => {
  it('counts down, rotates turns and needs a double to finish', () => {
    const g = createGame('x01', { start: 301 }, P(2));
    play(g, T(20), T(20), T(20));
    expect(g.data.score[0]).toBe(121);
    expect(g.turn).toBe(1);
    play(g, MISS, MISS, MISS);
    play(g, T(20), S(1), MISS); // 60
    play(g, MISS, MISS, MISS);
    const r = play(g, S(20), D(20));
    expect(r.over).toBe(true);
    expect(g.winners).toEqual([0]);
  });
  it('busts on overshoot, on 1 left, and on a non-double finish', () => {
    const g = createGame('x01', { start: 301 }, P(1));
    play(g, T(20), T(20), T(20), T(20), S(1), MISS); // 301-240-1 = 60
    expect(g.data.score[0]).toBe(60);
    expect(play(g, S(20), T(20)).note).toBe('BUST');
    expect(g.data.score[0]).toBe(60);
    expect(g.dart).toBe(0);
    expect(play(g, T(19), S(2)).note).toBe('BUST'); // leaves 1
    expect(play(g, S(20), S(20), S(20)).note).toBe('BUST'); // 0 without a double
    expect(g.data.score[0]).toBe(60);
    expect(play(g, S(10), BULL).over).toBe(true); // bullseye counts as a double
  });
  it('straight out and double in', () => {
    const g = createGame('x01', { start: 301, doubleOut: false, doubleIn: true }, P(1));
    play(g, T(20), S(20), D(10));
    expect(g.data.score[0]).toBe(281);
    play(g, T(20), T(20), T(20), T(20), S(20), S(1)); // 281-200-1 = 80
    expect(play(g, T(20), S(20)).over).toBe(true);
  });
});

describe('cricket', () => {
  it('closes numbers, scores on open ones, and wins when closed and ahead', () => {
    const g = createGame('cricket', {}, P(2));
    play(g, T(20), T(20), S(20)); // closed + 80
    expect(g.data.pts[0]).toBe(80);
    play(g, T(20), S(20), MISS); // P1 closes 20, extra mark scores nothing
    expect(g.data.pts[1]).toBe(0);
    play(g, S(20), T(19), T(18)); // 20 is dead now
    expect(g.data.pts[0]).toBe(80);
    play(g, MISS, MISS, MISS);
    play(g, T(17), T(16), T(15));
    play(g, MISS, MISS, MISS);
    const r = play(g, { n: 25, m: 1 }, BULL);
    expect(r.over).toBe(true);
    expect(g.winners).toEqual([0]);
  });
  it('does not win while behind on points', () => {
    const g = createGame('cricket', {}, P(2));
    play(g, MISS, MISS, MISS);
    play(g, T(20), T(20), MISS); // P1: 60
    play(g, T(20), T(19), T(18));
    play(g, MISS, MISS, MISS);
    play(g, T(17), T(16), T(15));
    play(g, MISS, MISS, MISS);
    const r = play(g, BULL, { n: 25, m: 1 }, MISS);
    expect(r.over).toBe(false);
  });
  it('cut-throat gives points to opponents and lowest wins', () => {
    const g = createGame('cricket', { cutThroat: true }, P(3));
    play(g, T(20), T(20), MISS);
    expect(g.data.pts).toEqual([0, 60, 60]);
  });
});

describe('around the clock', () => {
  it('advances only on the current number', () => {
    const g = createGame('clock', {}, P(1));
    play(g, S(1), S(3), D(2));
    expect(g.data.at[0]).toBe(3);
    let r;
    for (let n = 3; n <= 20; n++) r = play(g, T(n));
    expect(r.over).toBe(true);
  });
});

describe('shanghai', () => {
  it('scores the round number and ends after seven rounds', () => {
    const g = createGame('shanghai', {}, P(2));
    play(g, S(1), D(1), S(5));
    expect(g.data.score[0]).toBe(3);
    play(g, MISS, MISS, MISS);
    expect(g.round).toBe(2);
    let r;
    for (let i = 0; i < 12; i++) r = play(g, MISS, MISS, MISS);
    expect(r.over).toBe(true);
    expect(g.winners).toEqual([0]);
  });
  it('wins instantly on a shanghai', () => {
    const g = createGame('shanghai', {}, P(2));
    const r = play(g, T(1), S(1), D(1));
    expect(r.note).toBe('SHANGHAI');
    expect(g.winners).toEqual([0]);
  });
});

describe('killer', () => {
  it('needs your own number first, then takes lives until one is left', () => {
    const g = createGame('killer', {}, P(3), () => 0.5);
    const [a, b, c] = g.data.num;
    play(g, S(b), S(a), T(b)); // not a killer yet; becomes one; kills P1
    expect(g.data.killer[0]).toBe(true);
    expect(g.data.lives[1]).toBe(0);
    expect(g.turn).toBe(2); // P1 is skipped
    play(g, S(c), S(c), MISS); // becomes killer, then loses a life to itself
    expect(g.data.lives[2]).toBe(2);
    const r = play(g, D(c));
    expect(r.over).toBe(true);
    expect(g.winners).toEqual([0]);
  });
});

describe('halve-it', () => {
  it('halves on a blank turn and scores targets', () => {
    const g = createGame('halveit', {}, P(1));
    play(g, T(15), S(15), S(20)); // 60
    expect(g.data.score[0]).toBe(60);
    expect(play(g, S(15), MISS, MISS).note).toBe('HALVED'); // round 2 wants 16
    expect(g.data.score[0]).toBe(30);
    play(g, D(4), S(4), BULL); // any double
    expect(g.data.score[0]).toBe(38);
    play(g, S(17), MISS, MISS);
    play(g, S(18), MISS, MISS);
    play(g, T(1), MISS, MISS);
    play(g, S(19), MISS, MISS);
    play(g, S(20), MISS, MISS);
    const r = play(g, BULL, MISS, MISS);
    expect(r.over).toBe(true);
    expect(g.data.score[0]).toBe(38 + 17 + 18 + 3 + 19 + 20 + 50);
  });
});

describe('baseball', () => {
  it('plays nine innings then extra innings on a tie', () => {
    const g = createGame('baseball', {}, P(2));
    play(g, T(1), D(1), S(1));
    expect(g.data.runs[0]).toBe(6);
    play(g, T(1), T(1), MISS);
    let r;
    for (let i = 0; i < 16; i++) r = play(g, MISS, MISS, MISS);
    expect(r.over).toBe(false);
    expect(g.round).toBe(10);
    play(g, S(10), MISS, MISS);
    r = play(g, MISS, MISS, MISS);
    expect(r.over).toBe(true);
    expect(g.winners).toEqual([0]);
  });
});

import { parseYouTube } from '../src/audio/youtube.js';
describe('youtube links', () => {
  it('reads videos, short links and playlists, and rejects other sites', () => {
    expect(parseYouTube('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ video: 'dQw4w9WgXcQ', list: null });
    expect(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=3').video).toBe('dQw4w9WgXcQ');
    expect(parseYouTube('https://music.youtube.com/playlist?list=PL123abc')).toEqual({ video: null, list: 'PL123abc' });
    expect(parseYouTube('https://www.youtube.com/shorts/abcdef12345').video).toBe('abcdef12345');
    expect(parseYouTube('https://example.com/watch?v=dQw4w9WgXcQ')).toBe(null);
    expect(parseYouTube('nonsense')).toBe(null);
  });
});
