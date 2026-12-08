import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BOARD, RAMP, CORN, DEFAULT_BALL } from '../config.js';
import { buildWorld } from './world.js';
import { guideTexture } from './textures.js';
import { skinTexture, skinSurface } from './skins.js';

const v = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Stage {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;

    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 120);
    this.camPos = new THREE.Vector3(0, 1.5, 5);
    this.camLook = new THREE.Vector3(0, 0.5, -8);
    this.wantPos = this.camPos.clone();
    this.wantLook = this.camLook.clone();

    this.world = buildWorld(this.scene);
    this.world.setCourse('alley');
    this.tau = 0; // course clock, set by the game
    this.gone = null;

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(DEFAULT_BALL.radius, 40, 28),
      new THREE.MeshStandardMaterial(),
    );
    this.ball.castShadow = true;
    this.scene.add(this.ball);
    this.skin = '';
    this.setSkin({ id: 'house', design: '' });
    this.drunk = false; // camera sways while a tipsy player is up
    this.sway = 0;

    const gt = guideTexture();
    this.guide = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 3.4),
      new THREE.MeshBasicMaterial({ map: gt, color: 0xffe27a, transparent: true, depthWrite: false }),
    );
    this.guide.geometry.rotateX(-Math.PI / 2);
    this.guide.geometry.translate(0, 0, -1.95);
    this.guide.position.y = 0.012;
    this.scene.add(this.guide);

    this.time = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the lane framed on tall/narrow windows
    this.camera.fov = w / h < 1.2 ? 66 : 52;
    this.camera.updateProjectionMatrix();
  }

  // ball = { id, design }
  setSkin(ball) {
    const key = ball.id + ':' + (ball.design || '');
    if (key === this.skin) return;
    this.skin = key;
    const m = this.ball.material;
    m.map?.dispose();
    Object.assign(m, skinSurface(ball.id), { map: skinTexture(ball) });
    m.needsUpdate = true;
  }

  // GHOST powerup
  setGhost(on) {
    const m = this.ball.material;
    if (m.transparent === on) return;
    m.transparent = on;
    m.opacity = on ? 0.45 : 1;
    m.needsUpdate = true;
  }

  setBall(x, y, z) {
    this.ball.position.set(x, y, z);
  }

  resetBallSpin() {
    this.ball.quaternion.set(0, 0, 0, 1);
    this.ball.rotateX(-0.9);
  }

  spinBall(wx, wy, wz, dt) {
    const w = Math.hypot(wx, wy, wz);
    if (w < 1e-4) return;
    q.setFromAxisAngle(v.set(wx / w, wy / w, wz / w), w * dt);
    this.ball.quaternion.premultiply(q);
  }

  showGuide(on, x = 0, z = 0, angle = 0, power = 0.5) {
    this.guide.visible = on;
    if (!on) return;
    this.guide.position.x = x;
    this.guide.position.z = z;
    this.guide.rotation.y = -angle;
    this.guide.scale.z = 0.55 + power * 0.9;
  }

  // --- camera shots ---
  // `high` lifts the camera so the goo board's slope shows over the ramp
  aimShot(x, z, angle, high = false) {
    this.wantPos.set(x * 0.85 - Math.sin(angle) * 3.4, high ? 2.5 : 1.7, z + 4.2);
    this.wantLook.set(x + Math.sin(angle) * 9, 0.35, z - 9);
  }
  rollShot(x, y, z) {
    this.wantPos.set(x * 0.7, 1.15 + y * 0.4, z + 3.1);
    this.wantLook.set(x * 0.8, 0.9, Math.max(z - 9, BOARD.z));
  }
  flightShot(x, y, z) {
    this.wantPos.set(x * 0.35, 1.7 + y * 0.25, Math.min(z + 4.4, RAMP.endZ + 3.2));
    this.wantLook.set(x * 0.5, BOARD.centerY * 0.75 + y * 0.25, BOARD.z);
  }
  boardShot(x = 0, y = 0) {
    this.wantPos.set(x * 0.3, BOARD.centerY + 0.1 + y * 0.15, BOARD.z + 7.2);
    this.wantLook.set(x * 0.4, BOARD.centerY + 0.35 + y * 0.25, BOARD.z);
  }
  // looking down on the goo board from behind the ramp lip
  cornShot(x = 0, flying = false) {
    this.wantPos.set(x * 0.25, flying ? 3.0 : 3.5, CORN.frontZ + (flying ? 4.4 : 3.3));
    this.wantLook.set(x * 0.4, CORN.frontY + 0.45, CORN.frontZ - CORN.length * 0.5);
  }
  menuShot(t) {
    this.wantPos.set(Math.sin(t * 0.12) * 1.7, 1.9 + Math.sin(t * 0.09) * 0.25, 5.2);
    this.wantLook.set(0, 1.2, -14);
  }
  // Close on the ball for the shop. `side` shifts the ball left to make room for a panel.
  showcaseShot(dt, side = false) {
    const b = this.ball.position;
    this.ball.rotateOnWorldAxis(v.set(0, 1, 0), dt * 0.7);
    this.wantPos.set(b.x + (side ? 0.22 : 0), b.y + 0.5, b.z + 0.9);
    this.wantLook.set(b.x + (side ? 0.22 : 0), b.y - (side ? 0.02 : 0.12), b.z);
  }
  cut() {
    this.camPos.copy(this.wantPos);
    this.camLook.copy(this.wantLook);
  }

  render(dt, ease = 5) {
    this.time += dt;
    const k = 1 - Math.exp(-ease * dt);
    this.camPos.lerp(this.wantPos, k);
    this.camLook.lerp(this.wantLook, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.sway += ((this.drunk ? 1 : 0) - this.sway) * Math.min(1, dt * 3);
    if (this.sway > 0.01) {
      const t = this.time;
      this.camera.position.x += Math.sin(t * 1.3) * 0.22 * this.sway;
      this.camera.position.y += Math.sin(t * 2.1) * 0.08 * this.sway;
      this.camera.rotateZ(Math.sin(t * 0.9) * 0.09 * this.sway);
      this.camera.rotateY(Math.sin(t * 1.7) * 0.035 * this.sway);
    }
    this.renderer.domElement.classList.toggle('tipsy', this.sway > 0.3);
    this.world.follow(this.ball.position);
    this.world.update(dt, this.time, this.tau, this.gone);
    this.renderer.render(this.scene, this.camera);
  }
}
