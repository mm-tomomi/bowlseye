import * as THREE from 'three';
import { LANE, RAMP, BOARD, PIT_FLOOR_Y } from '../config.js';
import { COURSES } from '../core/course.js';
import * as T from './textures.js';

// The surroundings of each course. A theme builder returns
//   { group, look, update?(dt, t) }
// where `look` sets the sky, fog, lights and the lane surface. Themes never change the
// lane's shape: the physics is identical everywhere.

export const PITCH = 3.1; // lane centre to lane centre
export const CEIL_Y = 5.4;
const WALL_X = PITCH * 2.5 + 0.2;
const BACK_Z = BOARD.z - 0.3;
const SIDE = PITCH / 2; // outer edge of the lane's frame

const std = (o) => new THREE.MeshStandardMaterial(o);
const basic = (o) => new THREE.MeshBasicMaterial(o);
const rng = T.rng;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function put(parent, geo, mat, x = 0, y = 0, z = 0, shadow = false) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  parent.add(m);
  return m;
}
function flat(parent, w, d, mat, x, y, z) {
  const m = put(parent, new THREE.PlaneGeometry(w, d), mat, x, y, z);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}
// scatter one geometry many times
function scatter(parent, geo, mat, list, shadow = false) {
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  list.forEach((it, i) => {
    q.setFromEuler(e.set(it.rx || 0, it.ry || 0, it.rz || 0));
    const s = it.s ?? 1;
    m4.compose(new THREE.Vector3(it.x, it.y, it.z), q, Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
    im.setMatrixAt(i, m4);
    if (it.c !== undefined) im.setColorAt(i, c.set(it.c));
  });
  im.castShadow = shadow;
  im.frustumCulled = false;
  parent.add(im);
  return im;
}
function lumpy(seed, detail = 1, squash = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const r = rng(seed);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(key)) seen.set(key, 0.78 + r() * 0.44);
    const k = seen.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * squash, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

// Sky dome, open ground either side of the lane, the approach, and the pit under the board.
function outdoors(g, { sky, side, approach, pit }) {
  const [c, x] = canvas(8, 256);
  const grad = x.createLinearGradient(0, 0, 0, 256);
  sky.forEach(([stop, col]) => grad.addColorStop(stop, col));
  x.fillStyle = grad;
  x.fillRect(0, 0, 8, 256);
  const dome = put(g, new THREE.SphereGeometry(105, 24, 16), basic({ map: tex(c), side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -1;
  const W = 60;
  // the side strips run from the foul line to the ramp; beyond that everything drops to pit level
  for (const s of [-1, 1]) flat(g, W, -RAMP.startZ, side, s * (SIDE + W / 2), 0, RAMP.startZ / 2);
  flat(g, W * 2 + PITCH, 40, approach, 0, 0, 20);
  flat(g, W * 2 + PITCH, 90, pit, 0, PIT_FLOOR_Y, RAMP.startZ - 45);
  for (const s of [-1, 1]) {
    const step = put(g, new THREE.PlaneGeometry(W, 0.4), side, s * (SIDE + W / 2), -0.2, RAMP.startZ);
    step.material.side = THREE.DoubleSide;
  }
}

// A backing panel so the board does not float.
function backdrop(g, panelMat, postMat, w = 4.4, h = 4.6) {
  put(g, new THREE.BoxGeometry(w, h, 0.25), panelMat, 0, BOARD.centerY + 0.15, BACK_Z + 0.02, true);
  for (const s of [-1, 1]) put(g, new THREE.CylinderGeometry(0.14, 0.14, h + 1.2, 12), postMat, s * (w / 2 + 0.1), BOARD.centerY - 0.3, BACK_Z + 0.02, true);
}

// ------------------------------------------------------------------ THE ALLEY
function alley({ spare }) {
  const g = new THREE.Group();
  const divider = std({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.3 });
  const chrome = std({ color: 0xd9dde4, roughness: 0.18, metalness: 0.9 });
  for (const k of [-2, -1, 1, 2]) {
    const n = spare.clone();
    n.position.x = k * PITCH;
    n.traverse((o) => (o.userData.shared = true)); // geometry and materials belong to the played lane
    g.add(n);
  }

  const width = WALL_X * 2;
  const approach = new THREE.Mesh(
    new THREE.PlaneGeometry(width, LANE.approach),
    std({ map: T.woodTexture(30, 56), roughness: 0.3, envMapIntensity: 0.45 }),
  );
  approach.material.map.repeat.set(width / 1.6, 1);
  approach.rotation.x = -Math.PI / 2;
  approach.position.z = LANE.approach / 2;
  approach.receiveShadow = true;
  g.add(approach);

  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(width, 9), std({ map: T.carpetTexture(), roughness: 0.95 }));
  carpet.material.map.repeat.set(width / 2.4, 9 / 2.4);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.z = LANE.approach + 4.5;
  g.add(carpet);

  const pit = new THREE.Mesh(new THREE.PlaneGeometry(width, RAMP.startZ - BACK_Z), std({ color: 0x0c0f18, roughness: 0.95 }));
  pit.rotation.x = -Math.PI / 2;
  pit.position.set(0, PIT_FLOOR_Y, (RAMP.startZ + BACK_Z) / 2);
  g.add(pit);

  const wallMat = std({ map: T.wallTexture(), roughness: 0.85 });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(width, CEIL_Y - PIT_FLOOR_Y), wallMat);
  backWall.position.set(0, (CEIL_Y + PIT_FLOOR_Y) / 2, BACK_Z);
  g.add(backWall);
  const sideMat = wallMat.clone();
  sideMat.map = wallMat.map.clone();
  sideMat.map.repeat.set(4, 1);
  const depth = LANE.approach + 9 - BACK_Z;
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(depth, CEIL_Y - PIT_FLOOR_Y), sideMat);
    w.rotation.y = -s * (Math.PI / 2);
    w.position.set(s * WALL_X, (CEIL_Y + PIT_FLOOR_Y) / 2, BACK_Z + depth / 2);
    g.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), std({ color: 0x0b0d14, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, CEIL_Y, BACK_Z + depth / 2);
  g.add(ceil);

  const panelGeo = new THREE.BoxGeometry(1.2, 0.05, 0.5);
  const panelMat = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
  const panels = new THREE.InstancedMesh(panelGeo, panelMat, 5 * 7);
  const m4 = new THREE.Matrix4();
  let pi = 0;
  for (let k = -2; k <= 2; k++)
    for (let j = 0; j < 7; j++) {
      m4.setPosition(k * PITCH, CEIL_Y - 0.03, 3 - j * 3.6);
      panels.setMatrixAt(pi++, m4);
    }
  g.add(panels);

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshBasicMaterial({ map: T.signTexture('BOWLSEYE'), transparent: true, fog: false }),
  );
  sign.position.set(0, 4.55, BACK_Z + 0.05);
  g.add(sign);

  // ball returns between the lanes
  const hoodMat = std({ color: 0xff3d7f, roughness: 0.35 });
  const ballCols = [0xffd23f, 0x27e0c8, 0x7b5cff, 0xff8a3d, 0x4cd964, 0xff3d7f];
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const rt = new THREE.Group();
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), hoodMat);
    hood.scale.set(1, 1.1, 1.5);
    hood.position.set(0, 0.12, 0.9);
    rt.add(hood);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 2.2), divider);
    base.position.set(0, 0.12, 1.9);
    rt.add(base);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.108, 20, 14),
        std({ color: ballCols[(i + Math.round(k * 2 + 3)) % 6], roughness: 0.2 }),
      );
      b.position.set(0, 0.33, 1.45 + i * 0.25);
      rt.add(b);
    }
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.3, 6), chrome);
      r.rotation.x = Math.PI / 2;
      r.position.set(s * 0.09, 0.25, 1.9);
      rt.add(r);
    }
    rt.position.set(k * PITCH, 0, 2.0);
    rt.traverse((o) => (o.castShadow = true));
    g.add(rt);
  }


  const p1 = new THREE.PointLight(0xff3d7f, 90, 18, 1.8);
  p1.position.set(-5, 3, BOARD.z + 2.5);
  const p2 = new THREE.PointLight(0x27e0c8, 90, 18, 1.8);
  p2.position.set(5, 3, BOARD.z + 2.5);
  g.add(p1, p2);

  return {
    group: g,
    look: { bg: 0x0a0d18, fog: [0x0a0d18, 42, 95], hemi: [0xfff0dc, 0x1a1c2c, 1.0], sun: [0xfff4e2, 1.5] },
  };
}

