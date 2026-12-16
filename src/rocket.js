// Rockets: accelerate along a straight line, ray-cast each step so they never tunnel through blocks.
import * as THREE from 'three';

function makeRocket() {
  const g = new THREE.Group();
  const mat = (c, e) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.3, flatShading: true, ...(e ? { emissive: e } : {}) });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 8), mat('#d8d4cf'));
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), mat('#ff3d3d'));
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 0.55;
  g.add(nose);
  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, 0.2), mat('#3c4060'));
    fin.position.set(Math.sin((i / 3) * Math.PI * 2) * 0.1, Math.cos((i / 3) * Math.PI * 2) * 0.1, -0.32);
    fin.rotation.z = -(i / 3) * Math.PI * 2;
    g.add(fin);
  }
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(12, 6, 1.6) }));
  flame.scale.set(1, 1, 2.4);
  flame.position.z = -0.6;
  g.add(flame);
  return g;
}

export class Rockets {
  constructor(scene, physics, fx) {
    this.scene = scene;
    this.physics = physics;
    this.fx = fx;
    this.list = [];
    this.proto = makeRocket();
    this._prev = new THREE.Vector3();
  }

  fire(origin, target, opts = {}) {
    const mesh = this.proto.clone();
    const dir = target.clone().sub(origin).normalize();
    mesh.position.copy(origin);
    mesh.lookAt(target);
    this.scene.add(mesh);
    this.list.push({ mesh, pos: origin.clone(), dir, age: 0, speed: 30, opts });
    return dir;
  }

  update(dt, onHit) {
    if (dt <= 0) return;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i];
      r.age += dt;
      r.speed = Math.min(95, r.speed + 150 * dt);
      const step = r.speed * dt;
      const toi = this.physics.raycast(r.pos, r.dir, step + 0.25);
      if (toi !== null || r.age > 5) {
        this.scene.remove(r.mesh);
        this.list.splice(i, 1);
        if (toi !== null) onHit(r.pos.clone().addScaledVector(r.dir, Math.max(0, toi - 0.15)), r.opts);
        continue;
      }
      this._prev.copy(r.pos);
      r.pos.addScaledVector(r.dir, step);
      r.mesh.position.copy(r.pos);
      r.mesh.rotateZ(dt * 9);
      if (r.age > 0.07) this.fx.trail(this._prev, r.pos, r.dir); // no smoke right in front of the camera
    }
  }

  clear() {
    for (const r of this.list) this.scene.remove(r.mesh);
    this.list.length = 0;
  }
}
