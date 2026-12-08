import * as THREE from 'three';
import { LANE } from '../config.js';
import { obstacleAt } from '../core/course.js';
import { rng } from './textures.js';

// Everything that moves on the lane: elves, office workers, runaway pins, falling rocks,
// the coin, the bumper glow spot and the puffs of debris. Purely visual: positions come
// from core/course.js, so what you see is what the physics collides with.

const std = (o) => new THREE.MeshStandardMaterial(o);
const part = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};
const pivot = (x, y, z, ...kids) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (kids.length) g.add(...kids);
  return g;
};

const SKIN = [0xf2c9a0, 0xd9a273, 0x9c6b45, 0xf7d7bd];

// ---- builders: each returns { root, limbs } facing +x (the direction of travel) ----

function buildElf(i) {
  const r = rng(100 + i);
  const green = std({ color: [0x2fae4e, 0x1f9a5c, 0x3bbf3f][i % 3], roughness: 0.7 });
  const red = std({ color: 0xe0303a, roughness: 0.6 });
  const white = std({ color: 0xffffff, roughness: 0.9 });
  const skin = std({ color: SKIN[i % 4], roughness: 0.7 });
  const dark = std({ color: 0x1b1b22, roughness: 0.5 });
  const gold = std({ color: 0xffd23f, roughness: 0.3, metalness: 0.7 });
  const root = new THREE.Group();

  const leg = (s) => {
    const shoe = part(new THREE.SphereGeometry(0.06, 10, 8), red, 0.035, -0.17, 0);
    shoe.scale.set(1.6, 0.8, 1);
    const tip = part(new THREE.ConeGeometry(0.028, 0.09, 8), red, 0.14, -0.13, 0);
    tip.rotation.z = -0.6;
    const bell = part(new THREE.SphereGeometry(0.018, 8, 6), gold, 0.17, -0.09, 0);
    return pivot(0, 0.2, s * 0.06, part(new THREE.CapsuleGeometry(0.035, 0.1, 3, 8), white, 0, -0.08, 0), shoe, tip, bell);
  };
  const legL = leg(-1);
  const legR = leg(1);

  const body = part(new THREE.CapsuleGeometry(0.115, 0.1, 4, 14), green, 0, 0.33, 0);
  const belt = part(new THREE.CylinderGeometry(0.122, 0.122, 0.04, 16), dark, 0, 0.29, 0);
  const buckle = part(new THREE.BoxGeometry(0.02, 0.05, 0.06), gold, 0.12, 0.29, 0);
  const collar = part(new THREE.ConeGeometry(0.13, 0.07, 8), red, 0, 0.42, 0);

  const arm = (s) => {
    const a = pivot(0, 0.41, s * 0.12, part(new THREE.CapsuleGeometry(0.028, 0.11, 3, 8), green, 0, -0.07, 0), part(new THREE.SphereGeometry(0.034, 8, 6), white, 0, -0.15, 0));
    a.rotation.x = s * -0.35;
    return a;
  };
  const armL = arm(-1);
  const armR = arm(1);

  const head = new THREE.Group();
  head.position.set(0, 0.56, 0);
  head.add(part(new THREE.SphereGeometry(0.105, 18, 14), skin));
  for (const s of [-1, 1]) {
    const ear = part(new THREE.ConeGeometry(0.03, 0.13, 8), skin, -0.01, 0.02, s * 0.12);
    ear.rotation.x = s * 1.15;
    const eye = part(new THREE.SphereGeometry(0.014, 8, 6), dark, 0.095, 0.02, s * 0.04);
    const cheek = part(new THREE.SphereGeometry(0.02, 8, 6), std({ color: 0xff8f9a, roughness: 0.8 }), 0.085, -0.02, s * 0.065);
    head.add(ear, eye, cheek);
  }
  head.add(part(new THREE.SphereGeometry(0.02, 8, 6), std({ color: 0xff6f6f, roughness: 0.6 }), 0.108, -0.005, 0));
  const hat = new THREE.Group();
  hat.position.y = 0.075;
  hat.rotation.z = 0.25;
  hat.add(part(new THREE.TorusGeometry(0.092, 0.024, 8, 18).rotateX(Math.PI / 2), white, 0, 0, 0));
  hat.add(part(new THREE.ConeGeometry(0.09, 0.26, 14), i % 2 ? red : green, 0, 0.13, 0));
  hat.add(part(new THREE.SphereGeometry(0.035, 10, 8), white, 0, 0.27, 0));
  head.add(hat);

  root.add(legL, legR, body, belt, buckle, collar, armL, armR, head);
  // every other elf is hauling a present
  if (i % 2 === 0) {
    const gift = pivot(0, 0.78, 0);
    gift.add(part(new THREE.BoxGeometry(0.16, 0.13, 0.16), std({ color: [0x7b5cff, 0xff8a3d, 0x27e0c8][i % 3], roughness: 0.6 })));
    gift.add(part(new THREE.BoxGeometry(0.165, 0.135, 0.035), gold));
    gift.add(part(new THREE.BoxGeometry(0.035, 0.135, 0.165), gold));
    root.add(gift);
    armL.rotation.set(0, 0, 2.7);
    armR.rotation.set(0, 0, 2.7);
    return { root, legL, legR, head, stride: 16, lift: 0.03 + r() * 0.02 };
  }
  return { root, legL, legR, armL, armR, head, stride: 16, lift: 0.03 + r() * 0.02 };
}

