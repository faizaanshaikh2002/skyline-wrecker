// The city block: 8 buildings made of physics blocks (wall blocks + floor slabs + roof props),
// drawn with a few InstancedMeshes and scored by how far each block has moved.
import * as THREE from 'three';
import { mulberry32, painter } from './util.js';

export const BX = 2;      // block width/depth (m)
export const BY = 1.6;    // block height (one storey)
export const SLAB = 0.4;  // floor slab thickness
const DOWN_FRACTION = 0.5; // a building is "down" when half its blocks are wrecked
const BASE_ZONE = 0.34;    // lower third of a building counts as its base
const BASE_FAIL = 0.28;    // lose this much of the base and it falls
const ALL_FAIL = 0.32;     // ...or this much of the whole building

// Facade tints multiply the painted texture (brick is already coloured, so its tints stay near white).
const TINTS = {
  brick: ['#ffffff', '#f1ddd2', '#e4d3c2', '#d8c2b8'],
  concrete: ['#eef0f4', '#dfe3ea', '#f0e8dd', '#e2ddd6'],
  stucco: ['#f6cfa4', '#ecbaae', '#cfdcc5', '#f3e0ac', '#d9cbe6'],
};

// x, z = footprint centre; nx, nz = blocks per side; layers = storeys
const LAYOUT = [
  { x: -12, z: 22, nx: 3, nz: 3, layers: 6, style: 'stucco' },
  { x: -13, z: 10, nx: 4, nz: 3, layers: 11, style: 'brick' },
  { x: -12, z: -8, nx: 3, nz: 3, layers: 18, style: 'concrete', tower: true },
  { x: -13, z: -23, nx: 4, nz: 4, layers: 9, style: 'brick' },
  { x: 13, z: 22, nx: 4, nz: 3, layers: 8, style: 'brick' },
  { x: 12, z: 10, nx: 3, nz: 4, layers: 14, style: 'concrete' },
  { x: 13, z: -9, nx: 4, nz: 4, layers: 10, style: 'stucco' },
  { x: 12, z: -24, nx: 3, nz: 3, layers: 13, style: 'stucco' },
];

// Interior light colours (multiplied into the emissive interior painted in each window).
const ROOM = [[1, 0.6, 0.3], [1, 0.68, 0.4], [1, 0.8, 0.58], [0.82, 0.86, 1], [1, 0.52, 0.24]];
const TV = [0.32, 0.48, 1];
const SHOP = [[1, 0.58, 0.26], [1, 0.3, 0.55], [0.3, 0.85, 1], [1, 0.85, 0.55], [0.55, 1, 0.5], [1, 0.7, 0.35]];

// ---------- procedural facades ----------
// Every texture tile is one storey of one block: a 2 m x 1.6 m face with one window.

const S = 256;
const WX = S * 0.2, WY = S * 0.13, WW = S * 0.6, WH = S * 0.6;

function paintInterior(P, x0, y0, w, h) {
  const g = P.g.e;
  const gr = g.createLinearGradient(0, y0, 0, y0 + h);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#d8d8d8'); gr.addColorStop(1, '#8a8a8a');
  g.fillStyle = gr; g.fillRect(x0, y0, w, h);
  const r = g.createRadialGradient(x0 + w * 0.6, y0, 2, x0 + w * 0.6, y0, h * 0.7);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(x0, y0, w, h);
  // curtain with folds on the left, furniture silhouettes at the bottom
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x0, y0, w * 0.2, h);
  g.fillStyle = 'rgba(0,0,0,0.25)';
  for (let i = 0; i < 4; i++) g.fillRect(x0 + i * w * 0.05, y0, 2, h);
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(x0 + w * 0.5, y0 + h * 0.72, w * 0.38, h * 0.28);
  g.fillRect(x0 + w * 0.3, y0 + h * 0.55, 4, h * 0.45);
  g.fillRect(x0 + w * 0.24, y0 + h * 0.5, w * 0.14, h * 0.07);
}

