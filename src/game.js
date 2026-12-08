import { DEFAULT_BALL } from './config.js';
import { ballById, cleanBall } from './balls.js';
import { ITEM, ITEMS, canUse, useItem, activeItems, modsFor, spendItems } from './core/items.js';
import { trickShots, FINISH, WIN } from './rewards.js';
import { profile } from './profile.js';
import { Throw } from './core/physics.js';
import { createGame, applyThrow, modeOf, THROWS_PER_TURN } from './core/match.js';
import { hitLabel } from './core/board.js';
import { cpuPlan } from './cpu.js';
import { LocalSession } from './net/session.js';
import { audio } from './audio/audio.js';

const MISS_TEXT = { gutter: 'GUTTER', dead: 'DEAD BALL', short: 'SHORT', rim: 'OFF THE RIM', wide: 'WIDE', long: 'LONG' };
const freshAim = () => ({ x: 0, z: 1.4, angle: 0, power: 0.42, spin: 0 });

// Drives one match: aim -> roll -> score -> next throw.
export class Game {
  constructor(stage, hud, input) {
    this.stage = stage;
    this.hud = hud;
    this.input = input;
    this.state = 'idle';
    this.onOver = null;
    this.earned = 0; // coins this browser's player made in the current match
    // what the items in play do to a seat's coming throw
    this.getMods = (seat) => modsFor(this.g, seat);
    input.onThrow = () => this.state === 'aim' && this.throwBall();
    hud.onItem = (id) => this.useItem(id);
    window.addEventListener('keydown', (e) => {
      const n = /^Digit([1-6])$/.exec(e.code);
      if (n && e.target.tagName !== 'INPUT' && !this.paused) this.useItem(ITEMS[n[1] - 1].id);
    });
  }

  // g is passed when joining a match the host already created
  begin(setup, session = new LocalSession(), g = null) {
    this.setup = setup;
    this.session = session;
    this.env = { bumpers: setup.bumpers, ball: DEFAULT_BALL, mods: {} };
    this.mods = this.env.mods;
    this.earned = 0;
    this.g = g || createGame(setup.modeId, setup.opts, setup.players);
    this.aims = setup.players.map(freshAim);
    this.seq = 0;
    this.queue = [];
    this.remoteAim = null;
    this.states = new Map(); // the host's match after each throw, by sequence number
    this.late = []; // items used after a throw we are still watching
    session.onAim = (a) => (this.remoteAim = a);
    session.onThrow = (a, seq, state) => {
      this.states.set(seq, state);
      if (seq > this.seq) this.queue.push({ a, seq });
    };
    // a crate item, stamped with the throw it follows; keep it until our screen gets there
    session.onItem = (id, seq) => {
      if (seq === this.seq && this.state !== 'roll') this.applyItem(id);
      else if (seq >= this.seq) this.late.push({ id, seq });
    };
    session.onResync = (state, seq) => {
      this.g = state;
      this.seq = seq;
      this.queue = [];
      this.late = [];
      this.states.clear();
      audio.roll(0, null);
      this.nextThrow(true);
    };
    session.onSeat = (i, player) => {
      this.g.players[i] = player;
      if (i === this.g.turn && (this.state === 'watch' || this.state === 'aim')) this.takeControl();
    };
    this.stage.world.setBumpers(setup.bumpers);
    this.hud.show(true);
    this.paused = false;
    this.nextThrow(true);
  }

  sound(e, s) {
    if (e.type === 'bumper') audio.play('bumper', Math.abs(s.vx) / 1.5 + 0.3);
    else if (e.type === 'gutter') audio.play('gutter');
    else if (e.type === 'launch') audio.play('launch', Math.hypot(s.vx, s.vy, s.vz) / 12);
    else if (e.type === 'impact') audio.play(e.scored ? 'impact' : 'rim');
    else if (e.type === 'bounce') audio.play('thud', e.speed / 6);
  }

  stop() {
    audio.roll(0, null);
    this.state = 'idle';
    this.input.enabled = false;
    this.hud.show(false);
    this.stage.showGuide(false);
    this.stage.world.setTargets([]);
    this.stage.world.clearMark();
    this.stage.drunk = this.input.reverse = false;
    this.stage.setGhost(false);
    this.hud.setItems(null);
  }

  get player() {
    return this.g.players[this.g.turn];
  }

