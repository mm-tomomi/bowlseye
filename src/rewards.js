import { MODE_LIST } from './core/rules/index.js';
import { BALLS } from './balls.js';

// Coins for the shop. Nothing here touches the match score.
export const FINISH = 25;
export const WIN = 50;

export const TROPHIES = [
  { id: 'win', icon: '🏆', name: 'WINNER', coins: 100 },
  { id: 'hat', icon: '🎩', name: 'HAT TRICK', coins: 150 },
  { id: 'ton80', icon: '💯', name: 'TON 80', coins: 200 },
  { id: 'bank', icon: '🏦', name: 'BANK JOB', coins: 100 },
  { id: 'regular', icon: '🍻', name: 'REGULAR', coins: 250 },
  { id: 'tour', icon: '🎯', name: 'FULL CARD', coins: 200 },
  { id: 'gambler', icon: '🎰', name: 'GAMBLER', coins: 100 },
  { id: 'artist', icon: '🎨', name: 'PICASSO', coins: 50 },
  { id: 'hog', icon: '🎳', name: 'BALL HOG', coins: 300 },
];

const same = (a, b) => a.n === b.n && a.m === b.m;

// Trick shots for the throw just made. hits = this turn's throws so far, newest last;
// bumps = bumper bounces on this throw. Returns [{ label, coins, trophy? }].
export function trickShots(hits, bumps = 0) {
  const out = [];
  const h = hits[hits.length - 1];
  if (!h?.m) return out;
  const bull = h.n === 25 && h.m === 2;
  const three = hits.length === 3 && hits.every((x) => x.m);
  if (three && hits.every((x) => x.n === 25)) out.push({ label: 'HAT TRICK', coins: 75, trophy: 'hat' });
  else if (three && hits.every((x) => x.n === 20 && x.m === 3)) out.push({ label: 'TON 80', coins: 100, trophy: 'ton80' });
  else if (three && same(hits[0], hits[1]) && same(hits[1], hits[2])) out.push({ label: 'THREE IN A BED', coins: 40 });
  else if (bull) out.push({ label: 'BULLSEYE', coins: 10 });
  if (bumps && (bull || h.m === 3)) out.push({ label: 'BANK SHOT', coins: 15, trophy: bull ? 'bank' : undefined });
  return out;
}

// Trophies that follow from the saved counters.
export function earnedTrophies(p) {
  const s = p.stats;
  const got = [];
  if (s.wins >= 1) got.push('win');
  if (s.wins >= 10) got.push('regular');
  if (MODE_LIST.every((m) => m.side || s.modes.includes(m.id))) got.push('tour');
  if (s.crates >= 10) got.push('gambler');
  if (s.designs >= 1) got.push('artist');
  if (BALLS.every((b) => p.owned.includes(b.id))) got.push('hog');
  return got;
}