function paintWindow(P, frame, sill, lintel) {
  if (lintel) P.rect(WX - 14, WY - 20, WW + 28, 14, { a: lintel, h: 0.72, r: 0.8 });
  P.rect(WX - 7, WY - 7, WW + 14, WH + 14, { a: frame, h: 0.64, r: 0.55, ao: 0.9 });
  P.rect(WX - 2, WY - 2, WW + 4, WH + 4, { a: 'rgba(0,0,0,0.35)', h: 0.4, r: 0.5, ao: 0.6 });
  P.rect(WX, WY, WW, WH, { a: '#121721', h: 0.3, r: 0.05, m: 0.65, ao: 0.8 });
  paintInterior(P, WX, WY, WW, WH);
  const mull = { a: frame, h: 0.62, r: 0.55, e: '#000' };
  P.rect(WX + WW / 2 - 3, WY, 6, WH, mull);
  P.rect(WX, WY + WH * 0.34, WW, 5, mull);
  P.rect(WX - 12, WY + WH + 7, WW + 24, 10, { a: sill, h: 0.78, r: 0.8 });
  P.rect(WX - 12, WY + WH + 17, WW + 24, 4, { a: 'rgba(0,0,0,0.3)', ao: 0.7, r: 0.9 });
}

function brickFacade() {
  const P = painter(S);
  P.rect(0, 0, S, S, { a: '#b9ab9c', h: 0.42, r: 0.95, ao: 0.8 }); // mortar
  const rows = 16, bh = S / rows, bw = S / 8;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let x = -bw; x < S + bw; x += bw) {
      const v = Math.random();
      const col = `rgb(${150 + v * 40 | 0},${66 + v * 22 | 0},${48 + v * 14 | 0})`;
      P.rect(x + off + 1.5, r * bh + 1.5, bw - 3, bh - 3, { a: col, h: 0.55 + Math.random() * 0.05, r: 0.88, ao: 1 });
    }
  }
  P.grain(3000, 0.1, 0.05, 0.06);
  paintWindow(P, '#3b3640', '#cbbca8', '#cbbca8');
  return P.textures(THREE, 5);
}

function concreteFacade() {
  const P = painter(S);
  P.rect(0, 0, S, S, { a: '#cac5be', h: 0.5, r: 0.9 });
  P.grain(6000, 0.12, 0.06, 0.05);
  // weathering streaks below the sill
  const g = P.g.a;
  for (let i = 0; i < 9; i++) {
    const x = WX + Math.random() * WW, w = 3 + Math.random() * 8;
    const gr = g.createLinearGradient(0, WY + WH + 18, 0, S);
    gr.addColorStop(0, 'rgba(40,35,35,0.25)'); gr.addColorStop(1, 'rgba(40,35,35,0)');
    g.fillStyle = gr; g.fillRect(x, WY + WH + 18, w, S);
  }
  // panel seams and a spandrel band
  P.rect(0, S * 0.9, S, S * 0.1, { a: '#b8b2ab', h: 0.56, r: 0.85 });
  for (const [x, y, w, h] of [[0, 0, 3, S], [S - 3, 0, 3, S], [0, S * 0.9 - 2, S, 3], [0, 0, S, 2]]) P.rect(x, y, w, h, { a: '#7d7872', h: 0.3, r: 0.95, ao: 0.6 });
  paintWindow(P, '#2f3138', '#b9b4ad', null);
  return P.textures(THREE, 4);
}

function stuccoFacade() {
  const P = painter(S);
  P.rect(0, 0, S, S, { a: '#efe8dc', h: 0.5, r: 0.95 });
  P.grain(8000, 0.1, 0.06, 0.08);
  P.rect(0, S * 0.88, S, S * 0.07, { a: '#ddd4c6', h: 0.75, r: 0.85 });   // cornice band
  P.rect(0, S * 0.95, S, S * 0.02, { a: 'rgba(0,0,0,0.25)', ao: 0.6, r: 0.9 });
  // shutters
  for (const x of [WX - 34, WX + WW + 10]) {
    P.rect(x, WY - 2, 24, WH + 4, { a: '#4a6a62', h: 0.6, r: 0.7 });
    for (let y = WY + 4; y < WY + WH; y += 8) P.rect(x + 2, y, 20, 2, { a: 'rgba(0,0,0,0.35)', h: 0.5, ao: 0.8, r: 0.7 });
  }
  paintWindow(P, '#f4efe6', '#e2d9cb', null);
  return P.textures(THREE, 4);
}

