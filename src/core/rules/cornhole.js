import { CORN } from '../../config.js';
import { ON, HOLE, OFF, bagPoints } from '../corn.js';

export const BAGS = 4; // balls each per inning

// Cornhole on the goo board. Players take turns one ball at a time until everyone has thrown
// four. Then the inning is counted: 3 for a ball in the hole, 1 for a ball still on the board,
// and only the best player scores, by their lead over the next best (cancellation scoring).
// Balls stay on the board all inning, so they can be knocked in, along or off.
export default {
  id: 'cornhole',
  name: 'CORNHOLE',
  side: true, // not one of the dart games
  target: 'cornhole',
  minPlayers: 2,
  throws: 1,
  options: [{ key: 'to', label: 'To', choices: [11, 21], default: 21 }],
  title: (o) => `CORNHOLE · ${o.to}`,
  init(n) {
    return { score: Array(n).fill(0), bags: [] };
  },
  field: (g) => ({ target: 'cornhole', bags: g.data.bags, seat: g.turn }),
  throw(g, h) {
    // physics hands back every ball's place; without it (tests) just add this one
    g.data.bags = h.bags || [...g.data.bags, { p: g.turn, x: 0, s: 0, st: h.n === 3 ? HOLE : h.n ? ON : OFF }];
    return {};
  },
  // runs as each turn begins: after the last ball of an inning, count it
  roundStart(g) {
    const d = g.data;
    if (g.turn !== 0 || (g.round - 1) % BAGS) return {};
    const pts = bagPoints(d.bags, g.players.length);
    const order = pts.map((_, i) => i).sort((a, b) => pts[b] - pts[a]);
    const [top, next] = order;
    const gain = pts[top] - pts[next];
    d.bags = [];
    if (!gain) return { note: 'WASH' };
    d.score[top] += gain;
    const note = `${g.players[top].name} +${gain}`;
    return d.score[top] >= g.opts.to ? { note, win: [top] } : { note };
  },
  pips: (g) => ({ used: (g.round - 1) % BAGS, total: BAGS }),
  view(g) {
    const pts = bagPoints(g.data.bags, g.players.length);
    return g.players.map((_, i) => ({ main: g.data.score[i], sub: pts[i] ? `+${pts[i]}` : '' }));
  },
  label: (h, miss) => (h.n === 3 ? 'IN THE HOLE' : h.n ? 'ON THE BOARD' : miss === 'off' ? 'SLID OFF' : null),
  tricks(h, bumps) {
    if (h.n !== 3) return [];
    return [{ label: 'CORNHOLE', coins: 10 }, ...(bumps ? [{ label: 'BANK SHOT', coins: 15 }] : [])];
  },
  targets: () => [],
  // land just short of the hole and let the goo carry the ball in
  // (`loose` widens the CPU's scatter: the hole is a far bigger target than a treble)
  aim: () => ({ point: { x: 0, y: CORN.holeS - 0.12 }, loose: 1.7 }),
};