function buildWorker(i) {
  const suit = std({ color: [0x2a3550, 0x3d3f47, 0x4a3a2e, 0x1f2a2a][i % 4], roughness: 0.75 });
  const shirt = std({ color: 0xf4f4f4, roughness: 0.8 });
  const tie = std({ color: [0xd8343f, 0x27a0e0, 0xffc233][i % 3], roughness: 0.6 });
  const skin = std({ color: SKIN[(i + 1) % 4], roughness: 0.7 });
  const hair = std({ color: [0x2b1d14, 0x8a5a2b, 0x1a1a1a, 0xb9b3a8][i % 4], roughness: 0.9 });
  const dark = std({ color: 0x15151a, roughness: 0.45 });
  const root = new THREE.Group();

  const leg = (s) =>
    pivot(
      0,
      0.62,
      s * 0.085,
      part(new THREE.CapsuleGeometry(0.06, 0.44, 4, 10), suit, 0, -0.29, 0),
      part(new THREE.BoxGeometry(0.2, 0.07, 0.1), dark, 0.04, -0.585, 0),
    );
  const legL = leg(-1);
  const legR = leg(1);

  const torso = part(new THREE.CapsuleGeometry(0.17, 0.3, 5, 16), suit, 0, 0.9, 0);
  torso.scale.set(0.8, 1, 1);
  const front = part(new THREE.BoxGeometry(0.02, 0.3, 0.11), shirt, 0.13, 0.98, 0);
  const tieM = part(new THREE.BoxGeometry(0.02, 0.26, 0.045), tie, 0.142, 0.96, 0);

  const arm = (s) => pivot(0, 1.13, s * 0.2, part(new THREE.CapsuleGeometry(0.048, 0.36, 4, 10), suit, 0, -0.2, 0), part(new THREE.SphereGeometry(0.05, 10, 8), skin, 0, -0.43, 0));
  const armL = arm(-1);
  const armR = arm(1);
  // briefcase in one hand
  const caseM = part(new THREE.BoxGeometry(0.34, 0.24, 0.08), std({ color: 0x6b4423, roughness: 0.5 }), 0, -0.6, 0);
  armL.add(caseM, part(new THREE.TorusGeometry(0.045, 0.012, 6, 12), dark, 0, -0.47, 0));
  // the other holds a phone or a coffee up to the face
  armR.rotation.z = 2.2;
  armR.rotation.x = -0.35;
  if (i % 2) armR.add(part(new THREE.BoxGeometry(0.02, 0.13, 0.07), dark, 0.04, -0.5, 0));
  else {
    armR.add(part(new THREE.CylinderGeometry(0.04, 0.03, 0.11, 12), shirt, 0, -0.52, 0));
    armR.add(part(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 12), std({ color: 0x7a4a22, roughness: 0.6 }), 0, -0.585, 0));
  }

  const head = new THREE.Group();
  head.position.set(0.01, 1.36, 0);
  head.rotation.z = -0.22; // nose in the phone
  head.add(part(new THREE.SphereGeometry(0.125, 18, 14), skin));
  const cap = part(new THREE.SphereGeometry(0.132, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, -0.012, 0.012, 0);
  cap.rotation.z = 0.25;
  head.add(cap);
  for (const s of [-1, 1]) {
    head.add(part(new THREE.SphereGeometry(0.016, 8, 6), dark, 0.115, 0.015, s * 0.045));
    if (i % 3 === 0) head.add(part(new THREE.TorusGeometry(0.03, 0.006, 6, 14).rotateY(Math.PI / 2), dark, 0.118, 0.015, s * 0.045));
  }
  root.add(legL, legR, torso, front, tieM, armL, armR, head);
  return { root, legL, legR, armL, head, stride: 7.5, lift: 0.02 };
}

