export const NUMS = [20, 19, 18, 17, 16, 15, 25];

export default {
  id: 'cricket',
  name: 'CRICKET',
  options: [{ key: 'cutThroat', label: 'Cut-Throat', toggle: true, default: false }],
  title: (o) => (o.cutThroat ? 'CUT-THROAT' : 'CRICKET'),
  init(n) {
    return { marks: Array.from({ length: n }, () => Array(7).fill(0)), pts: Array(n).fill(0) };
  },
  throw(g, h) {
    const d = g.data;
    const p = g.turn;
    const i = NUMS.indexOf(h.n);
    if (i < 0 || !h.m) return {};
    const total = d.marks[p][i] + h.m;
    d.marks[p][i] = Math.min(3, total);
    const extra = total - 3;
    if (extra > 0) {
      const open = g.players.map((_, q) => q).filter((q) => q !== p && d.marks[q][i] < 3);
      if (open.length) {
        if (g.opts.cutThroat) open.forEach((q) => (d.pts[q] += extra * h.n));
        else d.pts[p] += extra * h.n;
      }
    }
    const closed = (q) => d.marks[q].every((m) => m >= 3);
    const better = (a, b) => (g.opts.cutThroat ? a <= b : a >= b);
    const all = g.players.map((_, q) => q);
    if (all.every(closed)) {
      const best = all.reduce((b, q) => (better(d.pts[q], b) ? d.pts[q] : b), d.pts[0]);
      return { win: all.filter((q) => d.pts[q] === best) };
    }
    const win = all.filter((q) => closed(q) && all.every((r) => r === q || better(d.pts[q], d.pts[r])));
    return win.length ? { win } : {};
  },
  view(g) {
    return g.players.map((_, i) => ({ main: g.data.pts[i], marks: g.data.marks[i] }));
  },
  columns: ['20', '19', '18', '17', '16', '15', 'B'],
  targets(g) {
    const d = g.data;
    return NUMS.filter((_, i) => g.players.some((__, q) => d.marks[q][i] < 3)).map((n) => ({ n }));
  },
  aim(g) {
    const d = g.data;
    const p = g.turn;
    const others = g.players.map((_, q) => q).filter((q) => q !== p);
    // close what is open, highest first; then score on numbers the others have left open
    for (let i = 0; i < 7; i++) if (d.marks[p][i] < 3) return NUMS[i] === 25 ? { n: 25, ring: 'B' } : { n: NUMS[i], ring: 'T' };
    for (let i = 0; i < 7; i++)
      if (others.some((q) => d.marks[q][i] < 3)) return NUMS[i] === 25 ? { n: 25, ring: 'B' } : { n: NUMS[i], ring: 'T' };
    return { n: 25, ring: 'B' };
  },
};
