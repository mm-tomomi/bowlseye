import * as THREE from 'three';
import { GRID, PALETTE } from '../balls.js';
import { rng, DISPLAY_FONT } from './textures.js';

// Ball skins, painted on an equirectangular canvas: x wraps around the ball,
// y runs pole to pole. u = 0.25 faces the player at the line.
const W = 1024;
const H = 512;
const FRONT = W * 0.25;
const BACK = W * 0.75;

// draw something at x and again one wrap either side, so it tiles around the ball
const wrap = (x, fn) => [-W, 0, W].forEach((o) => fn(x + o));

function blobs(g, r, n, cols, size, alpha = 'aa') {
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = size * (0.4 + r());
    const col = cols[Math.floor(r() * cols.length)];
    wrap(x, (px) => {
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      gr.addColorStop(0, col + alpha);
      gr.addColorStop(1, col + '00');
      g.fillStyle = gr;
      g.save();
      g.translate(px, y);
      g.scale(2.2, 0.7);
      g.fillRect(-rad, -rad, rad * 2, rad * 2);
      g.restore();
    });
  }
}

function disc(g, x, y, rad, fill) {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, rad, 0, 7);
  g.fill();
}

const PAINT = {
  house(g, r) {
    g.fillStyle = '#2447c9';
    g.fillRect(0, 0, W, H);
    blobs(g, r, 30, ['#7fd4ff', '#0e1c5c'], 90);
    for (const [x, y, s] of [[BACK - 40, 190, 20], [BACK + 40, 190, 20], [BACK, 270, 24]]) disc(g, x, y, s, '#070912');
  },
  beach(g) {
    const cols = ['#ff3d7f', '#fff8ea', '#ffd23f', '#fff8ea', '#27e0c8', '#fff8ea'];
    cols.forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((i * W) / 6 - 1, 0, W / 6 + 2, H);
    });
    g.fillStyle = '#3a8dff';
    g.fillRect(0, 0, W, 46);
    g.fillRect(0, H - 46, W, 46);
  },
  melon(g, r) {
    g.fillStyle = '#2f8f3a';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#0f4a25';
    g.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const x = ((i + 0.5) * W) / 11;
      g.lineWidth = 26 + r() * 16;
      g.beginPath();
      for (let y = -10; y <= H + 10; y += 16) g.lineTo(x + Math.sin(y * 0.045 + i * 2) * 13 + (r() - 0.5) * 9, y);
      g.stroke();
    }
    blobs(g, r, 24, ['#b9e86a'], 50, '55');
  },
  meatball(g, r) {
    g.fillStyle = '#7a4326';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 420; i++) {
      const x = r() * W;
      const y = r() * H;
      const s = 7 + r() * 22;
      const c = ['#5d2f18', '#93552f', '#6b3a20', '#a66a3d'][Math.floor(r() * 4)];
      wrap(x, (px) => disc(g, px, y, s, c));
    }
    // sauce over the top, with drips
    g.fillStyle = '#c4281c';
    g.beginPath();
    g.moveTo(0, 0);
    for (let x = 0; x <= W; x += 32) g.lineTo(x, 120 + Math.sin(x * 0.049) * 32 + Math.sin(x * 0.0123 * 9) * 46);
    g.lineTo(W, 0);
    g.fill();
    for (let i = 0; i < 90; i++) disc(g, r() * W, r() * 150, 3 + r() * 3, '#f6e7b0');
    for (let i = 0; i < 40; i++) disc(g, r() * W, r() * H, 2 + r() * 2, '#2f6b2a');
  },
  eyeball(g, r) {
    g.fillStyle = '#f6f1e6';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#d8263c';
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      let x = r() * W;
      let y = r() * H;
      let a = r() * 7;
      g.lineWidth = 1.5 + r() * 3;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 9; k++) {
        a += (r() - 0.5) * 1.3;
        x += Math.cos(a) * 20;
        y += Math.sin(a) * 12;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    const iris = g.createRadialGradient(FRONT, H / 2, 20, FRONT, H / 2, 112);
    iris.addColorStop(0, '#27e0c8');
    iris.addColorStop(0.75, '#17936a');
    iris.addColorStop(1, '#0c4a3a');
    disc(g, FRONT, H / 2, 120, '#f6f1e6');
    disc(g, FRONT, H / 2, 112, iris);
    disc(g, FRONT, H / 2, 52, '#0b0b14');
    disc(g, FRONT + 34, H / 2 - 36, 17, '#ffffff');
  },
  moon(g, r) {
    g.fillStyle = '#b9bcc9';
    g.fillRect(0, 0, W, H);
    blobs(g, r, 30, ['#8d8fa3', '#d9dbe6'], 110, '88');
    for (let i = 0; i < 70; i++) {
      const x = r() * W;
      const y = 50 + r() * (H - 100);
      const s = 6 + r() * r() * 46;
      wrap(x, (px) => {
        disc(g, px, y, s, '#e4e6ef');
        disc(g, px + s * 0.08, y + s * 0.1, s * 0.86, '#7c7f93');
        disc(g, px + s * 0.16, y + s * 0.2, s * 0.62, '#9698aa');
      });
    }
  },
  eight(g) {
    g.fillStyle = '#0d0d14';
    g.fillRect(0, 0, W, H);
    for (const x of [FRONT, BACK]) {
      disc(g, x, H / 2, 104, '#fff8ea');
      g.fillStyle = '#0d0d14';
      g.font = `150px ${DISPLAY_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('8', x, H / 2 + 8);
    }
  },
  disco(g, r) {
    const n = 32;
    const s = W / n;
    for (let j = 0; j < H / s; j++)
      for (let i = 0; i < n; i++) {
        const l = 45 + r() * 50;
        g.fillStyle = `hsl(${200 + r() * 90} ${r() > 0.8 ? 70 : 12}% ${l}%)`;
        g.fillRect(i * s, j * s, s, s);
      }
    g.strokeStyle = '#11121c';
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath();
      g.moveTo(i * s, 0);
      g.lineTo(i * s, H);
      g.moveTo(0, i * s);
      g.lineTo(W, i * s);
      g.stroke();
    }
  },
};

const SURFACE = {
  beach: { roughness: 0.32 },
  melon: { roughness: 0.3 },
  meatball: { roughness: 0.85 },
  eyeball: { roughness: 0.08 },
  moon: { roughness: 0.9 },
  disco: { roughness: 0.14, metalness: 1, envMapIntensity: 2.2 },
};

// The player's pixel design, stamped on the front and the back.
function decal(g, design) {
  const cell = 15;
  const o = (GRID * cell) / 2;
  for (const cx of [FRONT, BACK])
    for (let i = 0; i < design.length; i++) {
      if (design[i] === '.') continue;
      g.fillStyle = PALETTE[parseInt(design[i], 16)];
      g.fillRect(cx - o + (i % GRID) * cell, H / 2 - o + Math.floor(i / GRID) * cell, cell + 0.5, cell + 0.5);
    }
}

const bases = new Map(); // painted once per ball, so the designer can redraw on every stroke

function base(id) {
  if (!bases.has(id)) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    (PAINT[id] || PAINT.house)(c.getContext('2d'), rng(11));
    bases.set(id, c);
  }
  return bases.get(id);
}

export function skinTexture({ id, design }) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.drawImage(base(id), 0, 0);
  if (design) decal(g, design);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export const skinSurface = (id) => ({ roughness: 0.16, metalness: 0, envMapIntensity: 0.9, ...SURFACE[id] });