// ------------------------------------------------------------------ NORTH POLE
function iceLane() {
  const [c, g] = canvas(256, 2048);
  const r = rng(5);
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#a9d6f2');
  grad.addColorStop(0.5, '#d9f1ff');
  grad.addColorStop(1, '#a9d6f2');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 2048);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.12 + r() * 0.3})`;
    g.lineWidth = 0.6 + r() * 1.4;
    g.beginPath();
    const x = r() * 256;
    const y = r() * 2048;
    g.moveTo(x, y);
    g.lineTo(x + (r() - 0.5) * 50, y + 40 + r() * 240);
    g.stroke();
  }
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(90,150,200,${0.05 + r() * 0.08})`;
    g.beginPath();
    g.ellipse(r() * 256, r() * 2048, 20 + r() * 50, 40 + r() * 120, 0, 0, 7);
    g.fill();
  }
  g.fillStyle = '#e0303a';
  g.fillRect(0, 2048 - 8, 256, 8);
  return tex(c);
}

function winter() {
  const g = new THREE.Group();
  const r = rng(301);
  const snow = std({ color: 0xe9f2fc, roughness: 0.95 });
  outdoors(g, { sky: [[0, '#040818'], [0.45, '#0d1f45'], [0.5, '#2a4a7c'], [1, '#2a4a7c']], side: snow, approach: std({ color: 0xdbe7f5, roughness: 0.9 }), pit: std({ color: 0xcddcf0, roughness: 1 }) });

  // stars and moon
  const sp = [];
  for (let i = 0; i < 320; i++) {
    const a = r() * Math.PI * 2;
    const e = 0.08 + r() * 1.3;
    sp.push(Math.cos(a) * Math.cos(e) * 98, Math.sin(e) * 98, Math.sin(a) * Math.cos(e) * 98);
  }
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, fog: false }));
  g.add(stars);
  put(g, new THREE.SphereGeometry(5, 24, 16), basic({ color: 0xf7f3df, fog: false }), -34, 44, -82);

  // mountains
  const peak = std({ color: 0x9fb8d8, roughness: 1, flatShading: true });
  for (const [x, z, s] of [[-40, -78, 1.2], [-12, -86, 1.6], [22, -80, 1.3], [50, -70, 1], [-62, -60, 0.9]]) {
    const m = put(g, new THREE.ConeGeometry(17 * s, 22 * s, 6), peak, x, 10 * s - 0.4, z);
    m.rotation.y = x;
    put(g, new THREE.ConeGeometry(6.2 * s, 8 * s, 6), snow, x, 17 * s - 0.4, z).rotation.y = x;
  }

  // pines
  const trees = [];
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const z = 12 - r() * 50;
    trees.push({ x: side * (3.4 + r() * 15), y: z < RAMP.startZ ? PIT_FLOOR_Y : 0, z, s: 0.8 + r() * 1.1, ry: r() * 6 });
  }
  scatter(g, new THREE.CylinderGeometry(0.12, 0.16, 0.9, 8).translate(0, 0.45, 0), std({ color: 0x5a3b22, roughness: 0.9 }), trees, true);
  const pine = std({ color: 0x1f6b47, roughness: 0.85 });
  [[1.0, 1.3, 0.8], [0.78, 1.1, 1.55], [0.52, 0.95, 2.25]].forEach(([rad, h, y]) => {
    scatter(g, new THREE.ConeGeometry(rad, h, 9).translate(0, y + h / 2 - 0.2, 0), pine, trees, true);
    scatter(g, new THREE.ConeGeometry(rad * 0.62, h * 0.5, 9).translate(0, y + h * 0.75 - 0.17, 0), snow, trees);
  });

  // snow drifts along the lane
  const drifts = [];
  for (let i = 0; i < 44; i++) {
    const side = i % 2 ? 1 : -1;
    drifts.push({ x: side * (1.75 + r() * 1.6), y: 0.02, z: 2 - r() * 20, s: [0.35 + r() * 0.5, 0.14 + r() * 0.16, 0.4 + r() * 0.6] });
  }
  scatter(g, new THREE.SphereGeometry(1, 12, 8), snow, drifts);

  // candy canes strung with lights
  const [sc, sx] = canvas(64, 64);
  sx.fillStyle = '#fff';
  sx.fillRect(0, 0, 64, 64);
  sx.strokeStyle = '#e0303a';
  sx.lineWidth = 14;
  for (let k = -64; k < 128; k += 32) {
    sx.beginPath();
    sx.moveTo(k, 64);
    sx.lineTo(k + 64, 0);
    sx.stroke();
  }
  const stripe = tex(sc, true);
  stripe.repeat.set(1, 4);
  const cane = std({ map: stripe, roughness: 0.35 });
  const hookMap = stripe.clone();
  hookMap.repeat.set(3, 1);
  const hook = std({ map: hookMap, roughness: 0.35 });
  const bulbs = [];
  const cols = [0xff3d5a, 0xffd23f, 0x35e06a, 0x4aa8ff, 0xff8a3d];
  for (const s of [-1, 1])
    for (let k = 0; k < 6; k++) {
      const z = -1.2 - k * 3.4;
      put(g, new THREE.CylinderGeometry(0.055, 0.055, 1.7, 10), cane, s * 1.95, 0.85, z, true);
      const h = put(g, new THREE.TorusGeometry(0.17, 0.055, 8, 14, Math.PI), hook, s * (1.95 - 0.17), 1.7, z, true);
      h.rotation.y = 0;
      if (k < 5)
        for (let j = 1; j < 9; j++) {
          const u = j / 9;
          bulbs.push({ x: s * 1.61, y: 1.62 - Math.sin(u * Math.PI) * 0.42, z: z - u * 3.4, c: cols[(j + k) % 5] });
        }
    }
  const lights = scatter(g, new THREE.SphereGeometry(0.05, 8, 6), basic({ color: 0xffffff }), bulbs);

  // snowmen (one has been improvising)
  const coal = std({ color: 0x18181c, roughness: 0.6 });
  const carrot = std({ color: 0xff8a2a, roughness: 0.6 });
  [[-2.7, -3.2, 0.9], [2.75, -11.5, -1.1], [-2.6, -17.2, 0.7], [3.4, 2.6, -2.2]].forEach(([x, z, ry], i) => {
    const m = new THREE.Group();
    m.position.set(x, 0, z);
    m.rotation.y = ry;
    put(m, new THREE.SphereGeometry(0.42, 18, 14), snow, 0, 0.38, 0, true);
    put(m, new THREE.SphereGeometry(0.3, 18, 14), i === 1 ? std({ color: 0x2447c9, roughness: 0.15 }) : snow, 0, 0.95, 0, true);
    put(m, new THREE.SphereGeometry(0.21, 18, 14), snow, 0, 1.38, 0, true);
    put(m, new THREE.ConeGeometry(0.035, 0.22, 8), carrot, 0, 1.38, 0.3).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      put(m, new THREE.SphereGeometry(0.028, 8, 6), coal, s * 0.075, 1.44, 0.19);
      const arm = put(m, new THREE.CylinderGeometry(0.014, 0.014, 0.55, 5), std({ color: 0x4a3120, roughness: 1 }), s * 0.48, 1.08, 0);
      arm.rotation.z = s * (i === 3 ? -2.2 : -1.1);
    }
    if (i !== 1) {
      put(m, new THREE.CylinderGeometry(0.2, 0.2, 0.025, 16), coal, 0, 1.55, 0);
      put(m, new THREE.CylinderGeometry(0.13, 0.13, 0.22, 16), coal, 0, 1.66, 0, true);
    }
    put(m, new THREE.TorusGeometry(0.17, 0.045, 8, 16), std({ color: [0xe0303a, 0x27e0c8, 0xffd23f, 0x7b5cff][i], roughness: 0.8 }), 0, 1.22, 0).rotation.x = Math.PI / 2;
    g.add(m);
  });

  // the workshop
  const cabin = new THREE.Group();
  cabin.position.set(-7.5, 0, -9);
  cabin.rotation.y = 0.5;
  const wood = std({ color: 0x8a4f2c, roughness: 0.85 });
  put(cabin, new THREE.BoxGeometry(4, 2.4, 3.4), wood, 0, 1.2, 0, true);
  const roof = put(cabin, new THREE.ConeGeometry(3.4, 1.7, 4), snow, 0, 3.25, 0, true);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1, 1, 0.9);
  put(cabin, new THREE.BoxGeometry(0.6, 1.4, 0.6), std({ color: 0x9b3b32, roughness: 0.9 }), 1.1, 3.4, 0.3, true);
  const warm = basic({ color: 0xffd98a });
  for (const x of [-1.2, 1.2]) put(cabin, new THREE.PlaneGeometry(0.7, 0.7), warm, x, 1.35, 1.71);
  put(cabin, new THREE.PlaneGeometry(0.8, 1.5), std({ color: 0xc23a3a, roughness: 0.7 }), 0, 0.75, 1.71);
  put(cabin, new THREE.TorusGeometry(0.22, 0.06, 8, 16), pine, 0, 1.15, 1.74);
  g.add(cabin);
  const glow = new THREE.PointLight(0xffb05a, 30, 12, 1.8);
  glow.position.set(-5.8, 1.6, -7.6);
  g.add(glow);

  // presents by the approach
  [[-2.3, 1.2, 0x7b5cff], [-2.75, 1.5, 0xe0303a], [-2.45, 1.75, 0x27e0c8], [2.4, 0.9, 0xff8a3d], [2.7, 1.3, 0x35c05a]].forEach(([x, z, c], i) => {
    const s = 0.28 + (i % 3) * 0.08;
    const b = put(g, new THREE.BoxGeometry(s, s, s), std({ color: c, roughness: 0.6 }), x, s / 2, z, true);
    b.rotation.y = i;
    const rb = put(g, new THREE.BoxGeometry(s * 1.02, s * 1.02, s * 0.2), std({ color: 0xffd23f, roughness: 0.4 }), x, s / 2, z);
    rb.rotation.y = i;
  });

  backdrop(g, std({ color: 0x174f38, roughness: 0.8 }), cane);
  put(g, new THREE.BoxGeometry(4.7, 0.3, 0.5), snow, 0, BOARD.centerY + 2.55, BACK_Z + 0.05);

  // snowfall
  const N = 700;
  const fp = new Float32Array(N * 3);
  const fs = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    fp.set([(r() - 0.5) * 22, r() * 9, 8 - r() * 36], i * 3);
    fs[i] = 0.5 + r() * 0.9;
  }
  const [dc, dx] = canvas(32, 32);
  const dg = dx.createRadialGradient(16, 16, 0, 16, 16, 16);
  dg.addColorStop(0, 'rgba(255,255,255,1)');
  dg.addColorStop(1, 'rgba(255,255,255,0)');
  dx.fillStyle = dg;
  dx.fillRect(0, 0, 32, 32);
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(fp, 3)), new THREE.PointsMaterial({ map: tex(dc), size: 0.09, transparent: true, depthWrite: false }));
  flakes.frustumCulled = false;
  g.add(flakes);

  const col = new THREE.Color();
  let tick = -1;
  return {
    group: g,
    look: {
      bg: 0x0d1f45,
      fog: [0x2a4a7c, 30, 100],
      hemi: [0xcfe2ff, 0x33415e, 1.15],
      sun: [0xd6e6ff, 1.25],
      sunFrom: [-2.5, 9, 1.5],
      env: 0.6,
      laneMap: iceLane,
      laneRough: 0.07,
      divider: 0xdfeaf7,
    },
    update(dt, t) {
      for (let i = 0; i < N; i++) {
        let y = fp[i * 3 + 1] - fs[i] * dt;
        if (y < 0) y += 9;
        fp[i * 3 + 1] = y;
        fp[i * 3] += Math.sin(t * 0.8 + i) * 0.12 * dt;
      }
      flakes.geometry.attributes.position.needsUpdate = true;
      const k = Math.floor(t * 2.5);
      if (k !== tick) {
        tick = k;
        bulbs.forEach((b, i) => lights.setColorAt(i, col.set(b.c).multiplyScalar((i + k) % 3 ? 1 : 0.25)));
        lights.instanceColor.needsUpdate = true;
      }
    },
  };
}

