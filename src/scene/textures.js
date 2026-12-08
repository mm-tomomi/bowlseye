import * as THREE from 'three';
import { BOARD, LANE } from '../config.js';

export const DISPLAY_FONT = '"Bowlby One", Impact, sans-serif';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// tiny seeded rng so the alley looks the same on every client
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lane: 39 boards, arrows at 15 ft, dots at 7 ft, foul line at the near end.
export function laneTexture() {
  const W = 512;
  const H = 4096;
  const [c, g] = canvas(W, H);
  const r = rng(7);
  const bw = W / 39;
  for (let i = 0; i < 39; i++) {
    const l = 62 + r() * 10;
    g.fillStyle = `hsl(${33 + r() * 6}, ${52 + r() * 10}%, ${l}%)`;
    g.fillRect(i * bw, 0, bw + 1, H);
    g.fillStyle = 'rgba(90,50,10,0.16)';
    g.fillRect(i * bw, 0, 1, H);
    for (let k = 0; k < 26; k++) {
      g.fillStyle = `rgba(110,60,15,${0.03 + r() * 0.06})`;
      g.fillRect(i * bw + r() * bw, r() * H, 1, 60 + r() * 420);
    }
  }
  const py = (m) => H - (m / LANE.length) * H; // metres from the foul line -> canvas y
  // darker pine past the heads
  const grad = g.createLinearGradient(0, py(6), 0, py(4));
  grad.addColorStop(0, 'rgba(120,70,20,0.16)');
  grad.addColorStop(1, 'rgba(120,70,20,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, py(4));
  g.fillStyle = '#3b2412';
  // arrows
  for (let k = -3; k <= 3; k++) {
    const x = W / 2 + k * 5 * bw;
    const y = py(4.57 - Math.abs(k) * 0.3);
    g.beginPath();
    g.moveTo(x, y - 46);
    g.lineTo(x + bw * 0.55, y + 30);
    g.lineTo(x - bw * 0.55, y + 30);
    g.fill();
  }
  // dots
  for (const k of [-15, -10, -5, 0, 5, 10, 15].slice(1, 6)) {
    g.beginPath();
    g.arc(W / 2 + k * bw, py(2.13), 5, 0, 7);
    g.fill();
  }
  g.fillStyle = '#1c1410';
  g.fillRect(0, H - 14, W, 14);
  return tex(c, { aniso: 16 });
}

export function woodTexture(hue = 30, light = 52) {
  const [c, g] = canvas(512, 512);
  const r = rng(11);
  const n = 16;
  for (let i = 0; i < n; i++) {
    g.fillStyle = `hsl(${hue + r() * 6}, 48%, ${light + r() * 8}%)`;
    g.fillRect((i * 512) / n, 0, 512 / n + 1, 512);
    g.fillStyle = 'rgba(60,30,5,0.25)';
    g.fillRect((i * 512) / n, 0, 1, 512);
    for (let k = 0; k < 10; k++) {
      g.fillStyle = `rgba(80,40,10,${0.04 + r() * 0.06})`;
      g.fillRect((i * 512) / n + (r() * 512) / n, r() * 512, 1, 40 + r() * 160);
    }
  }
  const t = tex(c, { repeat: true });
  return t;
}

// Loud retro bowling-alley carpet.
export function carpetTexture() {
  const [c, g] = canvas(512, 512);
  const r = rng(23);
  g.fillStyle = '#17132e';
  g.fillRect(0, 0, 512, 512);
  const cols = ['#ff3d7f', '#27e0c8', '#ffd23f', '#7b5cff', '#ff8a3d'];
  for (let i = 0; i < 70; i++) {
    const x = r() * 512;
    const y = r() * 512;
    g.strokeStyle = g.fillStyle = cols[Math.floor(r() * cols.length)];
    g.lineWidth = 5;
    g.lineCap = 'round';
    const k = Math.floor(r() * 4);
    for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
      g.save();
      g.translate(x + ox, y + oy);
      g.rotate(r() * 6.3);
      g.beginPath();
      if (k === 0) {
        g.moveTo(-16, 0);
        g.bezierCurveTo(-6, -16, 6, 16, 16, 0);
        g.stroke();
      } else if (k === 1) {
        g.moveTo(0, -11);
        g.lineTo(10, 8);
        g.lineTo(-10, 8);
        g.closePath();
        g.stroke();
      } else if (k === 2) {
        g.arc(0, 0, 5, 0, 7);
        g.fill();
      } else {
        g.arc(0, 0, 11, 0, 4);
        g.stroke();
      }
      g.restore();
    }
  }
  return tex(c, { repeat: true });
}

export function wallTexture() {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#132a3a';
  g.fillRect(0, 0, 1024, 512);
  const bands = [['#ff3d7f', 300, 26], ['#ffd23f', 334, 16], ['#27e0c8', 358, 10]];
  for (const [col, y, h] of bands) {
    g.fillStyle = col;
    g.fillRect(0, y, 1024, h);
  }
  g.fillStyle = '#0d1d29';
  g.fillRect(0, 400, 1024, 112);
  return tex(c, { repeat: true });
}

const RED = '#d8263c';
const GREEN = '#17936a';
const CREAM = '#f1e2bf';
const BLACK = '#1b1b20';