function shopFacade() {
  const P = painter(S);
  P.rect(0, 0, S, S, { a: '#3a3440', h: 0.5, r: 0.7 });
  P.grain(2000, 0.1, 0.05, 0.03);
  // sign band with glowing lettering
  P.rect(8, 10, S - 16, S * 0.18, { a: '#221d28', h: 0.62, r: 0.5 });
  let x = 22;
  while (x < S - 30) {
    const w = 6 + Math.random() * 14;
    P.rect(x, 20, w, S * 0.18 - 20, { e: '#ffffff', a: '#ddd' });
    x += w + 4 + Math.random() * 6;
  }
  // big storefront
  const y0 = S * 0.27, h = S * 0.63;
  P.rect(6, y0 - 6, S - 12, h + 12, { a: '#1b1a20', h: 0.62, r: 0.4, m: 0.5 });
  P.rect(12, y0, S - 24, h, { a: '#10141c', h: 0.32, r: 0.05, m: 0.7, ao: 0.85 });
  const g = P.g.e;
  const gr = g.createLinearGradient(0, y0, 0, y0 + h);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(1, '#9a9a9a');
  g.fillStyle = gr; g.fillRect(12, y0, S - 24, h);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  for (let i = 0; i < 3; i++) g.fillRect(16, y0 + h * (0.3 + i * 0.25), S - 32, 4);  // shelves
  for (let i = 0; i < 9; i++) g.fillRect(20 + Math.random() * (S - 60), y0 + h * (0.12 + Math.floor(Math.random() * 3) * 0.25), 8 + Math.random() * 14, h * 0.15);
  P.rect(S / 2 - 3, y0, 6, h, { a: '#1b1a20', h: 0.6, e: '#000', r: 0.4 });
  P.rect(0, S * 0.92, S, S * 0.08, { a: '#2a262e', h: 0.55, r: 0.6 }); // kick plate
  return P.textures(THREE, 3);
}

// MeshStandardMaterial whose emissive is multiplied by a per-instance colour (iGlow):
// each block has its own interior light colour/brightness, or none (dark window).
function facadeMaterial(t) {
  const m = new THREE.MeshStandardMaterial({
    map: t.map, emissiveMap: t.emissive, emissive: '#ffffff', emissiveIntensity: 1,
    normalMap: t.normal, roughnessMap: t.orm, metalnessMap: t.orm, aoMap: t.orm, aoMapIntensity: 0.85,
    roughness: 1, metalness: 1,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 iGlow;\nvarying vec3 vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = iGlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;');
  };
  return m;
}

// Box with the texture on its four sides; top/bottom faces sample a plain wall pixel.
function facadeBox() {
  const g = new THREE.BoxGeometry(BX, BY, BX);
  const uv = g.attributes.uv;
  for (const f of [2, 3]) for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, 0.03, 0.98);
  return g;
}

function instanced(geo, mat, n, glow) {
  const m = new THREE.InstancedMesh(glow ? geo.clone() : geo, mat, Math.max(1, n));
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (glow) m.geometry.setAttribute('iGlow', new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3));
  m.castShadow = true;
  m.receiveShadow = true;
  m.frustumCulled = false;
  m.count = 0;
  return m;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _c = new THREE.Color();

