// Low-poly character with a shoulder launcher, over-the-shoulder camera and input
// (mouse + pointer lock on desktop; aim-drag, tap-to-fire and a move stick on touch).
import * as THREE from 'three';
import { clamp } from './util.js';

const MOUSE_SENS = 0.0022;
const TOUCH_SENS = 0.0055;

export class Player {
  constructor(scene, camera, canvas) {
    this.camera = camera;
    this.canvas = canvas;
    this.start = new THREE.Vector3(0, 0, 40);
    this.pos = this.start.clone();
    this.yaw = 0;
    this.pitch = 0.16;
    this.fwd = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.aim = new THREE.Vector3(0, 10, -10);
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.enabled = false;
    this.scripted = false;
    this.kickT = 0;
    this.onFire = () => {};
    this.build(scene);
    this.bindInput();
  }

  build(scene) {
    const g = (this.model = new THREE.Group());
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, flatShading: true });
    const box = (w, h, d, c, x, y, z, parent = g) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    box(0.25, 0.82, 0.3, '#2b2e45', -0.15, 0.41, 0);    // legs
    box(0.25, 0.82, 0.3, '#2b2e45', 0.15, 0.41, 0);
    box(0.28, 0.14, 0.4, '#17161d', -0.15, 0.07, -0.04); // boots
    box(0.28, 0.14, 0.4, '#17161d', 0.15, 0.07, -0.04);
    box(0.68, 0.74, 0.4, '#ff6a2b', 0, 1.19, 0);          // jacket
    box(0.7, 0.08, 0.42, '#ffd36b', 0, 1.04, 0);          // reflective stripe
    box(0.5, 0.58, 0.26, '#3c4060', 0, 1.22, 0.32);       // backpack
    box(0.34, 0.34, 0.34, '#e2a57a', 0, 1.75, 0);         // head
    box(0.4, 0.17, 0.42, '#2b2e45', 0, 1.96, 0.02);       // beanie
    box(0.32, 0.08, 0.05, '#15141c', 0, 1.78, -0.18);     // shades
    const armL = box(0.18, 0.62, 0.2, '#ff6a2b', -0.43, 1.22, -0.12); armL.rotation.x = -0.95;
    const armR = box(0.18, 0.62, 0.2, '#ff6a2b', 0.4, 1.3, -0.1); armR.rotation.x = -1.25;

    const L = (this.launcher = new THREE.Group());
    L.position.set(0.32, 1.64, 0.05);
    g.add(L);
    const cyl = (r0, r1, len, c, z) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 12), mat(c));
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
      m.castShadow = true;
      L.add(m);
      return m;
    };
    cyl(0.12, 0.12, 1.5, '#55643c', 0);       // tube
    cyl(0.155, 0.155, 0.2, '#25242a', 0.72);   // muzzle ring
    cyl(0.12, 0.18, 0.28, '#25242a', -0.8);    // rear flare
    cyl(0.13, 0.13, 0.09, '#ffd36b', 0.32);    // hazard band
    box(0.06, 0.12, 0.26, '#25242a', -0.14, 0.12, 0.15, L); // sight
    box(0.07, 0.24, 0.09, '#25242a', 0, -0.2, 0.18, L);    // grip
    this.muzzle = new THREE.Object3D(); this.muzzle.position.z = 0.9; L.add(this.muzzle);
    this.rear = new THREE.Object3D(); this.rear.position.z = -1.0; L.add(this.rear);
    scene.add(g);
  }

  reset() {
    this.pos.copy(this.start);
    this.yaw = 0;
    this.pitch = 0.16;
    this.move.x = this.move.y = 0;
  }

  bindInput() {
    const c = this.canvas;
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space' && this.enabled && !this.scripted) { e.preventDefault(); this.onFire(); }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === c; });
    document.addEventListener('pointerlockerror', () => { this.noLock = true; });

    this.touches = new Map();
    const stick = document.getElementById('stick');
    const knob = stick.firstElementChild;

    c.addEventListener('pointerdown', (e) => {
      if (!this.enabled || this.scripted) return;
      if (e.pointerType === 'mouse') {
        // Mouse clicks only capture the pointer for aiming; Space fires.
        if (e.button === 0 && !this.locked && !this.noLock) this.requestLock();
        return;
      }
      c.setPointerCapture?.(e.pointerId);
      const left = e.clientX < innerWidth * 0.4;
      this.touches.set(e.pointerId, { kind: left ? 'stick' : 'aim', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), moved: 0 });
      if (left) {
        stick.style.left = e.clientX + 'px';
        stick.style.top = e.clientY + 'px';
        knob.style.transform = '';
        stick.classList.add('on');
      }
    });

    c.addEventListener('pointermove', (e) => {
      if (!this.enabled || this.scripted) return;
      if (e.pointerType === 'mouse') {
        if (this.locked || (this.noLock && e.buttons & 1)) this.look(e.movementX * MOUSE_SENS, e.movementY * MOUSE_SENS);
        return;
      }
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      const dx = e.clientX - t.x, dy = e.clientY - t.y;
      t.x = e.clientX; t.y = e.clientY;
      t.moved += Math.abs(dx) + Math.abs(dy);
      if (t.kind === 'aim') {
        this.look(dx * TOUCH_SENS, dy * TOUCH_SENS);
      } else {
        const R = 50;
        let sx = (t.x - t.x0) / R, sy = (t.y - t.y0) / R;
        const l = Math.hypot(sx, sy);
        if (l > 1) { sx /= l; sy /= l; }
        this.move.x = sx; this.move.y = -sy;
        knob.style.transform = `translate(${sx * R}px, ${sy * R}px)`;
      }
    });

    const end = (e) => {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      this.touches.delete(e.pointerId);
      if (t.kind === 'aim' && t.moved < 14 && performance.now() - t.t0 < 300 && this.enabled && !this.scripted) this.onFire();
      if (t.kind === 'stick') { this.move.x = this.move.y = 0; stick.classList.remove('on'); }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { this.noLock = true; });
    } catch {
      this.noLock = true;
    }
  }

  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -0.35, 0.95);
  }

  // Smoothly turn toward a world point (used by the demo).
  aimAt(target, rdt, rate = 5) {
    const dx = target.x - this.pos.x, dy = target.y - (this.pos.y + 2.1), dz = target.z - this.pos.z;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    const k = 1 - Math.exp(-rate * rdt);
    this.yaw += (yaw - this.yaw) * k;
    this.pitch += (pitch - this.pitch) * k;
  }

  pointAt(target) {
    this.aim.copy(target);
    this.launcher.lookAt(target);
    this.model.updateMatrixWorld(true);
  }

  kick() { this.kickT = 1; }

  update(rdt, physics, placeCamera = true) {
    if (this.enabled && !this.scripted) {
      let mx = this.move.x, mz = this.move.y;
      const k = this.keys;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) mz += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) mz -= 1;
      const l = Math.hypot(mx, mz);
      if (l > 1) { mx /= l; mz /= l; }
      const sp = 9 * rdt, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      this.pos.x = clamp(this.pos.x + (-sy * mz + cy * mx) * sp, -5.6, 5.6);
      this.pos.z = clamp(this.pos.z + (-cy * mz - sy * mx) * sp, 24, 54);
    }
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.yaw;
    const cp = Math.cos(this.pitch);
    this.fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.kickT = Math.max(0, this.kickT - rdt * 4);

    if (placeCamera) {
      const c = this.camera.position;
      c.copy(this.pos);
      c.y += 2.25;
      c.addScaledVector(this.right, 1.15).addScaledVector(this.fwd, -(4.8 + this.kickT * 0.45));
      if (c.y < 0.6) c.y = 0.6;
      this.camera.lookAt(c.x + this.fwd.x, c.y + this.fwd.y, c.z + this.fwd.z);
      this.camera.rotateX(this.kickT * this.kickT * 0.05);
      if (!this.scripted) {
        const toi = physics.raycast(c, this.fwd, 400);
        this.aim.copy(c).addScaledVector(this.fwd, toi ?? 300);
      }
    }
    this.launcher.lookAt(this.aim);
    this.launcher.position.z = 0.05 + this.kickT * 0.22;
  }
}
