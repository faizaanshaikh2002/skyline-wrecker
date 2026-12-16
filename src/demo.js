// ?demo=1 : a scripted cinematic for clean screen-recorded takes.
// Orbit the city -> over-the-shoulder, 3 rockets -> the tallest tower topples in slow motion
// -> wide pull-back -> fade, rebuild, loop.
import * as THREE from 'three';
import { lerp, smooth } from './util.js';
import { BX } from './city.js';

const ORBIT_END = 6.5;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class Demo {
  constructor(G) {
    this.G = G;
    this.active = false;
  }

  start() {
    const G = this.G, c = G.city;
    this.active = true;
    this.t = 0;
    this.hitT = -1;
    this.resetting = false;
    const b5 = c.buildings[5], b1 = c.buildings[1], tw = c.tower;
    // Targets on the faces that look onto the avenue.
    this.shots = [
      { at: ORBIT_END + 1.4, target: new THREE.Vector3(b5.x - (b5.nx * BX) / 2 + 0.3, b5.height * 0.45, b5.z), power: 1 },
      { at: ORBIT_END + 3.3, target: new THREE.Vector3(b1.x + (b1.nx * BX) / 2 - 0.3, b1.height * 0.5, b1.z - 1), power: 1 },
      { at: ORBIT_END + 5.4, target: new THREE.Vector3(tw.x + (tw.nx * BX) / 2 - 0.3, 2.6, tw.z), power: 1.9, final: true },
    ];
    this.shots.forEach((s) => (s.fired = false));
    G.player.reset();
    G.player.scripted = true;
    G.fade(0);
  }

  // Returns 'player' when the over-the-shoulder camera should be used, else 'free'.
  update(rdt) {
    const G = this.G, cam = G.camera, tw = G.city.tower;
    const t = (this.t += rdt);

    if (t < ORBIT_END) {
      const k = t / ORBIT_END;
      const a = lerp(-1.15, 0.45, smooth(k));
      const r = lerp(82, 60, k);
      const h = lerp(38, 15, smooth(k));
      cam.position.set(Math.sin(a) * r, h, -4 + Math.cos(a) * r);
      cam.lookAt(0, 9, -6);
      return 'free';
    }

    if (this.hitT < 0 || t < this.hitT + 0.3) {
      const next = this.shots.find((s) => !s.fired);
      if (next) {
        G.player.aimAt(next.target, rdt, 6);
        G.player.pointAt(next.target);
        if (t >= next.at) {
          next.fired = true;
          G.fireAt(next.target, {
            power: next.power,
            onHit: next.final ? () => this.finalHit() : null,
          });
        }
      }
      return 'player';
    }

    const s = t - this.hitT;
    const H = tw.height;
    if (s < 6.8) {
      // Low hero angle from the crossroads while the tower falls across the avenue in slow motion.
      const k = smooth(s / 6.8);
      _a.set(lerp(6.5, 4.5, k), lerp(1.8, 3.4, k), lerp(9, 5.5, k));
      _b.set(lerp(tw.x + 2, tw.x + 11, k), lerp(H * 0.62, H * 0.2, k), tw.z + lerp(0, 1.5, k));
      cam.position.copy(_a);
      cam.lookAt(_b);
      return 'free';
    }
    if (s < 12) {
      const k = smooth((s - 6.8) / 5.2);
      cam.position.set(lerp(24, 44, k), lerp(14, 32, k), lerp(32, 56, k));
      cam.lookAt(-2, lerp(6, 4, k), -8);
      if (s > 11.2 && !this.resetting) { this.resetting = true; G.fade(1); }
      return 'free';
    }
    G.reset();
    this.start();
    return 'free';
  }

  finalHit() {
    const G = this.G;
    this.hitT = this.t;
    G.city.wake(G.city.tower);
    G.city.tower.collapsing = true;
    G.city.topple(G.city.tower, new THREE.Vector3(1, 0, 0.1).normalize(), 9.5);
    G.slowmo(0.2, 4.8);
  }
}