// ------------------------------------------------------------------ ROCKSLIDE
function signDiamond() {
  const [c, g] = canvas(256, 256);
  g.translate(128, 128);
  g.rotate(Math.PI / 4);
  g.fillStyle = '#1b1b20';
  g.fillRect(-88, -88, 176, 176);
  g.fillStyle = '#ffc928';
  g.fillRect(-80, -80, 160, 160);
  g.rotate(-Math.PI / 4);
  g.fillStyle = '#1b1b20';
  // a cliff and some tumbling rocks
  g.beginPath();
  g.moveTo(-70, 40);
  g.lineTo(-70, -30);
  g.lineTo(-30, -62);
  g.lineTo(-18, 40);
  g.fill();
  for (const [x, y, s] of [[10, -22, 13], [36, 6, 10], [8, 22, 8], [44, 34, 12]]) {
    g.beginPath();
    g.arc(x, y, s, 0, 7);
    g.fill();
  }
  return tex(c);
}

function canyon() {
  const g = new THREE.Group();
  const r = rng(402);
  const sand = std({ color: 0xd9a066, roughness: 1 });
  outdoors(g, { sky: [[0, '#2b2466'], [0.3, '#8a3f7a'], [0.44, '#f0803f'], [0.5, '#ffd27a'], [1, '#ffd27a']], side: sand, approach: std({ color: 0xcf9258, roughness: 1 }), pit: std({ color: 0xb87a48, roughness: 1 }) });
  put(g, new THREE.SphereGeometry(8, 24, 16), basic({ color: 0xfff1b8, fog: false }), 26, 9, -96);

  // canyon walls
  const reds = [0xb5562f, 0xc4683a, 0x9e4a2b, 0xd27a45, 0xa8522f];
  const geos = [0, 1, 2, 3].map((i) => lumpy(50 + i, 1, 1));
  const wall = std({ roughness: 1, flatShading: true });
  const chunks = [];
  for (const s of [-1, 1])
    for (let k = 0; k < 17; k++) {
      const z = 14 - k * 3.4 + (r() - 0.5);
      const h = 5 + r() * 7;
      chunks.push({ gi: k % 4, x: s * (7.2 + r() * 2.2), y: h * 0.42 - 0.5, z, s: [3 + r() * 2, h, 2.4 + r() * 1.6], ry: r() * 6, c: reds[Math.floor(r() * 5)] });
      chunks.push({ gi: (k + 2) % 4, x: s * (11.5 + r() * 3), y: h * 0.8, z: z + 1, s: [4 + r() * 2, h * 1.7, 3 + r() * 2], ry: r() * 6, c: reds[Math.floor(r() * 5)] });
      if (k % 3 === 0) chunks.push({ gi: k % 4, x: s * (4.6 + r() * 1.2), y: 0.25, z: z - 1, s: [0.7 + r() * 0.6, 0.6 + r() * 0.5, 0.7 + r() * 0.6], ry: r() * 6, c: reds[Math.floor(r() * 5)] });
    }
  for (let k = 0; k < 9; k++) {
    const h = 9 + r() * 8;
    chunks.push({ gi: k % 4, x: -18 + k * 4.5, y: h * 0.45 - 1, z: BACK_Z - 6 - r() * 3, s: [3.6, h, 3.2], ry: r() * 6, c: reds[k % 5] });
  }
  for (let i = 0; i < 4; i++) scatter(g, geos[i], wall, chunks.filter((c) => c.gi === i), true);
  // far mesas
  const mesa = std({ color: 0x8f4a3a, roughness: 1, flatShading: true });
  for (const [x, z, w, h] of [[-48, -70, 16, 14], [38, -84, 22, 18], [70, -40, 14, 11], [-70, -30, 12, 13]]) put(g, new THREE.CylinderGeometry(w * 0.8, w, h, 7), mesa, x, h / 2 - 0.4, z);

  // pebbles
  const peb = [];
  for (let i = 0; i < 70; i++) peb.push({ x: (i % 2 ? 1 : -1) * (1.7 + r() * 4), y: 0.05, z: 6 - r() * 24, s: 0.05 + r() * 0.13, ry: r() * 6, c: reds[i % 5] });
  scatter(g, geos[0], wall, peb, true);

  // cacti
  const green = std({ color: 0x4f9a4a, roughness: 0.8 });
  const hatMat = std({ color: 0x8a5a2b, roughness: 0.8 });
  [[-2.4, -2.2], [2.5, -6.5], [-3.3, -9.5], [2.3, -13.6], [-2.5, -16], [3.6, 1.8], [-4.2, 3], [4.4, -18]].forEach(([x, z], i) => {
    const c = new THREE.Group();
    const h = 1.1 + (i % 3) * 0.35;
    c.position.set(x, 0, z);
    c.rotation.y = i * 1.3;
    put(c, new THREE.CapsuleGeometry(0.19, h, 5, 12), green, 0, h / 2 + 0.15, 0, true);
    for (const s of [-1, 1]) {
      const y = h * (s > 0 ? 0.55 : 0.4);
      put(c, new THREE.CapsuleGeometry(0.1, 0.22, 4, 10), green, s * 0.3, y, 0, true).rotation.z = Math.PI / 2;
      put(c, new THREE.CapsuleGeometry(0.1, 0.4, 4, 10), green, s * 0.45, y + 0.28, 0, true);
    }
    if (i % 3 === 0) {
      // howdy
      put(c, new THREE.CylinderGeometry(0.4, 0.4, 0.03, 18), hatMat, 0, h + 0.4, 0, true);
      put(c, new THREE.CylinderGeometry(0.17, 0.22, 0.24, 14), hatMat, 0, h + 0.52, 0, true);
      for (const s of [-1, 1]) put(c, new THREE.SphereGeometry(0.035, 8, 6), std({ color: 0x15151a }), s * 0.07, h + 0.12, 0.185);
    }
    g.add(c);
  });

  // warning sign nobody reads
  const post = std({ color: 0x777c84, roughness: 0.5, metalness: 0.6 });
  put(g, new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), post, 1.95, 0.75, -1.4, true);
  const sg = put(g, new THREE.PlaneGeometry(0.75, 0.75), basic({ map: signDiamond(), transparent: true }), 1.95, 1.55, -1.37);
  sg.rotation.y = -0.25;

  backdrop(g, std({ map: T.woodTexture(24, 38), roughness: 0.9 }), std({ color: 0x5a3b22, roughness: 0.9 }));

  // vultures waiting for something to go wrong
  const dark = std({ color: 0x2a2224, roughness: 0.9, side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.18, 0, 0, 0.22, 1.1, 0, 0.05], 3));
  wingGeo.computeVertexNormals();
  const birds = [0, 1, 2].map((i) => {
    const b = new THREE.Group();
    put(b, new THREE.ConeGeometry(0.12, 0.6, 6).rotateX(Math.PI / 2), dark);
    const wl = put(b, wingGeo, dark);
    const wr = put(b, wingGeo, dark);
    wr.scale.x = -1;
    b.userData = { wl, wr, r: 5 + i * 2.5, h: 7 + i * 1.4, sp: 0.35 - i * 0.07, ph: i * 2.1 };
    g.add(b);
    return b;
  });

  // tumbleweeds
  const weed = new THREE.MeshBasicMaterial({ color: 0xb08a55, wireframe: true });
  const weeds = [0, 1, 2].map((i) => {
    const w = put(g, new THREE.IcosahedronGeometry(0.32 + i * 0.06, 1), weed, 0, 0.35, 0);
    w.userData = { z: 5.5 - i * 0.2 + (i === 2 ? -30 : 0), sp: 1.1 + i * 0.5, ph: i * 9 };
    return w;
  });

  return {
    group: g,
    look: {
      bg: 0xf0803f,
      fog: [0xe8935a, 34, 120],
      hemi: [0xffdcb0, 0x7a4424, 1.15],
      sun: [0xffb46b, 2.1],
      sunFrom: [3.5, 7, -1.5],
      env: 0.35,
      lane: 0xffe2bd,
      laneRough: 0.4,
      divider: 0xb5754a,
    },
    update(dt, t) {
      for (const b of birds) {
        const u = b.userData;
        const a = t * u.sp + u.ph;
        b.position.set(Math.cos(a) * u.r, u.h + Math.sin(a * 2) * 0.4, -9 + Math.sin(a) * u.r);
        b.rotation.y = -a;
        const f = Math.sin(t * 3 + u.ph) * 0.45;
        u.wl.rotation.z = f;
        u.wr.rotation.z = -f;
      }
      for (const w of weeds) {
        const u = w.userData;
        const x = ((t * u.sp + u.ph) % 26) - 13;
        w.position.set(x, 0.35 + Math.abs(Math.sin(t * 3 + u.ph)) * 0.25 + (u.z < RAMP.startZ ? PIT_FLOOR_Y : 0), u.z);
        w.rotation.z = -x * 2.6;
      }
    },
  };
}

