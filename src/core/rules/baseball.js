import { leaders } from './shanghai.js';

export default {
  id: 'baseball',
  name: 'BASEBALL',
  options: [],
  title: () => 'BASEBALL',
  rounds: 9,
  init(n) {
    return { runs: Array(n).fill(0) };
  },
  throw(g, h) {
    if (h.m && h.n === g.round) g.data.runs[g.turn] += h.m;
    return {};
  },
  roundStart(g) {
    if (g.round <= 9) return {};
    const top = leaders(g.data.runs);
    // tied after nine: extra innings on the next number up
    return top.length === 1 || g.round > 20 ? { win: top } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.runs[i] }));
  },
  targets: (g) => [{ n: g.round }],
  aim: (g) => ({ n: g.round, ring: 'T' }),
};
