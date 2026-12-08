import { openRoom, joinRoom } from './transport.js';
import { Throw } from '../core/physics.js';
import { applyThrow, fieldOf } from '../core/match.js';
import { ballById, cleanBall } from '../balls.js';
import { useItem, modsFor, spendItems } from '../core/items.js';
import { makeCourse } from '../core/course.js';

// The game talks to a session, never to the network directly.
//
//   control(seat)  who drives a seat from this browser: 'local' | 'cpu' | 'remote'
//   sendAim(aim)   the active player's live aim, so everyone else's camera sits behind their ball
//   sendThrow(aim) the final throw; physics is deterministic, so every client replays it
//   sendItem(id)   the active player used a crate item
//   sendJump(at)   the active player hopped the ball at sim time `at` during the roll
//
// The host's browser is the authority for an online room and must stay open. It keeps its
// own copy of the match and scores every throw the moment it arrives, without waiting for
// anyone's animation, then sends the throw on with a sequence number and the resulting
// match. Browsers that render slowly or sit in a background tab can never block or
// desync the room: they replay throws in order and skip ahead if they fall behind.
const PING_MS = 2000;
const DEAD_MS = 12000;
const AIM_MS = 60;
export const MAX_SEATS = 6;

export class LocalSession {
  constructor() {
    this.online = false;
    this.host = true;
  }
  control(i, player) {
    return player.cpu ? 'cpu' : 'local';
  }
  sendAim() {}
  sendThrow() {}
  sendItem() {}
  sendJump() {}
  close() {}
}

class Online {
  constructor() {
    this.online = true;
    this.onAim = this.onThrow = this.onItem = this.onSeat = this.onResync = this.onJump = null; // set by the game
    this.onLobby = this.onStart = this.onEnd = null; // set by the menus
    this._aimAt = 0;
  }
  control(i, player) {
    if (player.owner === this.me) return 'local';
    return this.host && player.cpu ? 'cpu' : 'remote';
  }
  sendAim(a) {
    const now = performance.now();
    if (now - this._aimAt < AIM_MS) return;
    this._aimAt = now;
    this._out({ t: 'aim', a });
  }
}

export class HostSession extends Online {
  static async create(lobby) {
    const s = new HostSession();
    s.lobby = lobby;
    s.room = await openRoom((l) => s._link(l));
    s.code = s.room.code;
    return s;
  }
  constructor() {
    super();
    this.host = true;
    this.me = 'p0';
    this.peers = new Map();
    this.n = 0;
    this.game = null; // the running Game, if any
    this.timer = setInterval(() => this._beat(), PING_MS);
    window.addEventListener('pagehide', () => this.close());
  }
  _link(l) {
    const id = 'p' + ++this.n;
    const peer = { id, l, seen: performance.now(), joined: false };
    l.onData = (m) => this._data(peer, m);
    l.onClose = () => this._drop(peer);
    this.peers.set(id, peer);
  }
  _data(peer, m) {
    peer.seen = performance.now();
    if (m.t === 'join' && !peer.joined) {
      if (this.game || this.lobby.players.length >= MAX_SEATS) {
        peer.l.send({ t: 'reject', why: this.game ? 'PLAYING' : 'FULL' });
        return;
      }
      peer.joined = true;
      this.lobby.players.push({ name: clean(m.name), cpu: null, owner: peer.id, ball: cleanBall(m.ball) });
      peer.l.send({ t: 'welcome', you: peer.id, code: this.code });
      this.pushLobby();
    } else if (m.t === 'bye') this._drop(peer);
    else if (m.t === 'aim' && this.auth) {
      if (this.auth.over || this.auth.players[this.auth.turn].owner !== peer.id) return;
      this._all(m, peer.id);
      this.onAim?.(m.a);
    } else if (m.t === 'item' && this.auth) {
      if (this.auth.players[this.auth.turn].owner === peer.id) this._item(m.id, peer.id);
    } else if (m.t === 'jump' && this.auth) this._jump(m.at, m.seq, peer.id);
    else if (m.t === 'throw' && this.auth) {
      // a throw that does not fit the match as the host has it: put that player back in step
      if (m.seq !== this.seq + 1 || !this._submit(m.a, peer.id)) peer.l.send({ t: 'resync', g: this.auth, seq: this.seq });
    }
  }
  // Score a throw on the host's copy of the match and pass it to everyone.
  _submit(a, from) {
    const g = this.auth;
    if (!g || g.over) return false;
    const p = g.players[g.turn];
    if (from ? p.owner !== from : p.owner !== this.me && !p.cpu) return false;
    // kept so the throw can be scored again if the ball is hopped while it rolls
    this.last = { a, from, before: clone(g), env: { ...this.env, ball: ballById(p.ball?.id), mods: modsFor(g), ...fieldOf(g) }, jumps: [] };
    this.seq++;
    const state = this._score(g);
    this._all({ t: 'throw', a, seq: this.seq, g: state });
    this.onThrow?.(a, this.seq, state);
    return true;
  }
  _score(g) {
    const { a, env, jumps } = this.last;
    const seat = g.turn;
    applyThrow(g, new Throw({ ...a, jumps }, env).resolve().hit);
    spendItems(g, seat);
    return clone(g);
  }
  // A hop changes where the ball ends up, so the last throw is scored again with it.
  _jump(at, seq, from) {
    const l = this.last;
    if (!l || seq !== this.seq || l.from !== from || l.jumps.length >= (l.env.mods.jumps || 0)) return;
    l.jumps.push(at);
    const g = clone(l.before);
    this.auth.players.forEach((p, i) => (g.players[i] = p)); // seats may have changed hands since
    this.auth = g;
    const state = this._score(g);
    this._all({ t: 'jump', at, seq, g: state });
    this.onJump?.(at, seq, state);
  }
  sendJump(at, seq) {
    this._jump(at, seq, null);
  }
  sendThrow(a) {
    this._submit(a, null);
  }
  // A crate item goes on the host's copy first, then out to everyone else.
  _item(id, from) {
    if (!useItem(this.auth, this.auth.turn, id)) return;
    this._all({ t: 'item', id, seq: this.seq }, from);
    if (from) this.onItem?.(id, this.seq);
  }
  sendItem(id) {
    if (this.auth) this._item(id, null);
  }
  _drop(peer) {
    if (!this.peers.delete(peer.id)) return;
    peer.l.close();
    if (!peer.joined) return;
    if (this.auth && !this.auth.over) {
      // mid-match: a CPU takes the seat
      this.auth.players.forEach((p, i) => {
        if (p.owner !== peer.id) return;
        p.owner = null;
        p.cpu = 'medium';
        this._all({ t: 'seat', i, player: p });
        this.onSeat?.(i, { ...p });
      });
      this.lobby.players = this.lobby.players.filter((p) => p.owner !== peer.id);
    } else {
      this.lobby.players = this.lobby.players.filter((p) => p.owner !== peer.id);
      this.pushLobby();
    }
  }
  _beat() {
    const now = performance.now();
    for (const p of [...this.peers.values()]) {
      if (now - p.seen > DEAD_MS) this._drop(p);
      else p.l.send({ t: 'ping' });
    }
  }
  _all(m, except) {
    this.peers.forEach((p) => p.joined && p.id !== except && p.l.send(m));
  }
  _out(m) {
    this._all(m);
  }
  pushLobby() {
    this._all({ t: 'lobby', lobby: this.lobby });
    this.onLobby?.(this.lobby);
  }
  // game is created by the caller from the lobby, then shared
  started(game, setup) {
    this.game = game;
    this.auth = clone(game.g);
    this.seq = 0;
    this.env = { bumpers: setup.bumpers, course: makeCourse(setup.course, setup.seed) };
    this.last = null;
    this._all({ t: 'start', setup, g: this.auth });
  }
  toLobby() {
    this.game = this.auth = null;
    this.pushLobby();
  }
  close() {
    clearInterval(this.timer);
    this._all({ t: 'end' });
    this.room?.close();
  }
}

