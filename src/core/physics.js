import { G, LANE, RAMP, BOARD, PIT_FLOOR_Y, DEFAULT_BALL, DT } from '../config.js';
import { hitAt, MISS } from './board.js';
import { obstacleAt, activeCount, JUMP_CLEAR } from './course.js';

const JUMP_V = 4.3; // hop: apex ~0.94 m, ~0.88 s in the air

// Deterministic fixed-step throw simulation. No rendering, no randomness: the same
// params always give the same result, so any client (or a server) can replay a throw.
//
// params: { x, z, angle, power (0..1), spin (-1..1), t (course clock at release), jumps? (sim times) }
// env:    { bumpers, ball, course (core/course.js, with .coin and .glow for this throw), mods }
//         mods: { density, ghost, jumps } from powerups and hazards
// result: { hit, x, y, miss } where x/y are offsets from the board centre and
//         miss is null | 'gutter' | 'dead' | 'short' | 'rim' | 'wide' | 'long'
export class Throw {
  constructor(params, { bumpers = false, ball = DEFAULT_BALL, course = null, mods = {} } = {}) {
    this.ball = ball;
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
        return this._flight();
      case 'after':
        return this._after();
    }
  }

  _finish(hit, miss, x = 0, y = 0) {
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
      if (this.sure) this._steer();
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
    }
  }
}

const SURE = { minRoll: 3.5, minLaunch: 7, reach: 0.86 };

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}
