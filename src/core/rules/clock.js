export default {
  id: 'clock',
  name: 'AROUND THE CLOCK',
  options: [],
  title: () => 'AROUND THE CLOCK',
  init(n) {
    return { at: Array(n).fill(1) };
  },
  throw(g, h) {
    const d = g.data;
    const p = g.turn;
    if (!h.m || h.n !== d.at[p]) return {};
    d.at[p]++;
    return d.at[p] > 20 ? { win: [p] } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.at[i] > 20 ? '✓' : g.data.at[i] }));
  },
  targets: (g) => [{ n: g.data.at[g.turn] }],
  aim: (g) => ({ n: g.data.at[g.turn], ring: 'S' }),
};
