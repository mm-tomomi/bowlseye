const FINISH = [32, 40, 36, 24, 16, 20, 8, 12, 4, 28, 2];

export default {
  id: 'x01',
  name: 'X01',
  options: [
    { key: 'start', label: 'Start', choices: [301, 501, 701], default: 301 },
    { key: 'doubleIn', label: 'Double In', toggle: true, default: false },
    { key: 'doubleOut', label: 'Double Out', toggle: true, default: true },
  ],
  title: (o) => String(o.start),
  init(n, o) {
    return { score: Array(n).fill(o.start), in: Array(n).fill(!o.doubleIn), ts: o.start, ti: !o.doubleIn };
  },
  turnStart(g) {
    g.data.ts = g.data.score[g.turn];
    g.data.ti = g.data.in[g.turn];
  },
  throw(g, h) {
    const d = g.data;
    const p = g.turn;
    const dbl = h.m === 2;
    if (!d.in[p]) {
      if (!dbl) return {};
      d.in[p] = true;
    }
    const rem = d.score[p] - h.n * h.m;
    if (rem < 0 || (g.opts.doubleOut && (rem === 1 || (rem === 0 && !dbl)))) {
      d.score[p] = d.ts;
      d.in[p] = d.ti;
      return { note: 'BUST', endTurn: true };
    }
    d.score[p] = rem;
    return rem === 0 ? { win: [p] } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.score[i], sub: g.data.in[i] ? '' : 'DOUBLE IN' }));
  },
  targets: () => [],
  aim(g) {
    const d = g.data;
    const rem = d.score[g.turn];
    if (!d.in[g.turn]) return { n: 20, ring: 'D' };
    if (g.opts.doubleOut) {
      if (rem === 50) return { n: 25, ring: 'B' };
      if (rem <= 40 && rem % 2 === 0) return { n: rem / 2, ring: 'D' };
      for (const f of FINISH) {
        const k = rem - f;
        if (k >= 1 && k <= 20) return { n: k, ring: 'S' };
      }
      if (rem <= 100) {
        for (const f of FINISH) {
          const k = (rem - f) / 3;
          if (Number.isInteger(k) && k >= 1 && k <= 20) return { n: k, ring: 'T' };
        }
      }
      return rem - 60 >= 2 ? { n: 20, ring: 'T' } : { n: 1, ring: 'S' };
    }
    if (rem <= 20) return { n: rem, ring: 'S' };
    if (rem === 50) return { n: 25, ring: 'B' };
    if (rem <= 40 && rem % 2 === 0) return { n: rem / 2, ring: 'D' };
    if (rem <= 60 && rem % 3 === 0) return { n: rem / 3, ring: 'T' };
    if (rem >= 60) return { n: 20, ring: 'T' };
    return { n: Math.min(20, rem - 20), ring: 'S' };
  },
};
