import { DEFAULT_BALL, RAMP } from './config.js';
import { Throw } from './core/physics.js';
import { createGame, applyThrow, modeOf, THROWS_PER_TURN } from './core/match.js';
import { hitLabel } from './core/board.js';
import { cpuPlan } from './cpu.js';
import { LocalSession } from './net/session.js';
import { audio } from './audio/audio.js';
import { makeCourse, activeCount, coinFor, glowFor, KINDS, BONUS } from './core/course.js';

const MISS_TEXT = { gutter: 'GUTTER', dead: 'DEAD BALL', short: 'SHORT', rim: 'OFF THE RIM', wide: 'WIDE', long: 'LONG' };
const AIM_KEYS = ['x', 'z', 'angle', 'power', 'spin'];
const CPU_TRIES = { easy: 1, medium: 3, hard: 6 }; // how patiently a CPU waits for a gap in the traffic
const freshMods = () => ({ density: 1, ghost: false, jumps: 0 });
const freshAim = () => ({ x: 0, z: 1.4, angle: 0, power: 0.42, spin: 0 });

// Drives one match: aim -> roll -> score -> next throw.
export class Game {
  constructor(stage, hud, input) {
    this.stage = stage;
    this.hud = hud;
    this.input = input;
    this.state = 'idle';
    this.onOver = null;
    // Hooks for powerups and hazards (the shop):
    //   getMods(seat, player) -> { density, ghost, jumps, ... } for the seat about to throw
    //   onBonus({ seat, player, kind, amount, mine }) on coin | glow | smash | block
    this.getMods = null;
    this.onBonus = null;
    this.mods = freshMods();
    this.tau = 0; // course clock: obstacles are a function of it
    input.onThrow = () => this.state === 'aim' && this.throwBall();
    input.onAction = () => this.jump();
  }

  // g is passed when joining a match the host already created
  begin(setup, session = new LocalSession(), g = null) {
    this.setup = setup;
    this.session = session;
    this.course = makeCourse(setup.course, setup.seed);
    this.env = { bumpers: setup.bumpers, ball: DEFAULT_BALL, course: this.course, mods: this.mods };
    this.tau = 0;
    this.got = { coin: new Set(), glow: new Set() }; // 'round:seat' keys already paid out
    this.preview(this.course.id, this.course);
    this.g = g || createGame(setup.modeId, setup.opts, setup.players);
    this.aims = setup.players.map(freshAim);
    this.seq = 0;
    this.queue = [];
    this.remoteAim = null;
    this.synced = null;
    session.onAim = (a) => {
      this.remoteAim = a;
      if (a.mods) this.mods = a.mods;
      if (a.t != null && Math.abs(a.t - this.tau) > 0.25) this.tau = a.t;
    };
    session.onJump = (at) => this.state === 'roll' && this.sim.jump(at);
    session.onThrow = (a) => this.queue.push(a);
    session.onState = (state, seq) => (this.synced = { g: state, seq });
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
    if (e.type === 'coin') {
      this.got.coin.add(this.key);
      fx.setCoin(c.coin, true);
      fx.puff('coin', c.coin.x, 0.25, c.coin.z, 16, 0.024);
      this.award('coin', BONUS.coin);
    } else if (e.type === 'glow') {
      this.got.glow.add(this.key);
      fx.puff('glow', c.glow.side * 0.55, 0.15, s.z, 16, 0.024);
      fx.setGlow(null);
      this.award('glow', BONUS.glow);
    } else if (e.type === 'smash' || e.type === 'block') {
      fx.knock(e.i, s.vx, s.vz);
      fx.puff(e.kind === 'elf' ? 'smash' : e.kind === 'worker' ? 'block' : e.kind, e.x, e.kind === 'worker' ? 0.9 : 0.35, e.z, 18);
      if (KINDS[e.kind].bonus) this.award(e.type, KINDS[e.kind].bonus);
    }
  }

  award(kind, amount) {
    this.hud.bonus(amount);
    this.onBonus?.({ seat: this.g.turn, player: this.player, kind, amount, mine: this.ctl === 'local' });
  }

  jump() {
    if (this.state !== 'roll' || this.ctl !== 'local' || this.paused) return;
    // online, hop a beat late so everyone watching can hop on the same step
    const at = this.sim.jump(this.sim.t + (this.session.online ? 0.1 : 0));
    if (at != null) this.session.sendJump(at);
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
  }

  stop() {
    audio.roll(0, null);
    this.state = 'idle';
    this.input.enabled = false;
    this.hud.show(false);
    this.stage.showGuide(false);
    this.stage.world.setTargets([]);
    this.stage.world.clearMark();
    this.stage.world.actors.setCoin(null);
    this.stage.world.actors.setGlow(null);
    this.stage.world.setBumpers(false);
    this.stage.gone = null;
  }

  get player() {
    return this.g.players[this.g.turn];
  }