function buildPin(i) {
  const white = std({ color: 0xfaf7f0, roughness: 0.25 });
  const red = std({ color: 0xe0303a, roughness: 0.4 });
  const dark = std({ color: 0x15151a, roughness: 0.4 });
  const root = new THREE.Group();
  const prof = [
    [0.0, 0.0], [0.05, 0.0], [0.07, 0.06], [0.078, 0.14], [0.066, 0.24], [0.04, 0.31], [0.032, 0.36], [0.042, 0.41], [0.04, 0.45], [0.02, 0.475], [0, 0.48],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const body = part(new THREE.LatheGeometry(prof, 20), white, 0, 0.13, 0);
  root.add(body);
  for (const y of [0.455, 0.485]) root.add(part(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 16), red, 0, y, 0));
  const leg = (s) => pivot(0, 0.14, s * 0.035, part(new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6), dark, 0, -0.055, 0), part(new THREE.SphereGeometry(0.03, 8, 6), red, 0.02, -0.115, 0));
  const legL = leg(-1);
  const legR = leg(1);
  for (const s of [-1, 1]) {
    root.add(part(new THREE.SphereGeometry(0.022, 10, 8), white, 0.062, 0.36 + (i % 2) * 0.01, s * 0.026));
    root.add(part(new THREE.SphereGeometry(0.01, 8, 6), dark, 0.081, 0.36, s * 0.026));
  }
  root.add(legL, legR);
  return { root, legL, legR, stride: 20, lift: 0.025 };
}

function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const r = rng(seed);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!seen.has(key)) seen.set(key, 0.82 + r() * 0.36);
    const k = seen.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

function buildRock(i, r) {
  const mat = std({ color: [0x9a6b4f, 0x8a5a44, 0xa8785a][i % 3], roughness: 0.95, flatShading: true });
  const rock = part(rockGeometry(40 + i), mat);
  rock.scale.setScalar(r * 1.12);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32), new THREE.MeshBasicMaterial({ color: 0xff4a3d, transparent: true, depthWrite: false }));
  for (const m of [shadow, ring]) {
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 2;
  }
  shadow.position.y = 0.006;
  ring.position.y = 0.008;
  const root = new THREE.Group();
  root.add(rock, shadow, ring);
  return { root, rock, shadow, ring };
}

const BUILD = { elf: buildElf, worker: buildWorker, pin: buildPin };

// ---- debris puffs ----
const PUFF = {
  smash: [0xffffff, 0xe0303a, 0x2fae4e, 0xffd23f],
  block: [0xffffff, 0xf4f4f4, 0xd9d2c0],
  pin: [0xffffff, 0xe0303a],
  rock: [0xcfa27e, 0x9a6b4f, 0xe0c2a0],
  coin: [0xffd23f, 0xfff3b0, 0xffb300],
  glow: [0xffd23f, 0xfff3b0, 0x27e0c8],
};
const MAX_PUFF = 96;

