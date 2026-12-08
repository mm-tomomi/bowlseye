import { G, LANE, RAMP, BOARD, CORN, PIT_FLOOR_Y, DEFAULT_BALL, DT } from '../config.js';
import { ON, HOLE, OFF, GOO, cornPos, surfaceY, slopeAt, onBoard, landed, stepDiscs, packBags } from './corn.js';
import { hitAt, MISS } from './board.js';
import { obstacleAt, activeCount, JUMP_CLEAR } from './course.js';

const JUMP_V = 4.3; // hop: apex ~0.94 m, ~0.88 s in the air

// Deterministic fixed-step throw simulation. No rendering, no randomness: the same
// params always give the same result, so any client (or a server) can replay a throw.
//
// params: { x, z, angle, power (0..1), spin (-1..1), t (course clock at release), jumps? (sim times) }
// env:    { bumpers, ball, course (core/course.js, with .coin and .glow for this throw), mods }
//         mods: { density, ghost, jumps } from powerups and hazards
//         target: 'cornhole' swaps the dartboard for the goo board (core/corn.js); then
//         bags = the balls already on it and seat = who is throwing
// result: { hit, x, y, miss } where x/y are offsets from the board centre and
//         miss is null | 'gutter' | 'dead' | 'short' | 'rim' | 'wide' | 'long' | 'off'
//         cornhole: hit = { n: 3 hole | 1 board | 0, m, bags } with every ball's final place
export class Throw {
  constructor(params, { bumpers = false, ball = DEFAULT_BALL, course = null, mods = {}, target = null, bags = [], seat = 0 } = {}) {
    this.ball = ball;
    this.corn = target === 'cornhole';
    this.seat = seat;
    // every ball on the goo board; the one being thrown joins when it lands
    this.discs = this.corn ? bags.map((b) => ({ ...b, vx: 0, vs: 0 })) : null;
    this.me = null;
    this.bumpers = bumpers || !!mods.noGutter;
    this.sure = !!mods.noMiss; // the ball is steered onto the board no matter what
    this.course = course;
    this.mods = mods;
    this.t0 = params.t || 0;
    this.gone = new Set(); // obstacles this ball has already knocked out of the way
    // sim times of hops still to come; a replayed throw arrives with them already listed
    this.jumps = [...(params.jumps || [])].sort((a, b) => a - b).slice(0, mods.jumps || 0);
    this.jumped = 0;
    const R = ball.radius;
    const speed = ball.minSpeed + clamp01(params.power) * (ball.maxSpeed - ball.minSpeed);
    this.x = params.x;
    this.y = R;
    this.z = params.z;
    this.vx = Math.sin(params.angle) * speed;
    this.vy = 0;
    this.vz = -Math.cos(params.angle) * speed;
    this.wx = (ball.rev * this.vz) / R;
    this.wy = 0;
    this.wz = (-ball.rev * this.vx) / R - (params.spin * ball.hook) / R;
    this.phase = 'lane';
    this.t = 0;
    this.after = 0;
    this.result = null;
    this.cross = null; // where the ball crossed the board plane, if it did
    this.done = false;
    this.events = [];
    this._acc = 0;
  }

  // Advance by real time; returns events raised during this call.
  advance(dt) {
    this.events.length = 0;
    this._acc += Math.min(dt, 0.25);
    while (this._acc >= DT && !this.done) {
      this.step();
      this._acc -= DT;
    }
    return this.events;
  }

  // Run until the throw is scored.
  resolve() {
    let guard = 240 * 30;
    while (!this.result && guard-- > 0) this.step();
    return this.result || this._finish(MISS, 'dead');
  }

  step() {
    this.t += DT;
    switch (this.phase) {
      case 'lane':
        return this._lane();
      case 'gutter':
        return this._gutter();
      case 'ramp':
        return this._ramp();
      case 'flight':
        return this.corn ? this._cornFlight() : this._flight();
      case 'goo':
        return this._goo();
      case 'after':
        return this._after();
    }
  }

  _finish(hit, miss, x = 0, y = 0) {
    // a cornhole throw that never reached the board still reports where the others sit
    if (this.corn && !hit.bags) hit = { n: 0, m: 0, bags: packBags([...this.discs, { p: this.seat, x: 0, s: 0, st: OFF }]) };
    this.result = { hit, miss, x, y };
    this.events.push({ type: 'result' });
    return this.result;
  }