// ------------------------------------------------------------------ RUSH HOUR
function roadLane() {
  const W = 256;
  const H = 4096;
  const [c, g] = canvas(W, H);
  const r = rng(9);
  g.fillStyle = '#3a3c42';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    g.fillRect(r() * W, r() * H, 2, 2);
  }
  const py = (m) => H - (m / LANE.length) * H;
  g.fillStyle = '#f2f2ee';
  g.fillRect(4, 0, 5, H);
  g.fillRect(W - 9, 0, 5, H);
  g.fillStyle = '#ffc928';
  for (let m = 0.4; m < LANE.length; m += 1.5) g.fillRect(W / 2 - 3, py(m + 0.8), 6, py(m) - py(m + 0.8));
  // zebra crossings where people cross
  g.fillStyle = '#f2f2ee';
  for (const z of COURSES.city.slots.slice(0, COURSES.city.base)) for (let k = 0; k < 6; k++) g.fillRect(18 + k * 39, py(-z + 0.5), 24, py(-z - 0.5) - py(-z + 0.5));
  g.fillRect(0, H - 16, W, 16);
  return tex(c);
}

function facade(seed, base) {
  const [c, g] = canvas(128, 256);
  const [e, eg] = canvas(128, 256);
  const r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 256);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 6; x++) {
      const lit = r() < 0.3;
      const col = lit ? (r() < 0.7 ? '#ffd98a' : '#bfe4ff') : '#141824';
      g.fillStyle = col;
      g.fillRect(8 + x * 20, 6 + y * 16, 13, 9);
      if (lit) {
        eg.fillStyle = col;
        eg.fillRect(8 + x * 20, 6 + y * 16, 13, 9);
      }
    }
  return [tex(c, true), tex(e, true)];
}