  nextThrow(cut = false) {
    this.adopt();
    const g = this.g;
    for (const it of this.late) if (it.seq === this.seq) useItem(g, g.turn, it.id);
    this.late = this.late.filter((it) => it.seq > this.seq);
    this.sim = null;
    this.aim = this.aims[this.g.turn];
    this.env.ball = ballById(this.player.ball?.id);
    this.stage.setSkin(cleanBall(this.player.ball));
    this.mods = this.env.mods = this.getMods(g.turn, this.player);
    this.bumps = 0;
    this.stage.world.clearMark();
    this.stage.world.setTargets(modeOf(g).targets(g));
    this.stage.resetBallSpin();
    this.hud.setScore(g);
    this.hud.setDarts(g.dart, THROWS_PER_TURN);
    this.input.aim = this.aim;
    this.hud.aimVisible(true);
    this.takeControl();
    this.syncAim();
    if (cut) this.stage.cut();
  }

  // The host's copy of the match replaces ours after every throw.
  adopt() {
    const state = this.states.get(this.seq);
    if (state) this.g = state;
    for (const k of this.states.keys()) if (k <= this.seq) this.states.delete(k);
  }

  // Play the next throw that arrived from the room. Returns true if one started.
  pump() {
    const q = this.queue;
    while (q.length && q[0].seq <= this.seq) q.shift();
    if (!q.length) return false;
    if (q.length > 1) {
      // we fell behind (slow or hidden tab): jump to the latest throw without animating the rest
      this.seq = q[q.length - 1].seq - 1;
      q.splice(0, q.length - 1);
      this.nextThrow(true);
    }
    const next = q.shift();
    this.seq = next.seq - 1;
    Object.assign(this.aim, next.a);
    this.syncAim();
    this.throwBall(false);
    return true;
  }

  // Decide who drives this throw: this browser, the CPU, or another player.
  takeControl() {
    const ctl = this.session.control(this.g.turn, this.player);
    this.state = ctl === 'local' ? 'aim' : ctl === 'cpu' ? 'cpu' : 'watch';
    this.input.enabled = ctl === 'local';
    this.remoteAim = null;
    if (ctl === 'cpu') {
      this.plan = cpuPlan(this.g, this.player.cpu, this.env);
      this.from = { ...this.aim };
      this.cpuT = 0;
    }
    this.showMods();
  }

  // Put the items in force on screen: camera, controls, bumpers, badges, the item bar.
  showMods() {
    const m = this.mods;
    const g = this.g;
    this.stage.drunk = !!m.drunk;
    this.input.reverse = !!m.reversed;
    this.stage.setGhost(!!m.ghost);
    this.stage.world.setBumpers(this.setup.bumpers || !!m.noGutter);
    this.hud.setFx(activeItems(g).map((id) => ITEM[id]));
    this.hud.setItems(
      this.state === 'aim'
        ? ITEMS.map((it, i) => ({ ...it, key: i + 1, n: profile.count(it.id), off: !canUse(g, g.turn, it.id) })).filter((it) => it.n)
        : null,
    );
  }

  // The player at this browser spends a crate item.
  useItem(id) {
    if (this.state !== 'aim' || !id || !canUse(this.g, this.g.turn, id) || !profile.take(id)) return;
    this.session.sendItem(id, this.seq);
    this.applyItem(id);
  }

  // Anyone's item, ours included, lands on the match.
  applyItem(id) {
    if (!this.g || !useItem(this.g, this.g.turn, id)) return;
    Object.assign(this.mods, this.getMods(this.g.turn, this.player));
    if (this.state === 'aim' || this.state === 'watch' || this.state === 'cpu') this.showMods();
    this.hud.gain(`${ITEM[id].icon} ${ITEM[id].name}`, ITEM[id].kind);
    audio.play('bumper', 0.8);
  }

  // Coins for the shop. Everyone sees the toast; only the thrower's own browser banks it.
  bonus(amount, label, trophy) {
    this.hud.gain(`${amount > 0 ? '+' : ''}${amount} ${label}`);
    if (!this.mine) return;
    profile.add(amount);
    this.earned += amount + (trophy ? profile.trophy(trophy) : 0);
  }

  // Match over: something for finishing, more for beating someone who isn't also sat here.
  payout() {
    const g = this.g;
    const local = g.players.map((p, i) => this.session.control(i, p) === 'local');
    if (!local.some(Boolean)) return;
    const won = g.winners.some((i) => local[i]) && !local.every(Boolean) && g.winners.length < g.players.length;
    const coins = FINISH + (won ? WIN : 0);
    profile.add(coins);
    this.earned += coins + profile.matchDone(g.modeId, won);
  }