  _lane() {
    const R = this.ball.radius;
    const mu = (this.z > -LANE.oilEnd ? LANE.muOil : LANE.muDry) * (this.ball.grip ?? 1);
    // velocity of the contact patch relative to the lane
    const ux = this.vx + R * this.wz;
    const uz = this.vz - R * this.wx;
    const u = Math.hypot(ux, uz);
    if (this.jumps.length && this.t >= this.jumps[0]) {
      this.jumps.shift();
      this._hop();
    }
    if (this.y > R || this.vy > 0) {
      // mid-hop: no grip on the lane
      this.vy -= G * DT;
      this.y += this.vy * DT;
      if (this.y <= R) {
        this.y = R;
        this.events.push({ type: 'bounce', speed: -this.vy });
        this.vy = 0;
      }
    } else if (u > 0.03) {
      const ax = (-mu * G * ux) / u;
      const az = (-mu * G * uz) / u;
      this.vx += ax * DT;
      this.vz += az * DT;
      this.wx += ((-2.5 * az) / R) * DT;
      this.wz += ((2.5 * ax) / R) * DT;
    } else {
      const v = Math.hypot(this.vx, this.vz);
      if (v > 1e-4) {
        const k = Math.max(0, 1 - (0.06 * DT) / v);
        this.vx *= k;
        this.vz *= k;
      }
      this.wx = this.vz / R;
      this.wz = -this.vx / R;
    }
    if (this.sure && this.vz > -SURE.minRoll) this.vz = -SURE.minRoll;
    this.x += this.vx * DT;
    this.z += this.vz * DT;

    const half = LANE.width / 2;
    if (this.z < 0) {
      if (this.bumpers) {
        const lim = half - R;
        if (Math.abs(this.x) > lim) {
          const side = Math.sign(this.x);
          this.x = side * lim;
          if (this.vx * side > 0) {
            this.vx = -this.vx * LANE.bumperRestitution;
            this.wz *= 0.5;
            this.events.push({ type: 'bumper', side, z: this.z });
            this._glow(side);
          }
        }
      } else if (Math.abs(this.x) > half) {
        this.phase = 'gutter';
        this.side = Math.sign(this.x);
        this.events.push({ type: 'gutter' });
        return;
      }
    } else {
      // approach: wide floor with a soft wall well outside the lane
      const lim = half + LANE.gutterWidth + 0.6;
      if (Math.abs(this.x) > lim) {
        this.x = Math.sign(this.x) * lim;
        this.vx *= -0.4;
      }
    }

    if (this.course && this.z < 0) this._course();

    if (this.z <= RAMP.startZ) {
      this.phase = 'ramp';
      this.y = R;
      this.vy = 0;
      this.events.push({ type: 'ramp' });
      return;
    }
    if (Math.hypot(this.vx, this.vz) < 0.25 || this.vz > 0) {
      this._finish(MISS, 'dead');
      this.phase = 'after';
      this.rest = true;
    }
  }

  _gutter() {
    const R = this.ball.radius;
    const cx = this.side * (LANE.width / 2 + LANE.gutterWidth / 2);
    this.x += (cx - this.x) * Math.min(1, 14 * DT);
    this.y += (R - 0.075 - this.y) * Math.min(1, 14 * DT);
    this.vx = 0;
    this.vz *= 1 - 0.25 * DT;
    this.z += this.vz * DT;
    this.wx = this.vz / R;
    this.wz = 0;
    if (this.z < RAMP.startZ - 0.15 || Math.abs(this.vz) < 0.2) {
      this._finish(MISS, 'gutter');
      this.phase = 'after';
      this.rest = true;
    }
  }

