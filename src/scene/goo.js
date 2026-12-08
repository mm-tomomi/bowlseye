import * as THREE from 'three';
import { CORN, PIT_FLOOR_Y, DEFAULT_BALL, SEAT_COLORS } from '../config.js';
import { ON, cornPos } from '../core/corn.js';
import { skinTexture, skinSurface } from './skins.js';

const R = DEFAULT_BALL.radius;
const THICK = 0.16;

function rng(seed) {
  let a = seed;
  return () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646;
}

function gooTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  const r = rng(7);
  g.fillStyle = '#58e61e';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 90; i++) {
    const x = r() * 256;
    const y = r() * 512;
    const s = 10 + r() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, s);
    gr.addColorStop(0, r() < 0.5 ? 'rgba(190,255,90,0.55)' : 'rgba(20,150,20,0.5)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // little craters and shines
  for (let i = 0; i < 46; i++) {
    const x = r() * 256;
    const y = r() * 512;
    const s = 2 + r() * 6;
    g.fillStyle = 'rgba(12,110,16,0.55)';
    g.beginPath();
    g.arc(x, y, s, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(235,255,190,0.8)';
    g.beginPath();
    g.arc(x - s * 0.3, y - s * 0.3, s * 0.35, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function crateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const r = rng(3);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `hsl(${24 + r() * 8},${42 + r() * 12}%,${24 + r() * 9}%)`;
    g.fillRect(0, i * 32, 256, 31);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, i * 32 + 31, 256, 1);
    for (let k = 0; k < 3; k++) g.fillRect(r() * 256, i * 32, 2, 31);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// The goo cornhole board, its stand, and the balls stuck in it.
export function buildGoo(scene) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const goo = new THREE.MeshPhysicalMaterial({
    map: gooTexture(),
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    emissive: 0x2a8a00,
    emissiveIntensity: 0.45,
    envMapIntensity: 0.9,
  });
  const blob = new THREE.MeshPhysicalMaterial({ color: 0x63f02a, roughness: 0.14, clearcoat: 1, emissive: 0x2a8a00, emissiveIntensity: 0.5 });
  const dark = new THREE.MeshBasicMaterial({ color: 0x06140a, side: THREE.BackSide });
  const wood = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 });

  // everything in `slab` is laid out flat: x across, -z up the slope, y out of the surface
  const slab = new THREE.Group();
  slab.position.set(0, CORN.frontY, CORN.frontZ);
  slab.rotation.x = CORN.tilt;
  root.add(slab);

  const w = CORN.width / 2 + 0.06;
  const L = CORN.length + 0.06;
  const shape = new THREE.Shape();
  const rad = 0.16;
  shape.moveTo(-w + rad, -0.06);
  shape.lineTo(w - rad, -0.06);
  shape.quadraticCurveTo(w, -0.06, w, rad - 0.06);
  shape.lineTo(w, L - rad);
  shape.quadraticCurveTo(w, L, w - rad, L);
  shape.lineTo(-w + rad, L);
  shape.quadraticCurveTo(-w, L, -w, L - rad);
  shape.lineTo(-w, rad - 0.06);
  shape.quadraticCurveTo(-w, -0.06, -w + rad, -0.06);
  const hole = new THREE.Path();
  hole.absarc(0, CORN.holeS, CORN.hole, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 28 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -THICK - 0.03, 0);
  // the extruder's UVs are in metres; spread the texture over the whole slab
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (w * 2) + 0.5, uv.getY(i) / L);
  const top = new THREE.Mesh(geo, goo);
  top.receiveShadow = true;
  slab.add(top);

  const well = new THREE.Mesh(new THREE.CylinderGeometry(CORN.hole, CORN.hole, 0.9, 28, 1, true), dark);
  well.position.set(0, -0.45, -CORN.holeS);
  slab.add(well);
  const pitch = new THREE.Mesh(new THREE.CircleGeometry(CORN.hole + 0.02, 28), new THREE.MeshBasicMaterial({ color: 0x030a05 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, -THICK - 0.02, -CORN.holeS);
  slab.add(pitch);
  const lipRing = new THREE.Mesh(new THREE.TorusGeometry(CORN.hole + 0.025, 0.04, 10, 36), blob);
  lipRing.rotation.x = Math.PI / 2;
  lipRing.position.set(0, -0.005, -CORN.holeS);
  slab.add(lipRing);

  // goo oozing over the edges, and drips off the low end
  const r = rng(19);
  const beadGeo = new THREE.SphereGeometry(1, 12, 8);
  const bead = (x, y, z, s, sy = 0.6) => {
    const m = new THREE.Mesh(beadGeo, blob);
    m.position.set(x, y, z);
    m.scale.set(s, s * sy, s);
    slab.add(m);
    return m;
  };
  for (let s = 0; s < L; s += 0.17) for (const side of [-1, 1]) bead(side * (w + 0.01), -0.08, -s - r() * 0.05, 0.07 + r() * 0.07, 0.9);
  for (let x = -w + 0.1; x < w; x += 0.17) bead(x, -0.08, -L, 0.07 + r() * 0.06, 0.9);
  const drips = [];
  for (let x = -w + 0.12; x < w - 0.05; x += 0.2 + r() * 0.12) {
    const len = 0.16 + r() * 0.32;
    const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.045 + r() * 0.03, 1, 4, 10), blob);
    d.position.set(x, -0.1, 0.07);
    d.rotation.x = -CORN.tilt; // hang straight down
    slab.add(d);
    drips.push({ d, len, ph: r() * 6, sp: 0.5 + r() * 0.7 });
  }
  const bubbles = [];
  for (let i = 0; i < 9; i++) {
    const b = bead((r() - 0.5) * (CORN.width - 0.3), 0, -0.2 - r() * (CORN.length - 0.4), 0.05 + r() * 0.05, 0.5);
    bubbles.push({ b, s: b.scale.x, ph: r() * 6, sp: 0.35 + r() * 0.5 });
  }

  // a crate holds it up: side profile from the front edge to the back, filled down to the pit floor
  const backY = CORN.frontY + CORN.length * Math.sin(CORN.tilt) - 0.2;
  const run = CORN.length * Math.cos(CORN.tilt);
  const side = new THREE.Shape();
  side.moveTo(0.05, PIT_FLOOR_Y);
  side.lineTo(0.05, CORN.frontY - 0.2);
  side.lineTo(run - 0.05, backY);
  side.lineTo(run - 0.05, PIT_FLOOR_Y);
  side.closePath();
  const cw = CORN.width - 0.16;
  const crateGeo = new THREE.ExtrudeGeometry(side, { depth: cw, bevelEnabled: false });
  crateGeo.translate(0, 0, -cw / 2);
  crateGeo.rotateY(Math.PI / 2);
  crateGeo.translate(0, 0, CORN.frontZ);
  const crate = new THREE.Mesh(crateGeo, wood);
  crate.castShadow = crate.receiveShadow = true;
  root.add(crate);

  const glow = new THREE.PointLight(0x7dff4a, 5, 7, 1.6);
  glow.position.set(0, CORN.frontY + 1.6, CORN.frontZ - run / 2);
  root.add(glow);

  // ---- the balls in the goo ----
  const ballGeo = new THREE.SphereGeometry(R, 28, 20);
  const ringGeo = new THREE.TorusGeometry(R * 1.12, 0.022, 8, 28);
  ringGeo.rotateX(Math.PI / 2);
  const skins = new Map();
  const skinFor = (ball) => {
    const key = (ball?.id || 'house') + ':' + (ball?.design || '');
    if (!skins.has(key)) {
      const b = { id: ball?.id || 'house', design: ball?.design || '' };
      skins.set(key, new THREE.MeshStandardMaterial({ ...skinSurface(b.id), map: skinTexture(b) }));
    }
    return skins.get(key);
  };
  const rings = SEAT_COLORS.map((c) => new THREE.MeshBasicMaterial({ color: c }));
  const pool = [];
  const slot = (i) => {
    while (pool.length <= i) {
      const mesh = new THREE.Mesh(ballGeo, rings[0]);
      mesh.castShadow = true;
      mesh.rotation.set(pool.length * 1.7, pool.length * 2.3, 0);
      const ring = new THREE.Mesh(ringGeo, rings[0]);
      ring.rotation.x = CORN.tilt;
      mesh.visible = ring.visible = false;
      root.add(mesh, ring);
      pool.push({ mesh, ring, fall: false, vy: 0 });
    }
    return pool[i];
  };

  return {
    root,
    spotAt: new THREE.Vector3(0, CORN.frontY + 0.45, CORN.frontZ - run / 2),
    // bags: [{ p, x, s, st }]; `skip` is the ball in play, which the stage draws itself
    setBags(bags, players = [], skip = null) {
      for (let i = 0; i < Math.max(bags.length, pool.length); i++) {
        const o = slot(i);
        const b = bags[i];
        if (!b || b === skip) {
          o.mesh.visible = o.ring.visible = o.fall = false;
          continue;
        }
        if (b.st === ON) {
          const at = cornPos(b.x, b.s, R);
          o.mesh.material = skinFor(players[b.p]?.ball);
          o.ring.material = rings[b.p % rings.length];
          o.mesh.position.set(at.x, at.y, at.z);
          o.ring.position.set(at.x, at.y - R + CORN.sink + 0.015, at.z);
          o.mesh.visible = o.ring.visible = true;
          o.fall = false;
        } else if (o.mesh.visible && !o.fall) {
          // knocked off or down the hole
          o.fall = true;
          o.vy = 0;
          o.ring.visible = false;
        }
      }
    },
    update(dt, t) {
      if (!root.visible) return;
      for (const o of pool) {
        if (!o.fall || !o.mesh.visible) continue;
        o.vy -= 9.81 * dt;
        o.mesh.position.y += o.vy * dt;
        if (o.mesh.position.y < PIT_FLOOR_Y - R) o.mesh.visible = false;
      }
      for (const u of drips) {
        const k = u.len * (0.75 + 0.25 * Math.sin(t * u.sp + u.ph));
        u.d.scale.y = k;
        u.d.position.y = -0.1 - (k / 2) * Math.cos(CORN.tilt);
        u.d.position.z = 0.07 + (k / 2) * Math.sin(CORN.tilt);
      }
      for (const u of bubbles) {
        const k = (t * u.sp + u.ph) % 1;
        const s = u.s * (k < 0.9 ? 0.3 + k * 0.8 : (1 - k) * 10);
        u.b.scale.set(s, s * 0.5, s);
      }
      glow.intensity = 5 + Math.sin(t * 1.7) * 0.8;
    },
  };
}