export function buildActors(scene) {
  const root = new THREE.Group();
  scene.add(root);
  let actors = [];
  let course = null;

  // coin
  const coin = new THREE.Group();
  const coinMat = std({ color: 0xffc933, roughness: 0.25, metalness: 0.85, emissive: 0x6b4a00, emissiveIntensity: 0.5, transparent: true });
  const disc = part(new THREE.CylinderGeometry(0.13, 0.13, 0.028, 28).rotateX(Math.PI / 2), coinMat);
  const rim = part(new THREE.TorusGeometry(0.128, 0.016, 8, 28), coinMat);
  const boss = part(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16).rotateX(Math.PI / 2), coinMat);
  coin.add(disc, rim, boss);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.24, 32), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, depthWrite: false }));
  halo.rotation.x = -Math.PI / 2;
  halo.renderOrder = 2;
  coin.visible = halo.visible = false;
  root.add(coin, halo);

  // bumper glow spot
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe15a });
  const glowHalo = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.3, depthWrite: false });
  const glow = new THREE.Group();
  glow.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 1, 4, 12).rotateX(Math.PI / 2), glowMat));
  glow.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 1, 4, 12).rotateX(Math.PI / 2), glowHalo));
  const glowLight = new THREE.PointLight(0xffd23f, 4, 3, 1.5);
  glowLight.position.set(0, 0.3, 0);
  glow.add(glowLight);
  glow.visible = false;
  root.add(glow);

  // puffs
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), MAX_PUFF);
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  puffs.frustumCulled = false;
  const P = Array.from({ length: MAX_PUFF }, () => ({ life: 0 }));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < MAX_PUFF; i++) {
    puffs.setMatrixAt(i, m4.makeScale(0, 0, 0));
    puffs.setColorAt(i, col.set(0xffffff));
  }
  root.add(puffs);
  let next = 0;

  const clear = () => {
    for (const a of actors) {
      root.remove(a.root);
      a.root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    }
    actors = [];
  };

  return {
    // show the first `count` obstacles of a course
    setCourse(c, count) {
      if (c !== course) {
        clear();
        course = c;
        actors = c.obstacles.map((o) => {
          const a = o.kind === 'rock' ? buildRock(o.i, o.r) : BUILD[o.kind](o.i);
          a.o = o;
          a.root.position.z = o.z;
          root.add(a.root);
          return a;
        });
      }
      actors.forEach((a, i) => (a.on = i < count));
    },

    // an obstacle was hit by the ball travelling at (vx, vz)
    knock(i, vx, vz) {
      const a = actors[i];
      if (!a || a.o.kind === 'rock') return;
      const sp = Math.hypot(vx, vz) || 1;
      const k = a.o.kind === 'worker' ? 0.28 : 0.6;
      a.fly = { t: 0, x: a.root.position.x, vx: vx * k + (Math.random() - 0.5), vz: vz * k, vy: a.o.kind === 'worker' ? 3.2 : 4.6 + sp * 0.12, spin: 5 + Math.random() * 6 };
    },
    reset() {
      for (const a of actors) a.fly = null;
    },

    puff(kind, x, y, z, n = 14, size = 0.032) {
      const pal = PUFF[kind] || PUFF.block;
      for (let k = 0; k < n; k++) {
        const p = P[next];
        const ang = Math.random() * Math.PI * 2;
        const sp = 0.8 + Math.random() * 2.4;
        Object.assign(p, { life: 0.6 + Math.random() * 0.5, age: 0, x, y, z, vx: Math.cos(ang) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(ang) * sp, size: size * (0.6 + Math.random() * 0.9) });
        puffs.setColorAt(next, col.set(pal[k % pal.length]));
        next = (next + 1) % MAX_PUFF;
      }
      puffs.instanceColor.needsUpdate = true;
    },

    setCoin(c, dim = false) {
      coin.visible = halo.visible = !!c;
      if (!c) return;
      coin.position.set(c.x, 0.21, c.z);
      halo.position.set(c.x, 0.007, c.z);
      coinMat.opacity = dim ? 0.28 : 1;
      halo.material.opacity = dim ? 0.15 : 0.8;
      coin.userData.dim = dim;
    },
    setGlow(g) {
      glow.visible = !!g;
      if (!g) return;
      glow.position.set(g.side * (LANE.width / 2 + 0.05), 0.11, g.z);
      glow.scale.z = g.len;
      glowLight.position.x = -g.side * 0.25;
    },

    update(dt, t, tau, gone) {
      // obstacles
      for (const a of actors) {
        const o = a.o;
        a.root.visible = a.on;
        if (!a.on) continue;
        const s = obstacleAt(o, tau, course.seed);
        if (o.kind === 'rock') {
          a.root.position.x = s.x;
          const up = s.y > 0 || s.warn > 0;
          a.rock.visible = s.solid || s.sink > 0 || (up && s.y < 7.9);
          a.rock.position.y = s.y + o.r * 0.8 - s.sink * o.r * 2;
          if (up) a.rock.rotation.set(tau * 3 + o.i, tau * 2, 0);
          else a.rock.rotation.set(o.i * 1.3 + s.cycle, s.cycle * 2.1, 0.3);
          const w = s.warn;
          a.shadow.visible = a.ring.visible = w > 0.05;
          a.shadow.scale.setScalar(o.r * (0.4 + w * 0.7));
          a.shadow.material.opacity = 0.15 + w * 0.35;
          a.ring.scale.setScalar(o.r * 1.35);
          a.ring.material.opacity = w * (0.55 + 0.45 * Math.sin(tau * 18));
          // dust when it lands
          if (s.solid && a.cycle !== s.cycle) {
            if (a.cycle !== undefined) this.puff('rock', s.x, 0.1, o.z, 12, 0.04);
            a.cycle = s.cycle;
            a.landed = true;
          }
          continue;
        }
        if (gone?.has(o.i) && !a.fly) a.fly = { t: 0, x: s.x, vx: 0, vz: -4, vy: 4, spin: 6 };
        if (a.fly) {
          const f = a.fly;
          f.t += dt;
          const y = f.vy * f.t - 4.9 * f.t * f.t;
          a.root.visible = y > -0.6;
          a.root.position.set(f.x + f.vx * f.t, Math.max(y, -0.6), o.z + f.vz * f.t);
          a.root.rotation.set(f.t * f.spin, f.t * f.spin * 0.7, f.t * f.spin * 1.3);
          continue;
        }
        const step = tau * a.stride + o.i;
        const sw = Math.sin(step);
        a.root.position.set(s.x, Math.abs(Math.cos(step)) * a.lift, o.z);
        a.root.rotation.set(0, s.dir > 0 ? 0 : Math.PI, 0);
        a.legL.rotation.z = sw * 0.7;
        a.legR.rotation.z = -sw * 0.7;
        if (a.armL && o.kind !== 'worker') a.armL.rotation.z = -sw * 0.8;
        if (a.armL && o.kind === 'worker') a.armL.rotation.z = -sw * 0.25;
        if (a.armR) a.armR.rotation.z = sw * 0.8;
        if (a.head && o.kind === 'elf') a.head.rotation.y = Math.sin(tau * 2 + o.i) * 0.5;
      }

      // coin and glow
      if (coin.visible) {
        coin.rotation.y = t * 3.2;
        coin.position.y = 0.21 + Math.sin(t * 2.6) * 0.03;
        const hs = 1 + Math.sin(t * 5) * 0.12;
        halo.scale.set(hs, hs, 1);
      }
      if (glow.visible) {
        const k = 0.5 + 0.5 * Math.sin(t * 7);
        glowMat.color.setRGB(1, 0.78 + k * 0.2, 0.2 + k * 0.5);
        glowHalo.opacity = 0.3 + k * 0.4;
      }

      // puffs
      let live = false;
      for (let i = 0; i < MAX_PUFF; i++) {
        const p = P[i];
        if (p.life <= 0) continue;
        live = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.life = 0;
          puffs.setMatrixAt(i, m4.makeScale(0, 0, 0));
          continue;
        }
        p.vy -= 7 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.02, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const k = 1 - p.age / p.life;
        q.setFromAxisAngle(v3.set(0.3, 1, 0.5).normalize(), p.age * 9 + i);
        puffs.setMatrixAt(i, m4.compose(v3.set(p.x, p.y, p.z), q, s3.setScalar(p.size * (0.4 + k))));
      }
      if (live || this._live) puffs.instanceMatrix.needsUpdate = true;
      this._live = live;
    },
  };
}