  _ramp() {
    const R = this.ball.radius;
    const d = RAMP.startZ - this.z;
    const phi = Math.asin(Math.min(1, Math.max(0, d / RAMP.radius)));
    const h = RAMP.radius * (1 - Math.cos(phi));
    if (this._e0 === undefined) {
      this._e0 = this.vx * this.vx + this.vz * this.vz;
      if (this.sure) this._e0 = Math.max(this._e0, 2 * G * RAMP.height + SURE.minLaunch ** 2);
    }
    const v2 = this._e0 - 2 * G * h;
    if (v2 < 0.2) {
      this._finish(MISS, 'short');
      this.phase = 'after';
      this.rest = true;
      return;
    }
    const v = Math.sqrt(v2);
    const hv = Math.hypot(this.vx, this.vz) || 1;
    const dirX = this.vx / hv;
    const dirZ = this.vz / hv;
    const c = Math.cos(phi);
    this.vx = dirX * v * c;
    this.vz = dirZ * v * c;
    this.vy = v * Math.sin(phi);
    this.x += this.vx * DT;
    this.z += this.vz * DT;
    const lim = LANE.width / 2 - R;
    if (Math.abs(this.x) > lim) {
      this.x = Math.sign(this.x) * lim;
      this.vx *= -LANE.bumperRestitution;
    }
    this.y = R + h;
    this.wx = (dirZ * v) / R;
    this.wz = (-dirX * v) / R;
    if (this.z <= RAMP.endZ) {
      const s = Math.sin(RAMP.angle);
      const cc = Math.cos(RAMP.angle);
      const hv2 = Math.hypot(this.vx, this.vz) || 1;
      this.vx = (this.vx / hv2) * v * cc + this.x * RAMP.spread;
      this.vz = (this.vz / hv2) * v * cc;
      this.vy = v * s;
      if (this.sure) this.corn ? this._steerCorn() : this._steer();
      this.phase = 'flight';
      this.events.push({ type: 'launch' });
    }
  }

  // Bend the launch so the ball crosses the board plane inside the scoring area.
  _steer() {
    const t = (this.z - (BOARD.z + this.ball.radius)) / -this.vz;
    let cx = this.x + this.vx * t;
    let cy = this.y + this.vy * t - 0.5 * G * t * t - BOARD.centerY;
    const r = Math.hypot(cx, cy);
    const max = BOARD.radius * SURE.reach;
    if (r <= max) return;
    cx *= max / r;
    cy *= max / r;
    this.vx = (cx - this.x) / t;
    this.vy = (cy + BOARD.centerY - this.y + 0.5 * G * t * t) / t;
  }

  _flight() {
    const R = this.ball.radius;
    const pz = this.z;
    const py = this.y;
    const px = this.x;
    this.vy -= G * DT;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    this.z += this.vz * DT;

    const plane = BOARD.z + R;
    if (pz > plane && this.z <= plane) {
      const k = (pz - plane) / (pz - this.z);
      const cx = px + (this.x - px) * k;
      const cy = py + (this.y - py) * k - BOARD.centerY;
      this.cross = { x: cx, y: cy };
      const r = Math.hypot(cx, cy);
      if (r <= BOARD.rim) {
        const hit = hitAt(cx, cy);
        this.x = cx;
        this.y = cy + BOARD.centerY;
        this.z = plane;
        this._finish(hit, hit.m ? null : 'rim', cx, cy);
        this.events.push({ type: 'impact', scored: !!hit.m });
        this.vx *= 0.15;
        this.vz = 0.9;
        this.vy = hit.m ? 0.6 : 1.5;
        this.wx *= 0.2;
        this.wz *= 0.2;
        this.phase = 'after';
        this.stick = hit.m ? 0.35 : 0;
        return;
      }
    }
    // back wall behind the board
    const wall = BOARD.z - 0.3 + R;
    if (this.z <= wall) {
      const c = this.cross || { x: this.x, y: this.y - BOARD.centerY };
      this._finish(MISS, Math.abs(c.x) > Math.abs(c.y) ? 'wide' : c.y > 0 ? 'long' : 'short', c.x, c.y);
      this.events.push({ type: 'impact', scored: false });
      this.z = wall;
      this.vz = -this.vz * 0.3;
      this.vx *= 0.5;
      this.phase = 'after';
      return;
    }
    if (this.y <= PIT_FLOOR_Y + R) {
      this._finish(MISS, 'short', this.x, this.y - BOARD.centerY);
      this.phase = 'after';
    }
  }

  // ---- cornhole: flight onto the goo board, then every ball on it slides to rest ----

  // Where a launch from here comes down on the board's plane: { x, s, t }.
  _landing() {
    const R = this.ball.radius;
    let { x, y, z, vy } = this;
    let t = 0;
    while (y - R > surfaceY(z) && y > PIT_FLOOR_Y && t < 6) {
      vy -= G * DT;
      x += this.vx * DT;
      y += vy * DT;
      z += this.vz * DT;
      t += DT;
    }
    return { x, s: slopeAt(z), t };
  }

