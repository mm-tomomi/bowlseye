import { DEFAULT_BALL } from './config.js';
import { ballById, cleanBall } from './balls.js';
import { ITEM, ITEMS, canUse, useItem, activeItems, modsFor, spendItems } from './core/items.js';
import { trickShots, FINISH, WIN } from './rewards.js';
import { profile } from './profile.js';
import { Throw } from './core/physics.js';
import { createGame, applyThrow, modeOf, fieldOf, THROWS_PER_TURN } from './core/match.js';
import { ON } from './core/corn.js';
import { hitLabel } from './core/board.js';
import { cpuPlan } from './cpu.js';
import { LocalSession } from './net/session.js';
import { audio } from './audio/audio.js';
import { makeCourse, activeCount, coinFor, glowFor, KINDS, BONUS } from './core/course.js';

const MISS_TEXT = { gutter: 'GUTTER', dead: 'DEAD BALL', short: 'SHORT', rim: 'OFF THE RIM', wide: 'WIDE', long: 'LONG', off: 'SLID OFF' };
const AIM_KEYS = ['x', 'z', 'angle', 'power', 'spin'];
const CPU_TRIES = { easy: 1, medium: 3, hard: 6 }; // how patiently a CPU waits for a gap in the traffic
const BONUS_LABEL = { coin: 'COIN', glow: 'GLOW SPOT', elf: 'ELF', worker: 'SORRY' };
const freshAim = (corn) => ({ x: 0, z: 1.4, angle: 0, power: corn ? 0.25 : 0.42, spin: 0 });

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
    this.tau = 0; // course clock: obstacles are a function of it
    input.onThrow = () => this.state === 'aim' && this.throwBall();
    input.onAction = () => this.jump();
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
    this.course = makeCourse(setup.course, setup.seed);
    this.env = { bumpers: setup.bumpers, ball: DEFAULT_BALL, mods: {}, course: this.course };
    this.tau = 0;
    this.got = { coin: new Set(), glow: new Set() }; // 'round:seat' keys already paid out
    this.preview(this.course.id, this.course);
    this.mods = this.env.mods;
    this.earned = 0;
    this.g = g || createGame(setup.modeId, setup.opts, setup.players);
    this.corn = modeOf(this.g).target === 'cornhole';
    this.stage.world.setTarget(modeOf(this.g).target);
    this.aims = setup.players.map(() => freshAim(this.corn));
    this.seq = 0;
    this.queue = [];
    this.remoteAim = null;
    this.states = new Map(); // the host's match after each throw, by sequence number
    this.late = []; // items used after a throw we are still watching
    session.onAim = (a) => {
      this.remoteAim = a;
      if (a.t != null && this.state === 'watch' && Math.abs(a.t - this.tau) > 0.25) this.tau = a.t;
    };
    // a hop: the host has scored the throw again with it; watchers hop their own copy of the ball
    session.onJump = (at, seq, state) => {
      this.states.set(seq, state);
      if (seq === this.seq && this.state === 'roll' && !this.mine) this.sim.jump(at);
    };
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

  // Show a course behind the menus, or set it up for a match.
  preview(id, course = makeCourse(id)) {
    const w = this.stage.world;
    w.setCourse(course.id);
    w.actors.setCourse(course, activeCount(course, 1));
    w.actors.setCoin(null);
    w.actors.setGlow(null);
    w.actors.reset();
    this.stage.gone = null;
    audio.setAmbience(course.id);
  }

  // Something happened to the ball on the lane.
  event(e, s) {
    this.sound(e, s);
    const fx = this.stage.world.actors;
    const c = this.env.course;
    if (e.type === 'bumper') this.bumps++;
    if (e.type === 'coin') {
      this.got.coin.add(this.key);
      fx.setCoin(c.coin, true);
      fx.puff('coin', c.coin.x, 0.25, c.coin.z, 16, 0.024);
      this.bonus(BONUS.coin, BONUS_LABEL.coin);
    } else if (e.type === 'glow') {
      this.got.glow.add(this.key);
      fx.puff('glow', c.glow.side * 0.55, 0.15, s.z, 16, 0.024);
      fx.setGlow(null);
      this.bonus(BONUS.glow, BONUS_LABEL.glow);
    } else if (e.type === 'smash' || e.type === 'block') {
      fx.knock(e.i, s.vx, s.vz);
      fx.puff(e.kind === 'elf' ? 'smash' : e.kind === 'worker' ? 'block' : e.kind, e.x, e.kind === 'worker' ? 0.9 : 0.35, e.z, 18);
      if (KINDS[e.kind].bonus) this.bonus(KINDS[e.kind].bonus, BONUS_LABEL[e.kind]);
    }
  }

  jump() {
    if (this.state !== 'roll' || !this.mine || this.paused) return;
    // online, hop a beat late so everyone watching can hop on the same step
    const at = this.sim.jump(this.sim.t + (this.session.online ? 0.1 : 0));
    if (at != null) this.session.sendJump(at, this.seq);
  }

  sound(e, s) {
    if (e.type === 'bumper') audio.play('bumper', Math.abs(s.vx) / 1.5 + 0.3);
    else if (e.type === 'gutter') audio.play('gutter');
    else if (e.type === 'launch') audio.play('launch', Math.hypot(s.vx, s.vy, s.vz) / 12);
    else if (e.type === 'impact') audio.play(e.scored ? 'impact' : 'rim');
    else if (e.type === 'bounce') audio.play('thud', e.speed / 6);
    else if (e.type === 'coin' || e.type === 'glow') audio.play('coin');
    else if (e.type === 'smash') audio.play('smash');
    else if (e.type === 'block') audio.play(e.kind === 'rock' ? 'rock' : 'block', e.speed / 6 + 0.3);
    else if (e.type === 'hop') audio.play('launch', 0.4);
    else if (e.type === 'splat') audio.play('splat', e.speed / 9);
    else if (e.type === 'knock') audio.play('bumper', e.speed / 3);
    else if (e.type === 'hole') audio.play('gutter', 0.8);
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
    this.stage.world.actors.setCoin(null);
    this.stage.world.actors.setGlow(null);
    this.stage.world.setBumpers(false);
    this.stage.world.setBags([]);
    this.stage.gone = null;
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
    Object.assign(this.env, fieldOf(g));
    this.showBags(g.data.bags);
    this.bumps = 0;
    // this turn's coin and glow spot; each seat can take each of them once
    this.key = g.round + ':' + g.turn;
    const coin = coinFor(this.course, g.round);
    const glow = this.setup.bumpers && !this.got.glow.has(this.key) ? glowFor(this.course, g.round, g.turn) : null;
    this.env.course = { ...this.course, coin: this.got.coin.has(this.key) ? null : coin, glow };
    const fx = this.stage.world.actors;
    fx.setCoin(coin, this.got.coin.has(this.key));
    fx.setGlow(glow);
    fx.reset();
    this.stage.gone = null;
    this.stage.world.clearMark();
    this.stage.world.setTargets(modeOf(g).targets(g));
    this.stage.resetBallSpin();
    this.hud.setScore(g);
    this.pips();
    this.input.aim = this.aim;
    this.hud.aimVisible(true);
    this.takeControl();
    this.syncAim();
    if (cut) this.stage.cut();
  }

  // The balls sitting in the goo, each in its thrower's own skin.
  showBags(bags) {
    if (this.corn) this.stage.world.setBags(bags || [], this.g.players);
  }

  // throws used this turn (cornhole: balls thrown this inning)
  pips(extra = 0, full = false) {
    const p = modeOf(this.g).pips?.(this.g) || { used: this.g.dart, total: THROWS_PER_TURN };
    this.hud.setDarts(full ? p.total : p.used + extra, p.total);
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
      this.plan = cpuPlan(this.g, this.player.cpu, { ...this.env, course: null });
      this.from = { ...this.aim };
      this.cpuT = 0;
      // the plan ignores traffic; pick the first moment it gets through cleanly
      this.cpuWait = 1.5;
      for (let k = 0; k < (CPU_TRIES[this.player.cpu] || 3); k++) {
        const wait = 1.5 + k * 0.4;
        const trial = new Throw({ ...this.plan, t: this.tau + wait }, this.env);
        trial.resolve();
        if (trial.blocked) continue;
        this.cpuWait = wait;
        break;
      }
      this.cpuAt = this.tau + this.cpuWait;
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
    this.stage.aimShot(a.x, a.z, a.angle, this.corn);
    this.hud.setAim(a);
    this.stage.world.actors.setCourse(this.course, activeCount(this.course, this.mods.density));
    if (this.state !== 'watch') this.session.sendAim({ ...a, t: this.tau });
  }

  throwBall(send = true) {
    this.seq++;
    // the course clock at release travels with the throw, so every screen meets the same obstacles
    if (send) this.aim.t = this.tau;
    else this.tau = this.aim.t ?? this.tau;
    if (send) this.session.sendThrow({ ...this.aim }, this.seq);
    this.input.enabled = false;
    this.input.drag = null;
    this.mine = this.state === 'aim';
    this.hud.setItems(null);
    this.state = 'roll';
    this.stage.showGuide(false);
    this.hud.aimVisible(false);
    this.sim = new Throw(this.aim, this.env);
    this.stage.gone = this.sim.gone;
    audio.play('thud', 0.35);
    this.scored = false;
  }

  score() {
    const g = this.g;
    const res = this.sim.result;
    const who = g.turn;
    const mode = modeOf(g);
    const hits = [...g.hits, res.hit];
    const pip = mode.pips?.(g);
    const out = applyThrow(g, res.hit);
    spendItems(g, who);
    for (const t of mode.tricks ? mode.tricks(res.hit, this.bumps) : trickShots(hits, this.bumps)) this.bonus(t.coins, t.label, t.trophy);
    this.scored = true;
    this.out = out;
    if (res.hit.m || res.miss === 'rim') this.stage.world.showMark(res.x, res.y, !!res.hit.m);
    const text = mode.label?.(res.hit, res.miss) || (res.hit.m ? hitLabel(res.hit) : (res.miss === 'dead' && this.sim.blocked && 'BLOCKED') || MISS_TEXT[res.miss] || 'MISS');
    this.hud.callout(text, out.note, res.hit.m ? 'hit' : 'miss');
    this.hud.setScore(g, who);
    if (pip) this.hud.setDarts(pip.used + 1, pip.total);
    else this.pips(0, out.turnEnded);
  }

  update(dt) {
    if (this.paused) return;
    const st = this.stage;
    if (this.state === 'roll') this.tau = this.sim.t0 + this.sim.t;
    else if (this.state !== 'idle' && this.state !== 'over') this.tau += dt;
    st.tau = this.tau;
    if ((this.state === 'aim' || this.state === 'watch' || this.state === 'cpu') && this.pump()) return;
    if (this.state === 'aim') {
      this.input.update(dt);
      this.syncAim();
    } else if (this.state === 'cpu') {
      this.cpuT += dt;
      const k = smooth(Math.min(1, this.cpuT / 1.1));
      for (const key of AIM_KEYS) this.aim[key] = this.from[key] + (this.plan[key] - this.from[key]) * k;
      this.syncAim();
      if (this.cpuT >= this.cpuWait) {
        Object.assign(this.aim, this.plan);
        this.tau = this.cpuAt;
        this.throwBall();
      }
    } else if (this.state === 'watch') {
      if (this.remoteAim) {
        const k = 1 - Math.exp(-14 * dt);
        for (const key of AIM_KEYS) this.aim[key] += (this.remoteAim[key] - this.aim[key]) * k;
      }
      this.syncAim();
    } else if (this.state === 'roll') {
      const s = this.sim;
      for (const e of s.advance(dt)) this.event(e, s);
      audio.roll(Math.hypot(s.vx, s.vz), s.result ? null : s.phase === 'flight' ? null : s.phase);
      st.setBall(s.x, s.y, s.z);
      st.spinBall(s.wx, s.wy, s.wz, dt);
      if (s.result && !this.scored) this.score();
      if (this.corn) this.stage.world.setBags(s.discs, this.g.players, s.me);
      if (s.phase === 'lane' || s.phase === 'gutter') st.rollShot(s.x, s.y, s.z);
      else if (this.corn) st.cornShot(s.x, s.phase === 'ramp' || s.phase === 'flight');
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