export class ClientSession extends Online {
  static async create(code, name, ball) {
    const s = new ClientSession();
    s.l = await joinRoom(code);
    s.code = code;
    s.seen = performance.now();
    return new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('timeout')), 8000);
      s.l.onClose = () => s._ended();
      s.l.onData = (m) => {
        s.seen = performance.now();
        if (m.t === 'welcome') {
          clearTimeout(timer);
          s.me = m.you;
          s.l.onData = (d) => s._data(d);
          res(s);
        } else if (m.t === 'reject') {
          clearTimeout(timer);
          s.l.close();
          rej(new Error(m.why));
        }
      };
      s.l.send({ t: 'join', name, ball });
    });
  }
  constructor() {
    super();
    this.host = false;
    this.timer = setInterval(() => {
      if (performance.now() - this.seen > DEAD_MS) this._ended();
      else this.l.send({ t: 'ping' });
    }, PING_MS);
    window.addEventListener('pagehide', () => this.close());
  }
  _data(m) {
    this.seen = performance.now();
    if (m.t === 'lobby') {
      this.lobby = m.lobby;
      this.onLobby?.(m.lobby);
    } else if (m.t === 'start') this.onStart?.(m.setup, m.g);
    else if (m.t === 'aim') this.onAim?.(m.a);
    else if (m.t === 'throw') this.onThrow?.(m.a, m.seq, m.g);
    else if (m.t === 'item') this.onItem?.(m.id, m.seq);
    else if (m.t === 'resync') this.onResync?.(m.g, m.seq);
    else if (m.t === 'jump') this.onJump?.(m.at, m.seq, m.g);
    else if (m.t === 'seat') this.onSeat?.(m.i, m.player);
    else if (m.t === 'end') this._ended();
  }
  _ended() {
    if (this.dead) return;
    this.dead = true;
    clearInterval(this.timer);
    this.l.close();
    this.onEnd?.();
  }
  _out(m) {
    this.l.send(m);
  }
  sendThrow(a, seq) {
    this._out({ t: 'throw', a, seq });
  }
  sendJump(at, seq) {
    this._out({ t: 'jump', at, seq });
  }
  sendItem(id) {
    this._out({ t: 'item', id });
  }
  close() {
    if (this.dead) return;
    this.dead = true;
    clearInterval(this.timer);
    this.l.send({ t: 'bye' });
    this.l.close();
  }
}

const clone = (o) => JSON.parse(JSON.stringify(o));
const clean = (s) => String(s || 'PLAYER').toUpperCase().slice(0, 10);