export class City {
  constructor(scene, physics, Q) {
    this.physics = physics;
    this.layout = LAYOUT.map((b) => ({ ...b, layers: Math.max(4, Math.round(b.layers * Q.heightScale)) }));

    let walls = 0, slabs = 0, shops = 0;
    for (const b of this.layout) {
      const ring = 2 * b.nx + 2 * b.nz - 4;
      walls += ring * (b.layers - 1);
      shops += ring;
      slabs += Math.ceil(b.layers / 3);
    }
    const box = facadeBox();
    const unit = new THREE.BoxGeometry(1, 1, 1);
    this.meshes = {
      brick: instanced(box, facadeMaterial(brickFacade()), walls, true),
      concrete: instanced(box, facadeMaterial(concreteFacade()), walls, true),
      stucco: instanced(box, facadeMaterial(stuccoFacade()), walls, true),
      shop: instanced(box, facadeMaterial(shopFacade()), shops, true),
      slab: instanced(unit, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), slabs),
      prop: instanced(unit, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, metalness: 0.5 }), this.layout.length * 2),
    };
    for (const m of Object.values(this.meshes)) scene.add(m);
  }

  build() {
    const rnd = mulberry32(20261215);
    const P = this.physics, M = this.meshes;
    const cnt = {};
    for (const k in M) cnt[k] = 0;
    this.blocks = [];
    this.buildings = [];
    this.byHandle = new Map();
    this.blockByHandle = new Map();
    this.pending = [];
    this.total = 0;
    this.destroyed = 0;

    const add = (key, body, scale, color, bld, scored, glow) => {
      const mesh = M[key], idx = cnt[key]++;
      const t = body.translation();
      _p.set(t.x, t.y, t.z); _q.identity();
      _m.compose(_p, _q, scale);
      mesh.setMatrixAt(idx, _m);
      mesh.setColorAt(idx, color);
      if (glow) mesh.geometry.attributes.iGlow.setXYZ(idx, glow[0], glow[1], glow[2]);
      const k = { body, mesh, idx, scale, x0: t.x, y0: t.y, z0: t.z, dead: false, removed: false, b: scored ? bld : null, color: color.clone(), slab: key === 'slab' };
      this.blocks.push(k);
      this.blockByHandle.set(body.handle, k);
      bld.all.push(k);
      if (scored) { bld.scored++; this.total++; }
      this.byHandle.set(body.handle, bld);
    };

    const wallScale = new THREE.Vector3(0.982, 0.982, 0.982);
    const glow = [0, 0, 0];
    const pick = (arr, k) => { const c = arr[(rnd() * arr.length) | 0]; glow[0] = c[0] * k; glow[1] = c[1] * k; glow[2] = c[2] * k; return glow; };

    this.layout.forEach((L, bi) => {
      const bld = { ...L, index: bi, all: [], scored: 0, destroyed: 0, down: false, height: 0, baseScored: 0, baseDead: 0, collapsing: false };
      const tints = TINTS[L.style];
      const base = new THREE.Color(tints[bi % tints.length]);
      const x0 = L.x - (L.nx * BX) / 2, z0 = L.z - (L.nz * BX) / 2;
      let y = 0;
      for (let l = 0; l < L.layers; l++) {
        for (let i = 0; i < L.nx; i++) {
          for (let j = 0; j < L.nz; j++) {
            if (i > 0 && i < L.nx - 1 && j > 0 && j < L.nz - 1) continue; // hollow inside
            const body = P.addBox(x0 + (i + 0.5) * BX, y + BY / 2, z0 + (j + 0.5) * BX, BX / 2, BY / 2, BX / 2);
            let key, g;
            if (l === 0) {
              key = 'shop';
              g = pick(SHOP, 0.85 + rnd() * 0.8);
              _c.set('#ffffff').multiplyScalar(0.8 + rnd() * 0.3);
            } else {
              key = L.style;
              const r = rnd();
              if (r < 0.34) g = pick(ROOM, 0.75 + rnd() * 0.75);
              else if (r < 0.38) { glow[0] = TV[0] * 0.6; glow[1] = TV[1] * 0.6; glow[2] = TV[2] * 0.6; g = glow; }
              else { glow[0] = glow[1] = glow[2] = 0; g = glow; }
              _c.copy(base).multiplyScalar(0.9 + rnd() * 0.16);
            }
            add(key, body, wallScale, _c, bld, true, g);
          }
        }
        y += BY;
        if ((l + 1) % 3 === 0 || l === L.layers - 1) {
          const sx = L.nx * BX + 0.3, sz = L.nz * BX + 0.3;
          const body = P.addBox(L.x, y + SLAB / 2, L.z, sx / 2, SLAB / 2, sz / 2);
          _c.set('#8f8892').multiplyScalar(0.9 + rnd() * 0.15);
          add('slab', body, new THREE.Vector3(sx, SLAB, sz), _c, bld, true);
          y += SLAB;
        }
      }
      bld.height = y;
      for (const k of bld.all) if (k.b && k.y0 < y * BASE_ZONE) bld.baseScored++;
      // Roof props: AC units / water tanks
      const n = L.layers > 10 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const w = 1.2 + rnd() * 0.8, d = 1 + rnd() * 0.8;
        const h = k === 1 ? 1.6 + rnd() * 1.2 : 0.8 + rnd() * 0.5;
        const px = L.x + (rnd() - 0.5) * (L.nx * BX - w - 1.2);
        const pz = L.z + (rnd() - 0.5) * (L.nz * BX - d - 1.2);
        const body = P.addBox(px, y + h / 2, pz, w / 2, h / 2, d / 2);
        _c.set(k === 0 ? '#a3abb5' : '#7c5848');
        add('prop', body, new THREE.Vector3(w, h, d), _c, bld, false);
      }
      this.buildings.push(bld);
    });

    for (const key in M) {
      const m = M[key];
      m.count = cnt[key];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      if (m.geometry.attributes.iGlow) m.geometry.attributes.iGlow.needsUpdate = true;
    }
    this.tower = this.buildings.find((b) => b.tower);
  }

  get percent() { return this.total ? (this.destroyed / this.total) * 100 : 0; }

  // Wake every block of each building touched by an explosion, so nothing floats.
  wakeFromHits(bodies) {
    const set = new Set();
    for (const b of bodies) { const bld = this.byHandle.get(b.handle); if (bld) set.add(bld); }
    for (const bld of set) this.wake(bld);
    return set;
  }

  wake(bld) { for (const k of bld.all) if (!k.removed) k.body.wakeUp(); }

  _kill(k) {
    if (k.dead || !k.b) return;
    k.dead = true;
    const b = k.b;
    b.destroyed++;
    if (k.y0 < b.height * BASE_ZONE) b.baseDead++;
    this.destroyed++;
    if (!b.down && b.destroyed >= b.scored * DOWN_FRACTION) { b.down = true; this.pending.push(b); }
  }

  // Blocks in the blast core are pulverised: removed from physics, replaced by flying chunks.
  // This punches a real hole so the storeys above lose their support.
  shatter(bodies, c, coreR, onChunk) {
    let n = 0;
    for (const body of bodies) {
      const k = this.blockByHandle.get(body.handle);
      if (!k || k.removed || k.slab) continue;
      const t = body.translation();
      const d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z);
      if (d > coreR) continue;
      onChunk?.(t, k.color);
      this.physics.world.removeRigidBody(body);
      k.removed = true;
      this._kill(k);
      _m.makeScale(0, 0, 0);
      k.mesh.setMatrixAt(k.idx, _m);
      k.mesh.instanceMatrix.needsUpdate = true;
      n++;
    }
    return n;
  }

  // Structural failure: once enough of a building's lower storeys are gone (or it's badly
  // damaged overall) it leans toward the blast and comes down. Returns true if it started falling.
  checkFailure(bld, blast) {
    if (bld.collapsing || bld.down) return false;
    const base = bld.baseDead / Math.max(1, bld.baseScored);
    const all = bld.destroyed / Math.max(1, bld.scored);
    if (base < BASE_FAIL && all < ALL_FAIL) return false;
    bld.collapsing = true;
    const dir = new THREE.Vector3(blast.x - bld.x, 0, blast.z - bld.z);
    if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
    dir.normalize();
    this.wake(bld);
    this.topple(bld, dir, 5.5);
    return true;
  }

  // Push a building over: blocks higher up get a bigger shove.
  topple(bld, dir, speed) {
    for (const k of bld.all) {
      if (k.removed) continue;
      const t = k.body.translation();
      const h = Math.max(0, t.y) / bld.height;
      const m = k.body.mass();
      const v = speed * Math.pow(h, 1.3);
      k.body.applyImpulse({ x: dir.x * v * m, y: 0, z: dir.z * v * m }, true);
    }
  }

  // Copy awake bodies into the instanced meshes; detect wrecked blocks and fallen buildings.
  update(onDust) {
    const events = this.pending;
    this.pending = [];
    let moving = 0, energy = 0, dirty = false;
    for (const k of this.blocks) {
      if (k.removed) continue;
      const body = k.body;
      if (body.isSleeping()) continue;
      const t = body.translation(), r = body.rotation();
      _p.set(t.x, t.y, t.z); _q.set(r.x, r.y, r.z, r.w);
      _m.compose(_p, _q, k.scale);
      k.mesh.setMatrixAt(k.idx, _m);
      dirty = true;
      const v = body.linvel();
      const sp2 = v.x * v.x + v.y * v.y + v.z * v.z;
      if (sp2 > 0.6) { moving++; energy += Math.min(sp2, 150); }
      if (!k.dead && k.b) {
        const dx = t.x - k.x0, dy = t.y - k.y0, dz = t.z - k.z0;
        const up = 1 - 2 * (r.x * r.x + r.z * r.z);
        if (dx * dx + dy * dy + dz * dz > 1.2 || up < 0.9) {
          this._kill(k);
          if (this.pending.length) { events.push(...this.pending); this.pending = []; }
        }
      }
      if (onDust && sp2 > 14 && t.y < 2.5 && v.y < -2 && Math.random() < 0.05) onDust(t);
    }
    if (dirty) for (const key in this.meshes) this.meshes[key].instanceMatrix.needsUpdate = true;
    const fails = [];
    for (const b of this.buildings) if (b.lastBlast && this.checkFailure(b, b.lastBlast)) fails.push(b);
    return { moving, energy, events, fails };
  }
}