export function boardTexture() {
  const S = 1024;
  const [c, g] = canvas(S, S);
  const px = (S / 2 - 6) / BOARD.rim; // pixels per metre
  const R = BOARD.radius * px;
  g.translate(S / 2, S / 2);
  g.fillStyle = '#121216';
  g.beginPath();
  g.arc(0, 0, BOARD.rim * px, 0, 7);
  g.fill();
  const ring = (r0, r1, a0, a1, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(0, 0, r1 * R, a0, a1);
    g.arc(0, 0, r0 * R, a1, a0, true);
    g.closePath();
    g.fill();
  };
  const step = Math.PI / 10;
  for (let i = 0; i < 20; i++) {
    const a0 = -Math.PI / 2 + (i - 0.5) * step;
    const a1 = a0 + step;
    const dark = i % 2 === 0;
    ring(BOARD.outerBull, BOARD.tripleIn, a0, a1, dark ? BLACK : CREAM);
    ring(BOARD.tripleOut, BOARD.doubleIn, a0, a1, dark ? BLACK : CREAM);
    ring(BOARD.tripleIn, BOARD.tripleOut, a0, a1, dark ? RED : GREEN);
    ring(BOARD.doubleIn, 1, a0, a1, dark ? RED : GREEN);
  }
  g.fillStyle = GREEN;
  g.beginPath();
  g.arc(0, 0, BOARD.outerBull * R, 0, 7);
  g.fill();
  g.fillStyle = RED;
  g.beginPath();
  g.arc(0, 0, BOARD.bull * R, 0, 7);
  g.fill();
  // wires
  g.strokeStyle = 'rgba(215,220,230,0.85)';
  g.lineWidth = 2;
  for (const f of [BOARD.bull, BOARD.outerBull, BOARD.tripleIn, BOARD.tripleOut, BOARD.doubleIn, 1]) {
    g.beginPath();
    g.arc(0, 0, f * R, 0, 7);
    g.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + (i - 0.5) * step;
    g.beginPath();
    g.moveTo(Math.cos(a) * BOARD.outerBull * R, Math.sin(a) * BOARD.outerBull * R);
    g.lineTo(Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02);
    g.stroke();
  }
  // numbers
  g.fillStyle = '#f4f0e6';
  g.font = `74px ${DISPLAY_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const nr = ((1 + BOARD.rim / BOARD.radius) / 2) * R;
  BOARD.order.forEach((n, i) => {
    const a = i * step;
    g.save();
    g.translate(Math.sin(a) * nr, -Math.cos(a) * nr);
    g.fillText(String(n), 0, 4);
    g.restore();
  });
  return tex(c, { aniso: 16 });
}

// Glow overlay for the segments in play. targets: [{ n }] | [{ ring: 'D' | 'T' }]
export function drawHighlight(c, targets) {
  const g = c.getContext('2d');
  const S = c.width;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, S, S);
  if (!targets.length) return;
  const R = (BOARD.radius / BOARD.rim) * (S / 2 - 3);
  g.translate(S / 2, S / 2);
  g.fillStyle = 'rgba(255,205,40,0.5)';
  g.strokeStyle = 'rgba(255,225,110,0.95)';
  g.lineWidth = 4;
  const step = Math.PI / 10;
  for (const t of targets) {
    g.beginPath();
    if (t.n === 25) g.arc(0, 0, BOARD.outerBull * R, 0, 7);
    else if (t.n) {
      const a = -Math.PI / 2 + (BOARD.order.indexOf(t.n) - 0.5) * step;
      g.arc(0, 0, R, a, a + step);
      g.arc(0, 0, BOARD.outerBull * R, a + step, a, true);
      g.closePath();
    } else {
      const [r0, r1] = t.ring === 'D' ? [BOARD.doubleIn, 1] : [BOARD.tripleIn, BOARD.tripleOut];
      g.arc(0, 0, r1 * R, 0, Math.PI * 2);
      g.arc(0, 0, r0 * R, Math.PI * 2, 0, true);
    }
    g.fill();
    g.stroke();
  }
}

// Ball skin. A custom pixel design can be passed later; for now a marbled house ball.
export function ballTexture({ base = '#2447c9', swirl = '#7fd4ff', dark = '#0e1c5c' } = {}) {
  const W = 512;
  const H = 256;
  const [c, g] = canvas(W, H);
  const r = rng(5);
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = 20 + r() * 60;
    const col = r() > 0.5 ? swirl : dark;
    for (const ox of [-W, 0, W]) {
      const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
      gr.addColorStop(0, col + 'aa');
      gr.addColorStop(1, col + '00');
      g.fillStyle = gr;
      g.save();
      g.translate(x + ox, y);
      g.scale(2.2, 0.7);
      g.translate(-x - ox, -y);
      g.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
      g.restore();
    }
  }
  // finger holes
  g.fillStyle = '#070912';
  for (const [x, y, s] of [[236, 96, 10], [276, 96, 10], [256, 136, 12]]) {
    g.beginPath();
    g.ellipse(x, y, s * 1.15, s, 0, 0, 7);
    g.fill();
  }
  return tex(c);
}

export function signTexture(text) {
  const [c, g] = canvas(1024, 256);
  g.font = `150px ${DISPLAY_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#ff3d7f';
  g.shadowBlur = 36;
  g.fillStyle = '#ff3d7f';
  g.fillText(text, 512, 138);
  g.shadowBlur = 12;
  g.fillStyle = '#ffe9f1';
  g.fillText(text, 512, 138);
  return tex(c);
}

export function guideTexture() {
  const [c, g] = canvas(64, 512);
  for (let i = 0; i < 8; i++) {
    const y = 512 - i * 64;
    g.fillStyle = `rgba(255,255,255,${0.95 - i * 0.11})`;
    g.beginPath();
    g.moveTo(32, y - 60);
    g.lineTo(60, y - 26);
    g.lineTo(60, y - 6);
    g.lineTo(32, y - 40);
    g.lineTo(4, y - 6);
    g.lineTo(4, y - 26);
    g.closePath();
    g.fill();
  }
  return tex(c);
}