  // MAGNET: bend the launch so the ball comes down well inside the board.
  _steerCorn() {
    const at = this._landing();
    const hx = (CORN.width / 2) * SURE.reach;
    const x = Math.max(-hx, Math.min(hx, at.x));
    const s = Math.max(CORN.length * 0.2, Math.min(CORN.length * 0.6, at.s));
    if (x === at.x && s === at.s) return;
    const to = cornPos(x, s, this.ball.radius + CORN.sink);
    const t = Math.max(0.35, at.t);
    this.vx = (to.x - this.x) / t;
    this.vz = (to.z - this.z) / t;
    this.vy = (to.y - this.y + 0.5 * G * t * t) / t;
  }

  _cornFlight() {
    const R = this.ball.radius;
    const px = this.x;
    const pz = this.z;
    const ph = this.y - R - surfaceY(this.z);
    this.vy -= G * DT;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    this.z += this.vz * DT;
    const h = this.y - R - surfaceY(this.z);
    if (!this.cross && ph > 0 && h <= 0) {
      const k = ph / (ph - h);
      const cx = px + (this.x - px) * k;
      const cs = slopeAt(pz + (this.z - pz) * k);
      this.cross = { x: cx, y: cs }; // for the solver: across, and how far up the board
      if (onBoard(cx, cs)) {
        const speed = Math.hypot(this.vx, this.vy, this.vz);
        this.me = landed(this.seat, cx, cs, this.vx, this.vy, this.vz, this.sure ? GOO.keep * 0.4 : GOO.keep);
        this.discs.push(this.me);
        Object.assign(this, cornPos(cx, cs, R));
        this.vx = this.vy = this.vz = 0;
        this.phase = 'goo';
        this.events.push({ type: 'splat', speed });
        return;
      }
      this._finish(MISS, cs < 0 ? 'short' : cs > CORN.length ? 'long' : 'wide');
    }
    const wall = BOARD.z - 0.3 + R;
    if (this.z <= wall) {
      this.z = wall;
      this.vz = -this.vz * 0.3;
      this.vx *= 0.5;
      if (!this.result) this._finish(MISS, 'long');
      this.events.push({ type: 'impact', scored: false });
    }
    if (this.y <= PIT_FLOOR_Y + R && !this.result) this._finish(MISS, 'short');
    if (this.result) this.phase = 'after';
  }

  _goo() {
    const R = this.ball.radius;
    const me = this.me;
    const moving = stepDiscs(this.discs, R, this.events);
    if (me.st === ON) {
      Object.assign(this, cornPos(me.x, me.s, R));
      this.wx *= 0.9;
      this.wz *= 0.9;
    } else {
      // through the hole or over the edge: the ball itself just drops
      if (!this.fell) {
        this.fell = true;
        const out = me.st === OFF;
        this.vx = out ? me.vx : 0;
        this.vy = out ? me.vs * Math.sin(CORN.tilt) : 0;
        this.vz = out ? -me.vs * Math.cos(CORN.tilt) : 0;
      }
      this._drop();
    }
    if (moving) return;
    const n = me.st === HOLE ? 3 : me.st === ON ? 1 : 0;
    this._finish({ n, m: n ? 1 : 0, bags: packBags(this.discs) }, n ? null : 'off');
    this.phase = 'after';
    this.rest = me.st === ON;
  }

  // free fall to the pit floor, for a ball that has left the board
  _drop() {
    const floor = PIT_FLOOR_Y + this.ball.radius;
    this.vy -= G * DT;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    this.z += this.vz * DT;
    if (this.y < floor) {
      this.y = floor;
      this.vy = -this.vy * 0.25;
      this.vx *= 0.6;
      this.vz *= 0.6;
    }
  }

  // ---- course: coin, glow spot, obstacles, hops ----

  // Ask for a hop at sim time `at` (now, if omitted). Returns the time it will happen, or null.
  jump(at = this.t) {
    if (this.phase !== 'lane' || this.result) return null;
    if (this.jumped + this.jumps.length >= (this.mods.jumps || 0)) return null;
    this.jumps.push(Math.max(at, this.t));
    this.jumps.sort((a, b) => a - b);
    return at;
  }

