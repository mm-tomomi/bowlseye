const ROUNDS = 7;

export default {
  id: 'shanghai',
  name: 'SHANGHAI',
  options: [],
  title: () => 'SHANGHAI',
  rounds: ROUNDS,
  init(n) {
    return { score: Array(n).fill(0), seen: 0 };
  },
  turnStart(g) {
    g.data.seen = 0;
  },
  throw(g, h) {
    const d = g.data;
    if (!h.m || h.n !== g.round) return {};
    d.score[g.turn] += h.n * h.m;
    d.seen |= 1 << h.m;
    return d.seen === 14 ? { note: 'SHANGHAI', win: [g.turn] } : {};
  },
  roundStart(g) {
    return g.round > ROUNDS ? { win: leaders(g.data.score) } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.score[i] }));
  },
  targets: (g) => [{ n: g.round }],
  aim: (g) => ({ n: g.round, ring: 'T' }),
};

export function leaders(scores) {
  const best = Math.max(...scores);
  return scores.map((s, i) => (s === best ? i : -1)).filter((i) => i >= 0);
}