function city() {
  const g = new THREE.Group();
  const r = rng(503);
  const [tc, tg] = canvas(128, 128);
  tg.fillStyle = '#666a73';
  tg.fillRect(0, 0, 128, 128);
  tg.strokeStyle = '#4f535c';
  tg.lineWidth = 3;
  tg.strokeRect(0, 0, 128, 128);
  const tiles = tex(tc, true);
  tiles.repeat.set(60, 18);
  const pave = std({ map: tiles, roughness: 0.9 });
  const plaza = tiles.clone();
  plaza.repeat.set(120, 40);
  outdoors(g, { sky: [[0, '#0d1230'], [0.32, '#3a2c66'], [0.45, '#c2577a'], [0.5, '#ff9a5c'], [1, '#ff9a5c']], side: pave, approach: std({ map: plaza, roughness: 0.9 }), pit: std({ color: 0x2b2d33, roughness: 1 }) });

  // buildings
  const bases = ['#2c3247', '#3b3340', '#28363a', '#40382f', '#2a2f3d'];
  const skins = bases.map((b, i) => facade(60 + i, b));
  const tower = (x, z, w, d, h, i) => {
    const [map, em] = skins[i % skins.length];
    const m = map.clone();
    const e = em.clone();
    for (const t of [m, e]) t.repeat.set(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 8)));
    const mat = std({ map: m, emissiveMap: e, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.8 });
    const top = std({ color: 0x1c1f29, roughness: 0.9 });
    const b = put(g, new THREE.BoxGeometry(w, h, d), [mat, mat, top, top, mat, mat], x, h / 2 - 0.4, z);
    if (i % 3 === 0) put(g, new THREE.CylinderGeometry(0.7, 0.7, 1.3, 10), std({ color: 0x5a4636, roughness: 0.9 }), x, h + 0.4, z);
    else put(g, new THREE.BoxGeometry(1.4, 0.7, 1.1), top, x + 0.6, h, z - 0.4);
    return b;
  };
  let n = 0;
  for (const s of [-1, 1]) {
    let z = 16;
    while (z > -40) {
      const d = 5 + r() * 3;
      const w = 5 + r() * 3;
      tower(s * (9.5 + w / 2 + r() * 1.5), z - d / 2, w, d, 7 + r() * 10, n++);
      if (r() < 0.6) tower(s * (20 + r() * 4), z - d / 2, 7, d, 18 + r() * 16, n++);
      z -= d + 0.4;
    }
  }
  for (let k = 0; k < 5; k++) tower(-16 + k * 8, BACK_Z - 12 - (k % 2) * 4, 7.6, 6, 12 + r() * 14, n++);

  // street lamps
  const steel = std({ color: 0x2a2d35, roughness: 0.5, metalness: 0.6 });
  const lampGlow = basic({ color: 0xffe2a8 });
  for (const s of [-1, 1])
    for (let k = 0; k < 4; k++) {
      const z = -2.2 - k * 5 - (s > 0 ? 2.5 : 0);
      put(g, new THREE.CylinderGeometry(0.04, 0.06, 3.2, 8), steel, s * 2.0, 1.6, z, true);
      put(g, new THREE.BoxGeometry(0.75, 0.05, 0.07), steel, s * 1.66, 3.2, z);
      put(g, new THREE.BoxGeometry(0.3, 0.07, 0.16), steel, s * 1.3, 3.17, z);
      put(g, new THREE.SphereGeometry(0.07, 10, 8), lampGlow, s * 1.3, 3.11, z);
    }
  for (const [x, z] of [[-1.3, -7.2], [1.3, -14.7]]) {
    const l = new THREE.PointLight(0xffc98a, 14, 9, 1.6);
    l.position.set(x, 3, z);
    g.add(l);
  }

  // taxis stuck in it
  const yellow = std({ color: 0xffc21a, roughness: 0.35 });
  const glass = std({ color: 0x1a2230, roughness: 0.15 });
  const tyre = std({ color: 0x15151a, roughness: 0.8 });
  [[-3.6, -4.5, 0], [-3.6, -9.4, 0], [3.7, -11, Math.PI], [5.6, 2.2, Math.PI], [-3.6, -15.5, 0]].forEach(([x, z, ry], i) => {
    const car = new THREE.Group();
    car.position.set(x, 0.05, z);
    car.rotation.y = ry;
    put(car, new THREE.BoxGeometry(1.6, 0.5, 3.7), i === 2 ? std({ color: 0x3b7bd9, roughness: 0.35 }) : yellow, 0, 0.5, 0, true);
    put(car, new THREE.BoxGeometry(1.4, 0.45, 1.9), glass, 0, 0.95, 0.1, true);
    put(car, new THREE.BoxGeometry(0.5, 0.14, 0.2), basic({ color: 0xfff3c0 }), 0, 1.24, 0.1);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) put(car, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14).rotateZ(Math.PI / 2), tyre, sx * 0.78, 0.3, sz * 1.2);
      put(car, new THREE.BoxGeometry(0.3, 0.12, 0.05), basic({ color: 0xff3b30 }), sx * 0.55, 0.55, 1.86);
      put(car, new THREE.BoxGeometry(0.3, 0.12, 0.05), basic({ color: 0xfff6d8 }), sx * 0.55, 0.55, -1.86);
    }
    g.add(car);
  });

  // street furniture
  const hyd = std({ color: 0xd8343f, roughness: 0.5 });
  put(g, new THREE.CylinderGeometry(0.09, 0.11, 0.45, 10), hyd, 1.95, 0.27, -6.2, true);
  put(g, new THREE.SphereGeometry(0.1, 10, 8), hyd, 1.95, 0.5, -6.2);
  put(g, new THREE.CylinderGeometry(0.045, 0.045, 0.34, 8).rotateZ(Math.PI / 2), hyd, 1.95, 0.33, -6.2);
  put(g, new THREE.CylinderGeometry(0.2, 0.17, 0.6, 12), std({ color: 0x2f6b4a, roughness: 0.7 }), -1.95, 0.35, -12, true);

  // a traffic light everyone ignores
  put(g, new THREE.CylinderGeometry(0.045, 0.045, 2.6, 8), steel, -1.95, 1.3, -0.5, true);
  put(g, new THREE.BoxGeometry(0.26, 0.72, 0.2), steel, -1.95, 2.5, -0.5, true);
  const lamps = [0xff3b30, 0xffc21a, 0x35e06a].map((c, i) => {
    const m = basic({ color: c });
    put(g, new THREE.SphereGeometry(0.075, 10, 8), m, -1.95, 2.72 - i * 0.22, -0.39);
    return [m, new THREE.Color(c)];
  });

  backdrop(g, std({ color: 0x1c1f29, roughness: 0.6 }), steel, 4.6, 4.8);

  return {
    group: g,
    look: {
      bg: 0x3a2c66,
      fog: [0x6b4a7a, 30, 110],
      hemi: [0xb8c4ff, 0x35323c, 1.1],
      sun: [0xffc49a, 1.5],
      sunFrom: [3, 8, -2],
      env: 0.45,
      laneMap: roadLane,
      laneRough: 0.75,
      divider: 0x9a9da3,
    },
    update(dt, t) {
      const on = [0, 0, 0, 0, 1, 2, 2, 2][Math.floor(t / 1.4) % 8];
      lamps.forEach(([m, c], i) => m.color.copy(c).multiplyScalar(i === on ? 1 : 0.15));
    },
  };
}

export const THEMES = { alley, winter, canyon, city };
