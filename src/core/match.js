import { MODES, defaultOptions } from './rules/index.js';

export const THROWS_PER_TURN = 3;

// The whole match is one plain, serialisable object so it can be sent over the wire
// and replayed anywhere. Rules never touch rendering.
export function createGame(modeId, opts, players, rng = Math.random) {
  const mode = MODES[modeId];
  const o = { ...defaultOptions(mode), ...opts };
  const g = {
    modeId,
    opts: o,
    players: players.map((p) => ({ ...p })),
    turn: 0,
    dart: 0,
    round: 1,
    hits: [],
    over: false,
    winners: [],
    data: mode.init(players.length, o, rng),
  };
  mode.turnStart?.(g);
  return g;
}

// Apply one throw. Returns { note, turnEnded, over }.
export function applyThrow(g, hit) {
  if (g.over) return { over: true };
  const mode = MODES[g.modeId];
  const r = mode.throw(g, hit) || {};
  g.hits.push(hit);
  g.dart++;
  let note = r.note;
  if (r.win) return finish(g, r.win, note);
  if (!r.endTurn && g.dart < (mode.throws || THROWS_PER_TURN)) return { note, turnEnded: false, over: false };

  const e = mode.turnEnd?.(g) || {};
  note = note || e.note;
  if (e.win) return finish(g, e.win, note);

  const n = g.players.length;
  let next = g.turn;
  for (let i = 0; i < n; i++) {
    next = (next + 1) % n;
    if (next === 0) g.round++;
    if (!mode.out?.(g, next)) break;
  }
  g.turn = next;
  g.dart = 0;
  g.hits = [];
  const s = mode.roundStart?.(g) || {};
  note = note || s.note;
  if (s.win) return finish(g, s.win, note);
  mode.turnStart?.(g);
  return { note, turnEnded: true, over: false };
}

function finish(g, winners, note) {
  g.over = true;
  g.winners = winners;
  return { note, turnEnded: true, over: true };
}

export const modeOf = (g) => MODES[g.modeId];

// What the mode adds to a throw's physics environment (see Throw): nothing for the dart games.
export const fieldOf = (g) => modeOf(g).field?.(g) || {};
