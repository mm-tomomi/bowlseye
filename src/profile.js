import { store } from './store.js';
import { BALLS, ballById, cleanBall } from './balls.js';
import { ITEM, CRATE_PRICE, rollCrate } from './core/items.js';
import { TROPHIES, earnedTrophies } from './rewards.js';

// The player's saved account: coins, balls, designs, crate items, trophies.
// Always read through the store so other writers of profile.coins stay in step.
const blank = { owned: ['house'], ball: 'house', designs: {}, items: {}, trophies: [], stats: { wins: 0, matches: 0, crates: 0, designs: 0, modes: [] } };

const get = () => {
  const p = store.get('profile');
  return { ...blank, ...p, coins: Math.max(0, p.coins | 0), stats: { ...blank.stats, ...p.stats } };
};
const save = (p) => {
  store.set('profile', p);
  profile.onChange?.(p);
};

export const profile = {
  onChange: null,
  onTrophy: null, // (trophy) => {} when one is earned
  get,
  get coins() {
    return get().coins;
  },
  add(n) {
    const p = get();
    save({ ...p, coins: Math.max(0, p.coins + Math.round(n)) });
  },
  count: (id) => get().items[id] | 0,
  owns: (id) => get().owned.includes(id),
  // the ball this browser's seats bring to a match
  myBall() {
    const p = get();
    return cleanBall({ id: p.ball, design: p.designs[p.ball] });
  },
  design: (id) => get().designs[id] || '',
  buy(id) {
    const p = get();
    const b = ballById(id);
    if (p.owned.includes(id) || p.coins < b.price) return false;
    save({ ...p, coins: p.coins - b.price, owned: [...p.owned, id], ball: id });
    this.check();
    return true;
  },
  equip(id) {
    const p = get();
    if (p.owned.includes(id)) save({ ...p, ball: id });
  },
  setDesign(id, design) {
    const p = get();
    const d = cleanBall({ id, design }).design;
    save({ ...p, designs: { ...p.designs, [id]: d }, stats: { ...p.stats, designs: p.stats.designs + (d ? 1 : 0) } });
    this.check();
  },
  // returns the item id, or null if the crate can't be afforded
  openCrate(rng) {
    const p = get();
    if (p.coins < CRATE_PRICE) return null;
    const id = rollCrate(rng);
    save({ ...p, coins: p.coins - CRATE_PRICE, items: { ...p.items, [id]: (p.items[id] | 0) + 1 }, stats: { ...p.stats, crates: p.stats.crates + 1 } });
    this.check();
    return id;
  },
  take(id) {
    const p = get();
    if (!ITEM[id] || !(p.items[id] > 0)) return false;
    save({ ...p, items: { ...p.items, [id]: p.items[id] - 1 } });
    return true;
  },
  matchDone(modeId, won) {
    const p = get();
    const s = p.stats;
    save({ ...p, stats: { ...s, matches: s.matches + 1, wins: s.wins + (won ? 1 : 0), modes: s.modes.includes(modeId) ? s.modes : [...s.modes, modeId] } });
    return this.check();
  },
  // Hand out a trophy once. Returns its coins (0 if already held).
  trophy(id) {
    const p = get();
    const t = TROPHIES.find((x) => x.id === id);
    if (!t || p.trophies.includes(id)) return 0;
    save({ ...p, trophies: [...p.trophies, id], coins: p.coins + t.coins });
    this.onTrophy?.(t);
    return t.coins;
  },
  check() {
    return earnedTrophies(get()).reduce((sum, id) => sum + this.trophy(id), 0);
  },
};

// Give every seat its ball before a match starts: this browser's humans bring the
// equipped ball, CPUs grab something off the rack, remote players keep what they sent.
export function dressSeats(players, mine, rng = Math.random) {
  for (const p of players) {
    if (p.cpu) p.ball = p.ball || { id: BALLS[Math.floor(rng() * BALLS.length)].id, design: '' };
    else if (mine(p)) p.ball = profile.myBall();
    else p.ball = cleanBall(p.ball);
  }
}
