// Rapier physics world: ground, sleeping block bodies, ray casts and explosions.

export class Physics {
  constructor(RAPIER) {
    this.R = RAPIER;
    this._init();
  }

  _init() {
    const R = this.R;
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    const ground = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    this.world.createCollider(R.ColliderDesc.cuboid(500, 1, 500).setFriction(0.95).setRestitution(0.05), ground);
    this.ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.ball = null;
  }

  reset() {
    this.world.free();
    this._init();
  }

  // A dynamic box that starts asleep: the city stands still (and costs nothing) until hit.
  addBox(x, y, z, hx, hy, hz) {
    const R = this.R;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setSleeping(true)
        .setLinearDamping(0.04)
        .setAngularDamping(0.25)
    );
    this.world.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz).setDensity(1).setFriction(0.7).setRestitution(0.04),
      body
    );
    return body;
  }

  step(dt) {
    if (dt <= 0) return;
    this.world.timestep = dt;
    this.world.step();
  }

  // Distance along `dir` (unit vector) to the first collider, or null.
  raycast(origin, dir, max) {
    const r = this.ray;
    r.origin = { x: origin.x, y: origin.y, z: origin.z };
    r.dir = { x: dir.x, y: dir.y, z: dir.z };
    const hit = this.world.castRay(r, max, true);
    if (!hit) return null;
    return hit.timeOfImpact ?? hit.toi;
  }

  // Radial impulse: pushes every dynamic body within `radius` outward and up.
  // `power` is roughly the launch speed (m/s) at the centre. Returns the bodies hit.
  explode(c, radius, power) {
    const R = this.R;
    const hits = [];
    this.world.intersectionsWithShape(
      { x: c.x, y: c.y, z: c.z }, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(radius),
      (col) => {
        const b = col.parent();
        if (b && b.isDynamic()) hits.push(b);
        return true;
      }
    );
    for (const b of hits) {
      const p = b.translation();
      let dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
      const d = Math.hypot(dx, dy, dz) || 0.001;
      dx /= d; dy /= d; dz /= d;
      const f = Math.max(0, 1 - d / radius);
      // Steep falloff: the core gets blown clean out (it has to beat the friction of the storeys above).
      const v = power * (0.15 + 2.6 * f * f);
      const m = b.mass();
      b.applyImpulse({ x: dx * v * m, y: (dy * 0.55 + 0.45) * v * m, z: dz * v * m }, true);
      const tq = v * m * 0.12;
      b.applyTorqueImpulse({ x: (Math.random() - 0.5) * tq, y: (Math.random() - 0.5) * tq, z: (Math.random() - 0.5) * tq }, true);
    }
    return hits;
  }
}
