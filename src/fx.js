// Visual effects: GPU-billboarded particles (fire, sparks, smoke, dust), fake-physics debris,
// shockwave rings, an explosion light and camera shake.
import * as THREE from 'three';
import { randUnit, rand, glowTexture, canvasTexture } from './util.js';

const VS = /* glsl */ `
  attribute vec3 iPos;
  attribute float iSize;
  attribute vec4 iColor;
  attribute float iRot;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    float c = cos(iRot), s = sin(iRot);
    mv.xy += mat2(c, s, -s, c) * position.xy * iSize;
    gl_Position = projectionMatrix * mv;
  }`;
const FS = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = t.a * vColor.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor.rgb * mix(0.6, 1.0, t.r), a);
  }`;

function puffTexture() {
  return canvasTexture(THREE, 128, (g, S) => {
    for (let i = 0; i < 16; i++) {
      const x = S / 2 + (Math.random() - 0.5) * S * 0.42;
      const y = S / 2 + (Math.random() - 0.5) * S * 0.42;
      const r = S * (0.13 + Math.random() * 0.2);
      const v = (170 + Math.random() * 85) | 0;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
      gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'destination-in';
    const m = g.createRadialGradient(S / 2, S / 2, S * 0.12, S / 2, S / 2, S / 2);
    m.addColorStop(0, 'rgba(0,0,0,1)');
    m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m;
    g.fillRect(0, 0, S, S);
  });
}

function ringTexture() {
  return canvasTexture(THREE, 128, (g, S) => {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, 'rgba(255,255,255,0)');
    r.addColorStop(0.62, 'rgba(255,255,255,0.05)');
    r.addColorStop(0.86, 'rgba(255,255,255,0.9)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, S, S);
  });
}

class Particles {
  constructor(scene, max, tex, additive, order) {
    this.max = max;
    this.n = 0;
    const geo = (this.geo = new THREE.InstancedBufferGeometry());
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.setIndex(quad.index);
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    const attr = (name, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.aPos = attr('iPos', 3);
    this.aSize = attr('iSize', 1);
    this.aCol = attr('iColor', 4);
    this.aRot = attr('iRot', 1);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
    this.P = new Float32Array(max * 3);
    this.V = new Float32Array(max * 3);
    this.L = new Float32Array(max * 2);  // age, life
    this.S = new Float32Array(max * 2);  // size start, end
    this.C = new Float32Array(max * 8);  // rgba start, rgba end
    this.F = new Float32Array(max * 4);  // drag, gravity, rot, rot speed
  }

  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, drag = 0, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.P[i * 3] = x; this.P[i * 3 + 1] = y; this.P[i * 3 + 2] = z;
    this.V[i * 3] = vx; this.V[i * 3 + 1] = vy; this.V[i * 3 + 2] = vz;
    this.L[i * 2] = 0; this.L[i * 2 + 1] = life;
    this.S[i * 2] = s0; this.S[i * 2 + 1] = s1;
    this.C.set(c0, i * 8); this.C.set(c1, i * 8 + 4);
    this.F[i * 4] = drag; this.F[i * 4 + 1] = grav;
    this.F[i * 4 + 2] = Math.random() * 6.283; this.F[i * 4 + 3] = (Math.random() - 0.5) * 1.6;
  }

  _move(dst, src) {
    this.P.copyWithin(dst * 3, src * 3, src * 3 + 3);
    this.V.copyWithin(dst * 3, src * 3, src * 3 + 3);
    this.L.copyWithin(dst * 2, src * 2, src * 2 + 2);
    this.S.copyWithin(dst * 2, src * 2, src * 2 + 2);
    this.C.copyWithin(dst * 8, src * 8, src * 8 + 8);
    this.F.copyWithin(dst * 4, src * 4, src * 4 + 4);
  }

  update(dt) {
    const { P, V, L, S, C, F } = this;
    const pa = this.aPos.array, sa = this.aSize.array, ca = this.aCol.array, ra = this.aRot.array;
    let i = 0;
    while (i < this.n) {
      L[i * 2] += dt;
      if (L[i * 2] >= L[i * 2 + 1]) {
        const last = --this.n;
        if (i !== last) this._move(i, last);
        continue;
      }
      const t = L[i * 2] / L[i * 2 + 1];
      const dr = Math.max(0, 1 - F[i * 4] * dt);
      V[i * 3] *= dr;
      V[i * 3 + 1] = V[i * 3 + 1] * dr + F[i * 4 + 1] * dt;
      V[i * 3 + 2] *= dr;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      F[i * 4 + 2] += F[i * 4 + 3] * dt;
      pa[i * 3] = P[i * 3]; pa[i * 3 + 1] = P[i * 3 + 1]; pa[i * 3 + 2] = P[i * 3 + 2];
      const e = 1 - (1 - t) * (1 - t);
      sa[i] = S[i * 2] + (S[i * 2 + 1] - S[i * 2]) * e;
      for (let k = 0; k < 4; k++) ca[i * 4 + k] = C[i * 8 + k] + (C[i * 8 + 4 + k] - C[i * 8 + k]) * t;
      ca[i * 4 + 3] *= Math.min(1, t * 14);
      ra[i] = F[i * 4 + 2];
      i++;
    }
    this.geo.instanceCount = this.n;
    this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = this.aRot.needsUpdate = true;
  }

  clear() { this.n = 0; this.geo.instanceCount = 0; }
}

const DEBRIS_COLORS = ['#8f857e', '#b79c80', '#6f6872', '#c9735c', '#d9b58e', '#4b4651'].map((c) => new THREE.Color(c));
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _u = new THREE.Vector3();

class Debris {
  constructor(scene, max) {
    this.max = max;
    this.items = [];
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.setColorAt(0, DEBRIS_COLORS[0]);
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  emit(p, v, size, color) {
    if (this.items.length >= this.max) this.items.shift();
    this.items.push({
      p: new THREE.Vector3(p.x, p.y, p.z), v: v.clone(), s: size, age: 0, life: rand(3.5, 6),
      r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)),
      c: color || DEBRIS_COLORS[(Math.random() * DEBRIS_COLORS.length) | 0],
    });
  }

  update(dt) {
    const it = this.items;
    for (let i = it.length - 1; i >= 0; i--) {
      const d = it[i];
      d.age += dt;
      if (d.age > d.life) { it.splice(i, 1); continue; }
      d.v.y -= 18 * dt;
      d.p.addScaledVector(d.v, dt);
      d.r.addScaledVector(d.w, dt);
      const half = d.s * 0.5;
      if (d.p.y < half) {
        d.p.y = half;
        if (d.v.y < 0) d.v.y *= -0.3;
        d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6);
      }
    }
    for (let i = 0; i < it.length; i++) {
      const d = it[i];
      const shrink = Math.min(1, (d.life - d.age) * 1.5);
      _s.setScalar(d.s * shrink);
      _q.setFromEuler(_e.set(d.r.x, d.r.y, d.r.z));
      _m.compose(d.p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
      this.mesh.setColorAt(i, d.c);
    }
    this.mesh.count = it.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear() { this.items.length = 0; this.mesh.count = 0; }
}

export class FX {
  constructor(scene, Q) {
    this.Q = Q;
    const k = Q.particles;
    const glow = glowTexture(THREE), puff = puffTexture();
    this.smoke = new Particles(scene, Math.round(2200 * k), puff, false, 2);
    this.fire = new Particles(scene, Math.round(1100 * k), puff, true, 3);
    this.glow = new Particles(scene, Math.round(1400 * k), glow, true, 4);
    this.debris = new Debris(scene, Q.maxDebris);

    const ringTex = ringTexture();
    this.rings = [];
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: new THREE.Color(3.5, 2.1, 1.1), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      s.visible = false;
      s.renderOrder = 5;
      scene.add(s);
      this.rings.push({ s, t: 1, size: 1 });
    }

    this.light = new THREE.PointLight('#ff9a4a', 0, 0, 2);
    this.light.position.set(0, -50, 0);
    scene.add(this.light);
    this.lightI = 0;

    this.trauma = 0;
    this.time = 0;
  }

  explosion(p, s = 1) {
    const q = this.Q.particles;
    const n = (x) => Math.max(1, Math.round(x * q * s));
    // white-hot flash
    this.glow.emit(p.x, p.y, p.z, 0, 0, 0, 0.2, 4 * s, 12 * s, [9, 6.5, 4, 1], [5, 1.6, 0.3, 0]);
    // fireball
    for (let i = 0; i < n(34); i++) {
      randUnit(_v);
      const sp = rand(3, 10) * s;
      this.fire.emit(p.x + _v.x * 0.6, p.y + _v.y * 0.6, p.z + _v.z * 0.6, _v.x * sp, _v.y * sp + 2.5, _v.z * sp,
        rand(0.45, 1.05), rand(1.6, 2.6) * s, rand(4, 7) * s, [6, 2.5, 0.65, 0.9], [1.2, 0.2, 0.04, 0], 3.2, 3);
    }
    // sparks
    for (let i = 0; i < n(70); i++) {
      randUnit(_v);
      const sp = rand(12, 34) * s;
      this.glow.emit(p.x, p.y, p.z, _v.x * sp, _v.y * sp + 5, _v.z * sp, rand(0.4, 1.3), rand(0.25, 0.45), 0.05,
        [16, 8, 2.2, 1], [5, 1.2, 0.2, 0], 1.4, -16);
    }
    // embers drifting up
    for (let i = 0; i < n(16); i++) {
      randUnit(_v);
      this.glow.emit(p.x + _v.x * 2, p.y + _v.y * 2, p.z + _v.z * 2, _v.x * 2, rand(1, 4), _v.z * 2, rand(2, 4), 0.3, 0.1,
        [9, 3.5, 0.8, 1], [3, 0.6, 0.1, 0], 0.6, 0.8);
    }
    // smoke column
    for (let i = 0; i < n(26); i++) {
      randUnit(_v);
      const r = rand(0.5, 2.2) * s;
      this.smoke.emit(p.x + _v.x * r, p.y + Math.abs(_v.y) * r, p.z + _v.z * r,
        _v.x * rand(1, 4), rand(1.5, 4.5), _v.z * rand(1, 4),
        rand(3, 6.5), rand(2.5, 4) * s, rand(8, 13) * s, [0.07, 0.055, 0.06, 0.92], [0.42, 0.36, 0.37, 0], 1.0, 0.5);
    }
    // chunks
    for (let i = 0; i < n(30); i++) {
      randUnit(_v);
      _u.set(_v.x * rand(6, 20) * s, Math.abs(_v.y) * rand(6, 16) * s + 4, _v.z * rand(6, 20) * s);
      this.debris.emit(p, _u, rand(0.12, 0.55));
    }
    this.ring(p, 16 * s);
    this.light.position.copy(p);
    this.lightI = Math.max(this.lightI, 1500 * s);
  }

  // A pulverised block: a burst of chunks in its own colour plus a puff of dust.
  chunks(t, color, c) {
    const q = this.Q.particles;
    _v.set(t.x - c.x, t.y - c.y, t.z - c.z).normalize();
    const n = Math.max(2, Math.round(5 * q));
    for (let i = 0; i < n; i++) {
      randUnit(_u);
      _u.multiplyScalar(rand(3, 8)).addScaledVector(_v, rand(6, 16));
      _u.y += rand(2, 7);
      this.debris.emit({ x: t.x + rand(-0.6, 0.6), y: t.y + rand(-0.5, 0.5), z: t.z + rand(-0.6, 0.6) }, _u, rand(0.35, 0.8), color);
    }
    this.smoke.emit(t.x, t.y, t.z, _v.x * 3, 1, _v.z * 3, rand(2.5, 4), 2, rand(5, 7), [0.5, 0.43, 0.38, 0.6], [0.6, 0.52, 0.47, 0], 1.3, 0.2);
  }

  ring(p, size) {
    let best = this.rings[0];
    for (const r of this.rings) if (r.t > best.t) best = r;
    best.t = 0;
    best.size = size;
    best.s.position.copy(p);
    best.s.visible = true;
  }

  muzzle(p, dir, rear) {
    this.glow.emit(p.x, p.y, p.z, dir.x * 5, dir.y * 5, dir.z * 5, 0.1, 0.8, 2.4, [12, 7, 2.5, 1], [5, 1.5, 0.2, 0]);
    for (let i = 0; i < 6; i++) {
      this.fire.emit(p.x, p.y, p.z, dir.x * rand(4, 10) + rand(-1, 1), dir.y * rand(4, 10) + rand(-1, 1), dir.z * rand(4, 10) + rand(-1, 1),
        rand(0.08, 0.18), 0.4, 1.2, [9, 4, 1, 1], [2, 0.4, 0.05, 0], 4, 0);
    }
    // back-blast: a small puff thrown sideways/up so it never fogs the camera
    for (let i = 0; i < 4; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.smoke.emit(rear.x, rear.y, rear.z, dir.z * side * rand(2, 5), rand(1, 3), -dir.x * side * rand(2, 5),
        rand(0.6, 1.1), 0.3, rand(1.2, 2), [0.5, 0.46, 0.46, 0.35], [0.6, 0.55, 0.55, 0], 3, 0.6);
    }
  }

  // Rocket exhaust + smoke trail between two points (spaced so it's continuous at any frame rate).
  trail(from, to, dir) {
    const dist = from.distanceTo(to);
    const steps = Math.min(10, Math.max(1, Math.ceil(dist / 0.35)));
    for (let i = 0; i < steps; i++) {
      const t = (i + Math.random()) / steps;
      const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t, z = from.z + (to.z - from.z) * t;
      this.smoke.emit(x, y, z, rand(-0.3, 0.3), rand(0, 0.5), rand(-0.3, 0.3), rand(1.3, 2.4), 0.3, rand(1.6, 2.8),
        [0.62, 0.56, 0.56, 0.6], [0.55, 0.48, 0.5, 0], 0.8, 0.35);
    }
    this.fire.emit(to.x, to.y, to.z, -dir.x * 3, -dir.y * 3, -dir.z * 3, 0.12, 0.7, 0.25, [10, 5, 1.4, 1], [3, 0.6, 0.05, 0]);
  }

  dust(p, scale = 1) {
    for (let i = 0; i < 2; i++) {
      this.smoke.emit(p.x + rand(-1, 1), Math.max(0.5, p.y), p.z + rand(-1, 1), rand(-2.5, 2.5), rand(0.5, 2), rand(-2.5, 2.5),
        rand(2, 3.5), 1.5 * scale, rand(4, 6) * scale, [0.5, 0.42, 0.37, 0.55], [0.6, 0.5, 0.46, 0], 1.2, 0.2);
    }
  }

  // Big billowing dust cloud around a building's footprint.
  collapseDust(b) {
    const q = this.Q.particles;
    const w = (b.nx * 2) / 2 + 1, d = (b.nz * 2) / 2 + 1;
    const n = Math.round(46 * q);
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2;
      const ox = Math.cos(ang), oz = Math.sin(ang);
      this.smoke.emit(b.x + ox * w * rand(0.4, 1.1), rand(0.6, 4), b.z + oz * d * rand(0.4, 1.1),
        ox * rand(3, 9), rand(0.5, 3), oz * rand(3, 9), rand(5, 9), rand(3, 5), rand(10, 17),
        [0.55, 0.45, 0.4, 0.6], [0.66, 0.56, 0.52, 0], 0.7, 0.15);
    }
  }

  addShake(a) { this.trauma = Math.min(1, this.trauma + a); }

  update(dt) {
    this.smoke.update(dt);
    this.fire.update(dt);
    this.glow.update(dt);
    this.debris.update(dt);
    for (const r of this.rings) {
      if (r.t >= 1) { r.s.visible = false; continue; }
      r.t = Math.min(1, r.t + dt / 0.45);
      const e = 1 - Math.pow(1 - r.t, 3);
      r.s.scale.setScalar(r.size * e);
      r.s.material.opacity = 1 - r.t;
    }
    this.lightI *= Math.exp(-dt * 6);
    this.light.intensity = this.lightI < 1 ? 0 : this.lightI;
  }

  // Trauma-based shake, applied after the camera is placed each frame (real time).
  applyShake(camera, rdt) {
    this.time += rdt;
    this.trauma = Math.max(0, this.trauma - rdt * 1.1);
    const s = this.trauma * this.trauma;
    if (s <= 0.0001) return;
    const t = this.time * 31;
    camera.position.x += (Math.sin(t * 1.13) + Math.sin(t * 2.71 + 1.3)) * 0.35 * s;
    camera.position.y += (Math.sin(t * 1.37 + 2.1) + Math.sin(t * 3.11)) * 0.35 * s;
    camera.rotateZ(Math.sin(t * 0.93 + 4.2) * 0.045 * s);
    camera.rotateX(Math.sin(t * 1.71 + 0.5) * 0.02 * s);
  }

  clear() {
    this.smoke.clear(); this.fire.clear(); this.glow.clear(); this.debris.clear();
  }
}
