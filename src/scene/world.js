import * as THREE from 'three';
import { LANE, RAMP, BOARD, PIT_FLOOR_Y } from '../config.js';
import * as T from './textures.js';

const PITCH = 3.1; // lane centre to lane centre
const WALL_X = PITCH * 2.5 + 0.2;
const BACK_Z = BOARD.z - 0.3;
const CEIL_Y = 5.4;

const std = (o) => new THREE.MeshStandardMaterial(o);

// Builds the default bowling alley. Themed lanes will swap this module out later;
// the physics only cares about the constants in config.js.
export function buildAlley(scene) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x0a0d18);
  scene.fog = new THREE.Fog(0x0a0d18, 42, 95);

  const mat = {
    lane: std({ map: T.laneTexture(), roughness: 0.22, envMapIntensity: 0.55 }),
    gutter: std({ color: 0x23262e, roughness: 0.45, metalness: 0.5, side: THREE.DoubleSide }),
    divider: std({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.3 }),
    ramp: std({ color: 0xff7a1a, roughness: 0.3, envMapIntensity: 0.5 }),
    rampSide: std({ color: 0xf2f2f2, roughness: 0.35 }),
    pit: std({ color: 0x0c0f18, roughness: 0.95 }),
    board: std({ map: T.boardTexture(), roughness: 0.9, envMapIntensity: 0.15 }),
    boardBack: std({ color: 0x18181d, roughness: 0.5, metalness: 0.4 }),
    chrome: std({ color: 0xd9dde4, roughness: 0.18, metalness: 0.9 }),
    bumper: std({ color: 0x27e0c8, roughness: 0.3, emissive: 0x0a5c52, emissiveIntensity: 0.6 }),
  };

  const half = LANE.width / 2;
  const gr = LANE.gutterWidth / 2;

  // ---- one lane unit: lane, gutters, ramp, board ----
  const unit = new THREE.Group();
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE.width, LANE.length), mat.lane);
  lane.rotation.x = -Math.PI / 2;
  lane.position.z = -LANE.length / 2;
  lane.receiveShadow = true;
  unit.add(lane);

  const gutterGeo = new THREE.CylinderGeometry(gr, gr, LANE.length, 14, 1, true, Math.PI / 2, Math.PI);
  gutterGeo.rotateX(-Math.PI / 2);
  for (const s of [-1, 1]) {
    const gt = new THREE.Mesh(gutterGeo, mat.gutter);
    gt.position.set(s * (half + gr), 0, -LANE.length / 2);
    gt.receiveShadow = true;
    unit.add(gt);
    const dw = (PITCH - LANE.width - LANE.gutterWidth * 2) / 2;
    const div = new THREE.Mesh(new THREE.BoxGeometry(dw, 0.3, LANE.length), mat.divider);
    div.position.set(s * (half + LANE.gutterWidth + dw / 2), -0.1, -LANE.length / 2);
    unit.add(div);
  }
  // body under the lane so the pit reads as a drop
  const under = new THREE.Mesh(new THREE.BoxGeometry(PITCH, 0.5, LANE.length), mat.divider);
  under.position.set(0, -0.25 - gr - 0.005, -LANE.length / 2);
  unit.add(under);

  unit.add(rampMesh(LANE.width, 0, mat.ramp));
  for (const s of [-1, 1]) {
    const side = rampMesh(0.05, 0.14, mat.rampSide);
    side.position.x = s * (half + 0.025);
    unit.add(side);
  }
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, LANE.width + 0.1, 10), mat.chrome);
  lip.rotation.z = Math.PI / 2;
  lip.position.set(0, RAMP.height - 0.01, RAMP.endZ);
  unit.add(lip);

  const board = new THREE.Group();
  board.position.set(0, BOARD.centerY, BOARD.z);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(BOARD.rim + 0.09, BOARD.rim + 0.09, 0.2, 56), mat.boardBack);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.11;
  board.add(back);
  const face = new THREE.Mesh(new THREE.CircleGeometry(BOARD.rim, 72), mat.board);
  face.position.z = -0.005;
  board.add(face);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(BOARD.rim + 0.05, 0.05, 10, 72), mat.chrome);
  board.add(hoop);
  unit.add(board);

  root.add(unit);
  for (const k of [-2, -1, 1, 2]) {
    const n = unit.clone();
    n.position.x = k * PITCH;
    root.add(n);
  }

  // ---- things only the played lane has ----
  const bumpers = new THREE.Group();
  const railGeo = new THREE.CapsuleGeometry(0.045, LANE.length - 0.2, 4, 10);
  railGeo.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, mat.bumper);
    rail.position.set(s * (half + 0.05), 0.11, -LANE.length / 2);
    bumpers.add(rail);
    for (let i = 0; i < 10; i++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 6), mat.chrome);
      post.position.set(s * (half + 0.09), 0, -0.9 - i * 1.83);
      bumpers.add(post);
    }
  }
  bumpers.visible = false;
  root.add(bumpers);

  const hlCanvas = document.createElement('canvas');
  hlCanvas.width = hlCanvas.height = 512;
  const hlTex = new THREE.CanvasTexture(hlCanvas);
  const hlMat = new THREE.MeshBasicMaterial({
    map: hlTex,
    transparent: true,
    depthWrite: false,
  });
  const hl = new THREE.Mesh(new THREE.CircleGeometry(BOARD.rim, 48), hlMat);
  hl.position.z = 0.004;
  board.add(hl);

  // marquee bulbs round the main board
  const bulbs = [];
  const bulbGeo = new THREE.SphereGeometry(0.045, 10, 8);
  for (let i = 0; i < 28; i++) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    const b = new THREE.Mesh(bulbGeo, m);
    const a = (i / 28) * Math.PI * 2;
    b.position.set(Math.cos(a) * (BOARD.rim + 0.26), Math.sin(a) * (BOARD.rim + 0.26), -0.12);
    board.add(b);
    bulbs.push(m);
  }

  // impact marker
  const mark = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.135, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
  );
  mark.position.z = 0.008;
  mark.visible = false;
  board.add(mark);

  // ---- room ----
  const width = WALL_X * 2;
  const approach = new THREE.Mesh(
    new THREE.PlaneGeometry(width, LANE.approach),
    std({ map: T.woodTexture(30, 56), roughness: 0.3, envMapIntensity: 0.45 }),
  );
  approach.material.map.repeat.set(width / 1.6, 1);
  approach.rotation.x = -Math.PI / 2;
  approach.position.z = LANE.approach / 2;
  approach.receiveShadow = true;
  root.add(approach);

  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(width, 9), std({ map: T.carpetTexture(), roughness: 0.95 }));
  carpet.material.map.repeat.set(width / 2.4, 9 / 2.4);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.z = LANE.approach + 4.5;
  root.add(carpet);

  const pit = new THREE.Mesh(new THREE.PlaneGeometry(width, RAMP.startZ - BACK_Z), mat.pit);
  pit.rotation.x = -Math.PI / 2;
  pit.position.set(0, PIT_FLOOR_Y, (RAMP.startZ + BACK_Z) / 2);
  root.add(pit);

  const wallMat = std({ map: T.wallTexture(), roughness: 0.85 });
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(width, CEIL_Y - PIT_FLOOR_Y), wallMat);
  backWall.position.set(0, (CEIL_Y + PIT_FLOOR_Y) / 2, BACK_Z);
  root.add(backWall);
  const sideMat = wallMat.clone();
  sideMat.map = wallMat.map.clone();
  sideMat.map.repeat.set(4, 1);
  const depth = LANE.approach + 9 - BACK_Z;
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(depth, CEIL_Y - PIT_FLOOR_Y), sideMat);
    w.rotation.y = -s * (Math.PI / 2);
    w.position.set(s * WALL_X, (CEIL_Y + PIT_FLOOR_Y) / 2, BACK_Z + depth / 2);
    root.add(w);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), std({ color: 0x0b0d14, roughness: 1 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(0, CEIL_Y, BACK_Z + depth / 2);
  root.add(ceil);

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
  root.add(panels);

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    new THREE.MeshBasicMaterial({ map: T.signTexture('BOWLSEYE'), transparent: true, fog: false }),
  );
  sign.position.set(0, 4.55, BACK_Z + 0.05);
  root.add(sign);

  // ball returns between the lanes
  const hoodMat = std({ color: 0xff3d7f, roughness: 0.35 });
  const ballCols = [0xffd23f, 0x27e0c8, 0x7b5cff, 0xff8a3d, 0x4cd964, 0xff3d7f];
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const g = new THREE.Group();
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), hoodMat);
    hood.scale.set(1, 1.1, 1.5);
    hood.position.set(0, 0.12, 0.9);
    g.add(hood);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 2.2), mat.divider);
    base.position.set(0, 0.12, 1.9);
    g.add(base);
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.108, 20, 14),
        std({ color: ballCols[(i + Math.round(k * 2 + 3)) % 6], roughness: 0.2 }),
      );
      b.position.set(0, 0.33, 1.45 + i * 0.25);
      g.add(b);
    }
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.3, 6), mat.chrome);
      r.rotation.x = Math.PI / 2;
      r.position.set(s * 0.09, 0.25, 1.9);
      g.add(r);
    }
    g.position.set(k * PITCH, 0, 2.0);
    g.traverse((o) => (o.castShadow = true));
    root.add(g);
  }

  // ---- lights ----
  scene.add(new THREE.HemisphereLight(0xfff0dc, 0x1a1c2c, 1.0));
  const sun = new THREE.DirectionalLight(0xfff4e2, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -3;
  sc.right = sc.top = 3;
  sc.near = 1;
  sc.far = 20;
  sun.shadow.bias = -0.0015;
  scene.add(sun, sun.target);
  const spot = new THREE.SpotLight(0xffffff, 26, 22, 0.42, 0.5, 1.6);
  spot.position.set(0, CEIL_Y - 0.2, BOARD.z + 6.5);
  spot.target.position.set(0, BOARD.centerY, BOARD.z);
  scene.add(spot, spot.target);
  const p1 = new THREE.PointLight(0xff3d7f, 90, 18, 1.8);
  p1.position.set(-5, 3, BOARD.z + 2.5);
  const p2 = new THREE.PointLight(0x27e0c8, 90, 18, 1.8);
  p2.position.set(5, 3, BOARD.z + 2.5);
  scene.add(p1, p2);

  let pulse = 0;
  let markT = 0;
  let shake = 0;
  return {
    board,
    setBumpers(on) {
      bumpers.visible = on;
    },
    setTargets(targets) {
      T.drawHighlight(hlCanvas, targets);
      hlTex.needsUpdate = true;
    },
    showMark(x, y, scored) {
      mark.position.set(x, y, 0.008);
      mark.material.color.set(scored ? 0xffffff : 0xff5050);
      mark.visible = true;
      markT = 1;
      shake = scored ? 1 : 0.5;
    },
    clearMark() {
      mark.visible = false;
    },
    // keep the shadow frustum glued to the ball
    follow(p) {
      sun.position.set(p.x + 1.2, 9, p.z + 2.5);
      sun.target.position.set(p.x, 0, p.z);
    },
    update(dt, t) {
      pulse += dt;
      hlMat.opacity = 0.7 + Math.sin(pulse * 4.2) * 0.3;
      bulbs.forEach((m, i) => m.color.setHex((Math.floor(t * 3) + i) % 3 === 0 ? 0xfff6c8 : 0xb0780e));
      if (markT > 0) {
        markT = Math.max(0, markT - dt * 1.4);
        const s = 1 + (1 - markT) * 1.6;
        mark.scale.set(s, s, 1);
        mark.material.opacity = Math.min(1, markT * 2 + 0.35);
      }
      if (shake > 0) {
        shake = Math.max(0, shake - dt * 2.2);
        board.rotation.z = Math.sin(t * 48) * 0.035 * shake;
        board.rotation.x = Math.sin(t * 37) * 0.03 * shake;
      }
    },
  };
}

// Side profile of the ramp (distance along the lane, height), extruded across the lane.
function rampMesh(width, lift, material) {
  const shape = new THREE.Shape();
  shape.moveTo(0, PIT_FLOOR_Y);
  shape.lineTo(0, lift);
  const steps = 18;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * RAMP.angle;
    shape.lineTo(RAMP.radius * Math.sin(a), RAMP.radius * (1 - Math.cos(a)) + lift);
  }
  shape.lineTo(RAMP.run, PIT_FLOOR_Y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  geo.translate(0, 0, RAMP.startZ);
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}
