import * as THREE from 'three';
import { LANE, RAMP, BOARD, PIT_FLOOR_Y } from '../config.js';
import * as T from './textures.js';
import { buildActors } from './actors.js';
import { THEMES, PITCH, CEIL_Y } from './themes.js';
import { buildGoo } from './goo.js';

const std = (o) => new THREE.MeshStandardMaterial(o);

// Builds the lane that is played on (lane, gutters, ramp, board, bumpers) and swaps the
// surroundings between themes (scene/themes.js). The physics only cares about config.js.
export function buildWorld(scene) {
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
  const spare = unit.clone(); // themes that want neighbouring lanes clone this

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

  // ---- lights shared by every theme; the theme sets their colours ----
  const hemi = new THREE.HemisphereLight(0xfff0dc, 0x1a1c2c, 1.0);
  scene.add(hemi);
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

  const actors = buildActors(scene);
  const goo = buildGoo(scene);
  const laneMaps = { alley: mat.lane.map };
  let theme = null;
  let themeId = null;
  let sunOff = [1.2, 9, 2.5];

  let pulse = 0;
  let markT = 0;
  let shake = 0;
  return {
    board,
    actors,
    get course() {
      return themeId;
    },
    // swap the surroundings; id is a key of THEMES
    setCourse(id) {
      if (!THEMES[id]) id = 'alley';
      if (id === themeId) return;
      themeId = id;
      if (theme) {
        root.remove(theme.group);
        theme.group.traverse((o) => {
          if (o.userData.shared) return;
          o.geometry?.dispose();
          for (const m of [].concat(o.material || [])) {
            for (const k of ['map', 'emissiveMap']) m[k]?.dispose();
            m.dispose();
          }
        });
      }
      theme = THEMES[id]({ spare, mat });
      root.add(theme.group);
      const L = theme.look;
      scene.background = new THREE.Color(L.bg);
      scene.fog = new THREE.Fog(L.fog[0], L.fog[1], L.fog[2]);
      scene.environmentIntensity = L.env ?? 0.5;
      hemi.color.set(L.hemi[0]);
      hemi.groundColor.set(L.hemi[1]);
      hemi.intensity = L.hemi[2];
      sun.color.set(L.sun[0]);
      sun.intensity = L.sun[1];
      sunOff = L.sunFrom || [1.2, 9, 2.5];
      spot.intensity = L.spot ?? 26;
      if (L.laneMap && !laneMaps[id]) laneMaps[id] = L.laneMap();
      mat.lane.map = laneMaps[id] || laneMaps.alley;
      mat.lane.color.set(L.lane ?? 0xffffff);
      mat.lane.roughness = L.laneRough ?? 0.22;
      mat.lane.needsUpdate = true;
      mat.divider.color.set(L.divider ?? 0x2b2f3a);
      mat.divider.metalness = L.divider ? 0 : 0.3;
      mat.divider.roughness = L.divider ? 0.9 : 0.5;
    },
    // what the ramp throws at: the dartboard, or the goo board for 'cornhole'
    setTarget(target) {
      const corn = target === 'cornhole';
      board.visible = !corn;
      goo.root.visible = corn;
      if (!corn) goo.setBags([]);
      spot.target.position.copy(corn ? goo.spotAt : new THREE.Vector3(0, BOARD.centerY, BOARD.z));
    },
    setBags: goo.setBags,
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
      sun.position.set(p.x + sunOff[0], sunOff[1], p.z + sunOff[2]);
      sun.target.position.set(p.x, 0, p.z);
    },
    update(dt, t, tau = 0, gone = null) {
      pulse += dt;
      theme?.update?.(dt, t);
      actors.update(dt, t, tau, gone);
      goo.update(dt, t);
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
