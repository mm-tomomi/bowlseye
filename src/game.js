import { DEFAULT_BALL, RAMP } from './config.js';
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
    input.onThrow = () => this.state === 'aim' && this.throwBall();
  }

  // g is passed when joining a match the host already created
  begin(setup, session = new LocalSession(), g = null) {
    this.setup = setup;
    this.session = session;
    this.env = { bumpers: setup.bumpers, ball: DEFAULT_BALL };
    this.g = g || createGame(setup.modeId, setup.opts, setup.players);
    this.aims = setup.players.map(freshAim);
    this.seq = 0;
    this.queue = [];
    this.remoteAim = null;
    this.synced = null;
    session.onAim = (a) => (this.remoteAim = a);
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
    this.state = ctl === 'local' ? 'aim' : ctl === 'cpu' ? 'cpu' : 'watch';
    this.input.enabled = ctl === 'local';
    this.remoteAim = null;
    if (ctl === 'cpu') {
      this.plan = cpuPlan(this.g, this.player.cpu, this.env);
      this.from = { ...this.aim };
      this.cpuT = 0;
    }
  }

  syncAim() {
    const a = this.aim;
    this.stage.setBall(a.x, DEFAULT_BALL.radius, a.z);
    this.stage.showGuide(true, a.x, a.z, a.angle, a.power);
    this.stage.aimShot(a.x, a.z, a.angle);
    this.hud.setAim(a);
    if (this.state !== 'watch') this.session.sendAim(a);
  }

  throwBall(send = true) {
    this.seq++;
    if (send) this.session.sendThrow(this.aim);
    this.input.enabled = false;
    this.input.drag = null;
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
    const out = applyThrow(g, res.hit);
    this.scored = true;
    this.out = out;
    if (res.hit.m || res.miss === 'rim') this.stage.world.showMark(res.x, res.y, !!res.hit.m);
    this.hud.callout(res.hit.m ? hitLabel(res.hit) : MISS_TEXT[res.miss] || 'MISS', out.note, res.hit.m ? 'hit' : 'miss');
    this.hud.setScore(g, who);
    this.hud.setDarts(out.turnEnded ? THROWS_PER_TURN : g.dart, THROWS_PER_TURN);
    this.session.sendState(g, this.seq);
  }

  update(dt) {
    if (this.paused) return;
    const st = this.stage;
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
      if (this.queue.length) {
        Object.assign(this.aim, this.queue.shift());
        this.syncAim();
        this.throwBall(false);
        return;
      }
      if (this.remoteAim) {
        const k = 1 - Math.exp(-14 * dt);
        for (const key of ['x', 'z', 'angle', 'power', 'spin']) this.aim[key] += (this.remoteAim[key] - this.aim[key]) * k;
      }
      this.syncAim();
    } else if (this.state === 'roll') {
      const s = this.sim;
      for (const e of s.advance(dt)) this.sound(e, s);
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
