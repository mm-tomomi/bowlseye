// Loot crate items. Powerups arm for the thrower's current throw; hazards land on
// every other player's next throw. Everything lives on the match object so it
// travels with it: g.pw = armed powerup id, g.hz[seat] = hazards waiting for that seat.
export const ITEMS = [
  { id: 'jump', icon: '🐸', name: 'HOP', kind: 'power' },
  { id: 'ghost', icon: '👻', name: 'GHOST', kind: 'power' },
  { id: 'safety', icon: '🧲', name: 'MAGNET', kind: 'power' },
  { id: 'drunk', icon: '🍺', name: 'TIPSY', kind: 'hazard' },
  { id: 'reverse', icon: '🙃', name: 'MIRROR', kind: 'hazard' },
  { id: 'crowd', icon: '🚧', name: 'RUSH HOUR', kind: 'hazard' },
];
export const ITEM = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const CRATE_PRICE = 75;
export const HOPS = 2;

const hz = (g) => (g.hz ||= g.players.map(() => []));

export function canUse(g, seat, id) {
  const it = ITEM[id];
  if (!it || g.over || seat !== g.turn) return false;
  if (it.kind === 'power') return !g.pw;
  return hz(g).some((list, i) => i !== seat && !list.includes(id));
}

export function useItem(g, seat, id) {
  if (!canUse(g, seat, id)) return false;
  if (ITEM[id].kind === 'power') g.pw = id;
  else hz(g).forEach((list, i) => i !== seat && !list.includes(id) && list.push(id));
  return true;
}

// What is in force for this seat's coming throw.
export function activeItems(g, seat = g.turn) {
  return [...(g.pw ? [g.pw] : []), ...hz(g)[seat]];
}

export function modsFor(g, seat = g.turn) {
  const on = activeItems(g, seat);
  const has = (id) => on.includes(id);
  return {
    density: has('crowd') ? 2 : 1,
    ghost: has('ghost'),
    jumps: has('jump') ? HOPS : 0,
    noGutter: has('safety'),
    noMiss: has('safety'),
    drunk: has('drunk'),
    reversed: has('reverse'),
  };
}

// The throw is over: its powerup and the thrower's hazards are used up.
export function spendItems(g, seat) {
  g.pw = null;
  hz(g)[seat] = [];
}

export const rollCrate = (rng = Math.random) => ITEMS[Math.floor(rng() * ITEMS.length)].id;