  syncAim() {
    const a = this.aim;
    this.stage.setBall(a.x, DEFAULT_BALL.radius, a.z);
    // a tipsy player's guide line can't be trusted
    const wob = this.mods.drunk ? Math.sin(this.stage.time * 1.9) * 0.022 : 0;
    this.stage.showGuide(true, a.x, a.z, a.angle + wob, a.power);
    this.stage.aimShot(a.x, a.z, a.angle);
    this.hud.setAim(a);
    if (this.state !== 'watch') this.session.sendAim(a);
  }

  throwBall(send = true) {
    this.seq++;
    if (send) this.session.sendThrow({ ...this.aim }, this.seq);
    this.input.enabled = false;
    this.input.drag = null;
    this.mine = this.state === 'aim';
    this.hud.setItems(null);
    this.state = 'roll';
    this.stage.showGuide(false);
    this.hud.aimVisible(false);
    this.sim = new Throw(this.aim, this.env);
    audio.play('thud', 0.35);
    this.scored = false;
  }

  score() {
    const g = this.g;
    const res = this.sim.result;
    const who = g.turn;
    const hits = [...g.hits, res.hit];
    const out = applyThrow(g, res.hit);
    spendItems(g, who);
    for (const t of trickShots(hits, this.bumps)) this.bonus(t.coins, t.label, t.trophy);
    this.scored = true;
    this.out = out;
    if (res.hit.m || res.miss === 'rim') this.stage.world.showMark(res.x, res.y, !!res.hit.m);
    this.hud.callout(res.hit.m ? hitLabel(res.hit) : MISS_TEXT[res.miss] || 'MISS', out.note, res.hit.m ? 'hit' : 'miss');
    this.hud.setScore(g, who);
    this.hud.setDarts(out.turnEnded ? THROWS_PER_TURN : g.dart, THROWS_PER_TURN);
  }

  update(dt) {
    if (this.paused) return;
    const st = this.stage;
    if ((this.state === 'aim' || this.state === 'watch' || this.state === 'cpu') && this.pump()) return;
    if (this.state === 'aim') {
      this.input.update(dt);
      this.syncAim();
    } else if (this.state === 'cpu') {
      this.cpuT += dt;
      const k = smooth(Math.min(1, this.cpuT / 1.1));
      for (const key of ['x', 'z', 'angle', 'power', 'spin']) this.aim[key] = this.from[key] + (this.plan[key] - this.from[key]) * k;
      this.syncAim();
      if (this.cpuT > 1.5) {
        Object.assign(this.aim, this.plan);
        this.throwBall();
      }
    } else if (this.state === 'watch') {
      if (this.remoteAim) {
        const k = 1 - Math.exp(-14 * dt);
        for (const key of ['x', 'z', 'angle', 'power', 'spin']) this.aim[key] += (this.remoteAim[key] - this.aim[key]) * k;
      }
      this.syncAim();
    } else if (this.state === 'roll') {
      const s = this.sim;
      for (const e of s.advance(dt)) {
        if (e.type === 'bumper') this.bumps++;
        this.sound(e, s);
      }
      audio.roll(Math.hypot(s.vx, s.vz), s.result ? null : s.phase === 'flight' ? null : s.phase);
      st.setBall(s.x, s.y, s.z);
      st.spinBall(s.wx, s.wy, s.wz, dt);
      if (s.result && !this.scored) this.score();
      if (s.phase === 'lane' || s.phase === 'gutter') st.rollShot(s.x, s.y, s.z);
      else if (s.phase === 'ramp' || s.phase === 'flight') st.flightShot(s.x, s.y, s.z);
      else if (s.result.hit.m || s.result.miss === 'rim') st.boardShot(s.result.x, s.result.y);
      if (s.done) {
        this.adopt();
        if (this.g.over) {
          this.state = 'over';
          this.stage.world.setTargets([]);
          this.hud.show(false);
          this.stage.drunk = false;
          this.stage.setGhost(false);
          this.payout();
          this.onOver?.(this.g);
        } else this.nextThrow(this.out.turnEnded);
      }
    }
  }
}

const smooth = (t) => t * t * (3 - 2 * t);
