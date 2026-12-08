import { leaders } from './shanghai.js';

// Each round has one target; miss it with all three and your score is halved.
const SEQ = [{ n: 15 }, { n: 16 }, { ring: 'D' }, { n: 17 }, { n: 18 }, { ring: 'T' }, { n: 19 }, { n: 20 }, { n: 25 }];
const match = (t, h) => h.m > 0 && (t.n ? h.n === t.n : h.n !== 25 && h.m === (t.ring === 'D' ? 2 : 3));

export default {
  id: 'halveit',
  name: 'HALVE-IT',
  options: [],
  title: () => 'HALVE-IT',
  rounds: SEQ.length,
  init(n) {
    return { score: Array(n).fill(0), hit: false };
  },
  turnStart(g) {
    g.data.hit = false;
  },
  throw(g, h) {
    if (!match(SEQ[g.round - 1], h)) return {};
    g.data.score[g.turn] += h.n * h.m;
    g.data.hit = true;
    return {};
  },
  turnEnd(g) {
    const d = g.data;
    if (d.hit || !d.score[g.turn]) return {};
    d.score[g.turn] = Math.ceil(d.score[g.turn] / 2);
    return { note: 'HALVED' };
  },
  roundStart(g) {
    return g.round > SEQ.length ? { win: leaders(g.data.score) } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.score[i] }));
  },
  targets: (g) => [SEQ[g.round - 1]],
  aim(g) {
    const t = SEQ[g.round - 1];
    if (t.n === 25) return { n: 25, ring: 'B' };
    return t.n ? { n: t.n, ring: 'T' } : { n: 20, ring: t.ring };
  },
};