  _hop() {
    const R = this.ball.radius;
    if (this.phase !== 'lane' || this.y > R || this.z > 0) return;
    // never leave the ground if the landing would be on the ramp
    if (this.z + this.vz * ((2 * JUMP_V) / G) < RAMP.startZ + 0.4) return;
    this.vy = JUMP_V;
    this.jumped++;
    this.events.push({ type: 'hop' });
  }

  _glow(side) {
    const gl = this.course?.glow;
    if (!gl || this.gotGlow || gl.side !== side || Math.abs(this.z - gl.z) > gl.len / 2) return;
    this.gotGlow = true;
    this.events.push({ type: 'glow' });
  }

  _course() {
    const c = this.course;
    const R = this.ball.radius;
    if (c.coin && !this.gotCoin && Math.hypot(this.x - c.coin.x, this.z - c.coin.z) < R + 0.17) {
      this.gotCoin = true;
      this.events.push({ type: 'coin' });
    }
    if (this.mods.ghost || this.y - R > JUMP_CLEAR) return;
    const n = activeCount(c, this.mods.density);
    for (let i = 0; i < n; i++) {
      const o = c.obstacles[i];
      const dz = this.z - o.z;
      if (Math.abs(dz) > R + o.r || this.gone.has(i)) continue;
      const s = obstacleAt(o, this.t0 + this.t, c.seed);
      if (!s.solid) continue;
      const dx = this.x - s.x;
      const d = Math.hypot(dx, dz);
      if (d > R + o.r) continue;
      if (o.kind === 'elf') {
        // smashed: the ball barely notices
        this.gone.add(i);
        this.vx *= 0.94;
        this.vz *= 0.94;
        this.events.push({ type: 'smash', i, kind: o.kind, x: s.x, z: o.z });
        continue;
      }
      const nx = d > 1e-6 ? dx / d : 0;
      const nz = d > 1e-6 ? dz / d : 1;
      this.x = s.x + nx * (R + o.r);
      this.z = o.z + nz * (R + o.r);
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) {
        this.vx -= 1.35 * vn * nx;
        this.vz -= 1.35 * vn * nz;
        this.wx *= 0.4;
        this.wz *= 0.4;
        if (o.kind !== 'rock') this.gone.add(i); // people and pins go flying; rocks stay put
        const key = o.kind === 'rock' ? i + ':' + s.cycle : i;
        if (this.lastBlock !== key) this.events.push({ type: 'block', i, kind: o.kind, x: s.x, z: o.z, speed: -vn });
        this.lastBlock = key;
        this.blocked = true;
      }
    }
  }

  // Cosmetic only: the score is already settled.
  _after() {
    this.after += DT;
    if (this.after > 1.7) {
      this.done = true;
      return;
    }
    if (this.rest) {
      this.vx *= 0.9;
      this.vz *= 0.9;
      this.wx *= 0.9;
      this.wz *= 0.9;
      return;
    }
    if (this.stick > 0) {
      this.stick -= DT;
      return;
    }
    const R = this.ball.radius;
    if (this.me?.st === HOLE) return this._drop(); // it stays inside the stand
    this.vy -= G * DT;
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    this.z += this.vz * DT;
    const floor = PIT_FLOOR_Y + R;
    if (this.y < floor) {
      this.y = floor;
      if (this.vy < -0.8) this.events.push({ type: 'bounce', speed: -this.vy });
      this.vy = -this.vy * 0.32;
      this.vx *= 0.7;
      this.vz *= 0.7;
      this.wx = this.vz / R;
      this.wz = -this.vx / R;
    }
    const wall = BOARD.z - 0.3 + R;
    if (this.z < wall) {
      this.z = wall;
      this.vz = Math.abs(this.vz) * 0.3;
    }    // a ball that came up short meets the front of the goo board's stand
    if (this.corn && this.cross?.y < 0 && this.z < CORN.frontZ + R) {
      this.z = CORN.frontZ + R;
      if (this.vz < -1) this.events.push({ type: 'bounce', speed: -this.vz });
      this.vz = Math.abs(this.vz) * 0.3;
    }
  }
}

const SURE = { minRoll: 3.5, minLaunch: 7, reach: 0.86 };

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}
