// Street props that make the block feel lived-in, all physics bodies that blasts can fling:
// parked cars, street trees, and blinking aviation lights on the tallest roofs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './util.js';

const CAR_COLORS = ['#b3302b', '#2c5b8a', '#e9e5dc', '#1c1c22', '#d2a62a', '#5b6d4b', '#8d939d', '#7a2f4f'];

// Paint a geometry one flat vertex colour (lets a whole prop share a single material).
function tint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}
const box = (w, h, d, x, y, z, color) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);

// Car body centred on its collider (1.8 x 1.4 x 4.2 m), nose toward +z.
function carGeometry(paint) {
  const y0 = -0.7;
  const parts = [
    box(1.8, 0.62, 4.2, 0, y0 + 0.62, 0, paint),                 // body
    box(1.62, 0.5, 2.15, 0, y0 + 1.17, -0.25, '#161c26'),        // glass cabin
    box(1.66, 0.08, 2.0, 0, y0 + 1.44, -0.3, paint),             // roof
    box(1.84, 0.2, 0.22, 0, y0 + 0.42, 2.08, '#1d1d22'),         // bumpers
    box(1.84, 0.2, 0.22, 0, y0 + 0.42, -2.08, '#1d1d22'),
  ];
  for (const sx of [-0.84, 0.84]) for (const sz of [-1.35, 1.35]) {
    const w = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10);
    w.rotateZ(Math.PI / 2).translate(sx, y0 + 0.36, sz);
    parts.push(tint(w, '#121115'));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

function carLights() {
  return mergeGeometries([
    box(0.36, 0.12, 0.04, -0.6, -0.12, 2.12, '#ffffff').scale(1, 1, 1),
    box(0.36, 0.12, 0.04, 0.6, -0.12, 2.12, '#ffffff'),
  ].concat([
    tint(new THREE.BoxGeometry(0.34, 0.1, 0.04).translate(-0.62, -0.1, -2.12), '#ff0000'),
    tint(new THREE.BoxGeometry(0.34, 0.1, 0.04).translate(0.62, -0.1, -2.12), '#ff0000'),
  ]));
}

// Tree centred on its collider (0.5 x 5 x 0.5 m): trunk + three low-poly canopy blobs.
function treeGeometry(rnd) {
  const y0 = -2.5;
  const parts = [tint(new THREE.CylinderGeometry(0.11, 0.17, 2.6, 6).translate(0, y0 + 1.3, 0), '#4a3528')];
  const greens = ['#3e5a2c', '#4a6833', '#36502a'];
  for (let i = 0; i < 3; i++) {
    const r = 0.9 + rnd() * 0.5;
    const g = new THREE.IcosahedronGeometry(r, 0);
    g.translate((rnd() - 0.5) * 0.9, y0 + 3 + i * 0.55 + rnd() * 0.3, (rnd() - 0.5) * 0.9);
    parts.push(tint(g, greens[i]));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

export class Props {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.items = [];
    this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45 });
    this.foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
    this.lightsMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.lightsMat.color.setScalar(2); // HDR so head/tail lights bloom
    this.beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.4, 0.3) });
    this.mastMat = new THREE.MeshStandardMaterial({ color: '#3a3940', roughness: 0.5, metalness: 0.6 });
    this.lightGeo = carLights();
    this.time = 0;
  }

  clear() {
    for (const it of this.items) this.scene.remove(it.group);
    this.items.length = 0;
  }

  _add(group, body) {
    group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.scene.add(group);
    this.items.push({ group, body });
    this._sync(this.items[this.items.length - 1]);
  }

  _body(x, y, z, hx, hy, hz, yaw, density) {
    const R = this.physics.R;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setSleeping(true).setLinearDamping(0.05).setAngularDamping(0.2)
    );
    this.physics.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setDensity(density).setFriction(0.8).setRestitution(0.1), body);
    return body;
  }

  build(city) {
    this.clear();
    const rnd = mulberry32(4242);
    // Parked cars: along both kerbs of the avenue, and on the cross street.
    const cars = [
      [-5.3, 18, 0], [-5.3, 12.5, 0], [-5.3, -13, 0], [-5.3, -19.5, 0], [-5.3, 31, 0],
      [5.3, 16.5, Math.PI], [5.3, -11.5, Math.PI], [5.3, -18, Math.PI], [5.3, -24.5, Math.PI],
      [-24, 3.4, Math.PI / 2], [-31, 3.4, Math.PI / 2], [21, -1.4, -Math.PI / 2], [28, -1.4, -Math.PI / 2],
    ];
    for (const [x, z, yaw] of cars) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(carGeometry(CAR_COLORS[(rnd() * CAR_COLORS.length) | 0]), this.paint));
      g.add(new THREE.Mesh(this.lightGeo, this.lightsMat));
      this._add(g, this._body(x, 0.7, z, 0.9, 0.7, 2.1, yaw, 0.32));
    }
    // Street trees on the sidewalks in front of the player.
    for (const s of [-1, 1]) {
      for (const z of [27.5, 35, 42.5, 50]) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(treeGeometry(rnd), this.foliage));
        this._add(g, this._body(s * 9.4, 2.5, z, 0.25, 2.5, 0.25, rnd() * 6, 0.4));
      }
    }
    // Aviation beacons on the three tallest roofs.
    const tall = [...city.buildings].sort((a, b) => b.height - a.height).slice(0, 3);
    for (const b of tall) {
      const g = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 4.6, 6), this.mastMat);
      g.add(mast);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), this.mastMat);
      base.position.y = -2.35;
      g.add(base);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), this.beaconMat);
      lamp.position.y = 2.35;
      g.add(lamp);
      const ox = (b.nx * 2) / 2 - 0.9, oz = (b.nz * 2) / 2 - 0.9;
      this._add(g, this._body(b.x - ox, b.height + 2.5, b.z + oz, 0.4, 2.5, 0.4, 0, 0.3));
    }
  }

  _sync(it) {
    const t = it.body.translation(), r = it.body.rotation();
    it.group.position.set(t.x, t.y, t.z);
    it.group.quaternion.set(r.x, r.y, r.z, r.w);
  }

  update(rdt) {
    for (const it of this.items) if (!it.body.isSleeping()) this._sync(it);
    // aviation lights blink
    this.time += rdt;
    const on = (this.time % 1.6) < 0.25;
    this.beaconMat.color.setRGB(on ? 9 : 0.15, on ? 0.5 : 0.01, on ? 0.35 : 0.01);
  }
}