  nextThrow(cut = false) {
    // the host's copy of the match wins if ours ever drifted
    if (this.synced?.seq === this.seq) this.g = this.synced.g;
    const g = this.g;
    this.sim = null;
    this.aim = this.aims[this.g.turn];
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
    this.hud.setDarts(g.dart, THROWS_PER_TURN);
    this.input.aim = this.aim;
    this.hud.aimVisible(true);
    this.takeControl();
    this.syncAim();
    if (cut) this.stage.cut();
  }

  // Decide who drives this throw: this browser, the CPU, or another player.
  takeControl() {
    const ctl = this.session.control(this.g.turn, this.player);
    this.ctl = ctl;
    this.state = ctl === 'local' ? 'aim' : ctl === 'cpu' ? 'cpu' : 'watch';
    this.input.enabled = ctl === 'local';
    this.remoteAim = null;
    // watchers get the thrower's mods with their aim
    this.mods = { ...freshMods(), ...(ctl !== 'remote' && this.getMods?.(this.g.turn, this.player)) };
    if (ctl === 'cpu') {
      this.plan = cpuPlan(this.g, this.player.cpu, { bumpers: this.env.bumpers, ball: this.env.ball });
      this.from = { ...this.aim };
      this.cpuT = 0;
      // the plan ignores traffic; pick the first moment it gets through cleanly
      this.cpuWait = 1.5;
      for (let k = 0; k < (CPU_TRIES[this.player.cpu] || 3); k++) {
        const wait = 1.5 + k * 0.4;
        const trial = new Throw({ ...this.plan, t: this.tau + wait }, { ...this.env, mods: this.mods });
        trial.resolve();
        if (trial.blocked) continue;
        this.cpuWait = wait;
        break;
      }
      this.cpuAt = this.tau + this.cpuWait;
    }
  }

  syncAim() {
    const a = this.aim;
    this.stage.setBall(a.x, DEFAULT_BALL.radius, a.z);
    this.stage.showGuide(true, a.x, a.z, a.angle, a.power);
    this.stage.aimShot(a.x, a.z, a.angle);
    this.hud.setAim(a);
    this.stage.world.actors.setCourse(this.course, activeCount(this.course, this.mods.density));
    if (this.state !== 'watch') this.session.sendAim({ ...a, t: this.tau, mods: this.mods });
  }

  // shot: the throw as it travels over the wire; omitted when this browser is throwing
  throwBall(shot = null) {
    this.seq++;
    if (!shot) {
      shot = { ...this.aim, t: this.tau, mods: this.mods };
      this.session.sendThrow(shot);
    }
    this.tau = shot.t ?? this.tau;
    this.mods = this.env.mods = { ...freshMods(), ...shot.mods };
    this.input.enabled = false;
    this.input.drag = null;
    this.state = 'roll';
    this.stage.showGuide(false);
    this.hud.aimVisible(false);
    this.sim = new Throw(shot, this.env);
    this.stage.gone = this.sim.gone;
    this.stage.world.actors.setCourse(this.course, activeCount(this.course, this.mods.density));
    audio.play('thud', 0.35);
    this.scored = false;
  }

  score() {
    const g = this.g;
    const res = this.sim.result;
    const who = g.turn;
    const out = applyThrow(g, res.hit);
    this.scored = true;
    this.out = out;
    if (res.hit.m || res.miss === 'rim') this.stage.world.showMark(res.x, res.y, !!res.hit.m);
    this.hud.callout(res.hit.m ? hitLabel(res.hit) : (res.miss === 'dead' && this.sim.blocked && 'BLOCKED') || MISS_TEXT[res.miss] || 'MISS', out.note, res.hit.m ? 'hit' : 'miss');
    this.hud.setScore(g, who);
    this.hud.setDarts(out.turnEnded ? THROWS_PER_TURN : g.dart, THROWS_PER_TURN);
    this.session.sendState(g, this.seq);
  }

  update(dt) {
    if (this.paused) return;
    const st = this.stage;
    if (this.state === 'roll') this.tau = this.sim.t0 + this.sim.t;
    else if (this.state !== 'idle' && this.state !== 'over') this.tau += dt;
    st.tau = this.tau;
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
      if (this.queue.length) {
        const shot = this.queue.shift();
        for (const key of AIM_KEYS) this.aim[key] = shot[key];
        this.syncAim();
        this.throwBall(shot);
        return;
      }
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
      if (s.phase === 'lane' || s.phase === 'gutter') st.rollShot(s.x, s.y, s.z);
      else if (s.phase === 'ramp' || s.phase === 'flight') st.flightShot(s.x, s.y, s.z);
      else if (s.result.hit.m || s.result.miss === 'rim') st.boardShot(s.result.x, s.result.y);
      if (s.done) {
        if (this.out.over) {
          this.state = 'over';
          this.stage.world.setTargets([]);
          this.hud.show(false);
          this.onOver?.(this.g);
        } else this.nextThrow(this.out.turnEnded);
      }
    }
  }
}

const smooth = (t) => t * t * (3 - 2 * t);
