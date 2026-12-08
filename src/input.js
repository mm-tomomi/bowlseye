import { AIM, LANE, DEFAULT_BALL } from './config.js';

// WASD moves the ball, right-drag aims, wheel sets spin, left-drag sets power, Space throws.
export class Input {
  constructor(el) {
    this.el = el;
    this.keys = new Set();
    this.enabled = false;
    this.aim = null;
    this.onThrow = null;
    this.onAction = null; // Space while the ball is rolling
    this.drag = null;
    this.reverse = false; // MIRROR hazard: every control runs backwards

    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) (this.enabled ? this.onThrow : this.onAction)?.();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || (e.button !== 0 && e.button !== 2)) return;
      this.drag = e.button === 2 ? 'angle' : 'power';
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.enabled || !this.drag) return;
      const a = this.aim;
      const f = this.reverse ? -1 : 1;
      if (this.drag === 'angle') a.angle = clamp(a.angle + f * e.movementX * 0.00035, -AIM.maxAngle, AIM.maxAngle);
      else a.power = clamp(a.power - f * e.movementY * 0.0022, 0, 1);
    });
    const end = () => (this.drag = null);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.aim.spin = clamp(Math.round((this.aim.spin - (this.reverse ? -1 : 1) * Math.sign(e.deltaY) * 0.05) * 20) / 20, -1, 1);
      },
      { passive: false },
    );
  }

  update(dt) {
    if (!this.enabled) return;
    const a = this.aim;
    const k = this.keys;
    const s = 0.55 * dt * (this.reverse ? -1 : 1);
    const lim = LANE.width / 2 - DEFAULT_BALL.radius;
    if (k.has('KeyA')) a.x -= s;
    if (k.has('KeyD')) a.x += s;
    if (k.has('KeyW')) a.z -= s * 1.6;
    if (k.has('KeyS')) a.z += s * 1.6;
    a.x = clamp(a.x, -lim, lim);
    a.z = clamp(a.z, AIM.minZ, AIM.maxZ);
  }
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
