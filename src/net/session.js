import { openRoom, joinRoom } from './transport.js';
import { cleanBall } from '../balls.js';

// The game talks to a session, never to the network directly.
//
//   control(seat)  who drives a seat from this browser: 'local' | 'cpu' | 'remote'
//   sendAim(aim)   the active player's live aim, so everyone else's camera sits behind their ball
//   sendThrow(aim) the final throw; physics is deterministic, so every client replays it
//   sendItem(id)   the active player used a crate item
//   sendState(g)   the host's copy of the match, which clients adopt after each throw
//
// The host's browser is the authority for an online room and must stay open.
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
  sendState() {}
  close() {}
}

class Online {
  constructor() {
    this.online = true;
    this.onAim = this.onThrow = this.onItem = this.onState = this.onSeat = null; // set by the game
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
  sendThrow(a) {
    this._out({ t: 'throw', a });
  }
  sendItem(id) {
    this._out({ t: 'item', id });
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
    else if ((m.t === 'aim' || m.t === 'throw' || m.t === 'item') && this.game) {
      const g = this.game.g;
      if (g.over || g.players[g.turn].owner !== peer.id) return;
      this._all(m, peer.id);
      if (m.t === 'aim') this.onAim?.(m.a);
      else if (m.t === 'item') this.onItem?.(m.id);
      else this.onThrow?.(m.a);
    }
  }
  _drop(peer) {
    if (!this.peers.delete(peer.id)) return;
    peer.l.close();
    if (!peer.joined) return;
    if (this.game && !this.game.g.over) {
      // mid-match: a CPU takes the seat
      this.game.g.players.forEach((p, i) => {
        if (p.owner !== peer.id) return;
        p.owner = null;
        p.cpu = 'medium';
        this._all({ t: 'seat', i, player: p });
        this.onSeat?.(i, p);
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
    this._all({ t: 'start', setup, g: game.g });
  }
  toLobby() {
    this.game = null;
    this.pushLobby();
  }
  sendState(g, seq) {
    this._all({ t: 'state', g, seq });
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
    else if (m.t === 'throw') this.onThrow?.(m.a);
    else if (m.t === 'item') this.onItem?.(m.id);
    else if (m.t === 'state') this.onState?.(m.g, m.seq);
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
  sendState() {}
  close() {
    if (this.dead) return;
    this.dead = true;
    clearInterval(this.timer);
    this.l.send({ t: 'bye' });
    this.l.close();
  }
}

const clean = (s) => String(s || 'PLAYER').toUpperCase().slice(0, 10);
