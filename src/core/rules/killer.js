export default {
  id: 'killer',
  name: 'KILLER',
  minPlayers: 2,
  options: [{ key: 'doubles', label: 'Doubles Only', toggle: true, default: false }],
  title: () => 'KILLER',
  init(n, o, rng) {
    const pool = Array.from({ length: 20 }, (_, i) => i + 1);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return { num: pool.slice(0, n), lives: Array(n).fill(3), killer: Array(n).fill(false) };
  },
  throw(g, h) {
    const d = g.data;
    const p = g.turn;
    const q = d.num.indexOf(h.n);
    if (!h.m || q < 0 || d.lives[q] <= 0) return {};
    if (g.opts.doubles && h.m !== 2) return {};
    const amt = g.opts.doubles ? 1 : h.m;
    let note;
    if (q === p && !d.killer[p]) {
      d.killer[p] = true;
      note = 'KILLER';
    } else if (d.killer[p]) {
      d.lives[q] = Math.max(0, d.lives[q] - amt);
      if (!d.lives[q]) note = q === p ? 'OOPS' : 'KILLED';
    } else return {};
    const alive = g.players.map((_, i) => i).filter((i) => d.lives[i] > 0);
    if (alive.length === 1) return { note, win: alive };
    return { note, endTurn: d.lives[p] <= 0 };
  },
  out: (g, i) => g.data.lives[i] <= 0,
  view(g) {
    const d = g.data;
    return g.players.map((_, i) => ({
      main: d.num[i],
      sub: '♥'.repeat(d.lives[i]),
      tag: d.killer[i] ? 'K' : '',
      out: d.lives[i] <= 0,
    }));
  },
  targets(g) {
    const d = g.data;
    const p = g.turn;
    if (!d.killer[p]) return [{ n: d.num[p] }];
    return d.num.filter((_, i) => i !== p && d.lives[i] > 0).map((n) => ({ n }));
  },
  aim(g) {
    const d = g.data;
    const p = g.turn;
    const ring = g.opts.doubles ? 'D' : 'S';
    if (!d.killer[p]) return { n: d.num[p], ring };
    let best = -1;
    d.lives.forEach((l, i) => {
      if (i !== p && l > 0 && (best < 0 || l > d.lives[best])) best = i;
    });
    return { n: d.num[best], ring: g.opts.doubles ? 'D' : 'T' };
  },
};
