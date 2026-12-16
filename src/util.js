// Small shared helpers.

// Seeded random so the city looks the same every rebuild (and in the demo).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Random unit vector, written into `out` ({x,y,z} with .set).
export function randUnit(out) {
  const u = Math.random() * 2 - 1;
  const th = Math.random() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return out.set(s * Math.cos(th), u, s * Math.sin(th));
}

export function canvasTexture(THREE, size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return new THREE.CanvasTexture(c);
}

// Soft round glow (white, alpha falls off).
export function glowTexture(THREE) {
  return canvasTexture(THREE, 64, (g, S) => {
    const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.22, 'rgba(255,255,255,0.75)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, S, S);
  });
}

// ---------- procedural texture helpers ----------

// Paints albedo (a), emissive (e), height (h) and packed AO/roughness/metalness (o) canvases in step.
export function painter(S) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const C = { a: mk(), e: mk(), h: mk(), o: mk() };
  const g = { a: C.a.getContext('2d'), e: C.e.getContext('2d'), h: C.h.getContext('2d'), o: C.o.getContext('2d') };
  const gray = (v) => { const n = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${n},${n},${n})`; };
  const orm = (ao, r, m) => `rgb(${Math.round(ao * 255)},${Math.round(r * 255)},${Math.round(m * 255)})`;
  g.e.fillStyle = '#000'; g.e.fillRect(0, 0, S, S);
  g.h.fillStyle = gray(0.5); g.h.fillRect(0, 0, S, S);
  g.o.fillStyle = orm(1, 0.9, 0); g.o.fillRect(0, 0, S, S);
  return {
    S, C, g, gray,
    // o: { a: albedo css, h: height 0..1, r: roughness, m: metalness, ao: occlusion, e: emissive css }
    rect(x, y, w, h, o) {
      if (o.a) { g.a.fillStyle = o.a; g.a.fillRect(x, y, w, h); }
      if (o.h != null) { g.h.fillStyle = gray(o.h); g.h.fillRect(x, y, w, h); }
      if (o.r != null) { g.o.fillStyle = orm(o.ao ?? 1, o.r, o.m ?? 0); g.o.fillRect(x, y, w, h); }
      if (o.e) { g.e.fillStyle = o.e; g.e.fillRect(x, y, w, h); }
    },
    // Fine grain: random specks on albedo and height.
    grain(n, dark = 0.08, light = 0.05, hAmp = 0.04) {
      for (let i = 0; i < n; i++) {
        const x = Math.random() * S, y = Math.random() * S, s = 1 + Math.random() * 2.5;
        const up = Math.random() < 0.5;
        g.a.fillStyle = up ? `rgba(255,255,255,${Math.random() * light})` : `rgba(30,20,15,${Math.random() * dark})`;
        g.a.fillRect(x, y, s, s);
        g.h.fillStyle = up ? `rgba(255,255,255,${Math.random() * hAmp})` : `rgba(0,0,0,${Math.random() * hAmp})`;
        g.h.fillRect(x, y, s, s);
      }
    },
    textures(THREE, normalStrength = 4) {
      const tex = (c, srgb) => {
        const t = new THREE.CanvasTexture(c);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
      };
      const normal = normalMapFromHeight(THREE, C.h, normalStrength);
      normal.anisotropy = 8;
      normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
      return { map: tex(C.a, true), emissive: tex(C.e, true), orm: tex(C.o, false), normal };
    },
  };
}

// Tangent-space normal map from a grey height canvas (OpenGL convention, as three.js expects).
export function normalMapFromHeight(THREE, hc, strength = 4) {
  const S = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, S, S).data;
  const out = document.createElement('canvas');
  out.width = out.height = S;
  const g = out.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  const h = (x, y) => src[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const nx = -(h(x + 1, y) - h(x - 1, y)) * strength;
      const ny = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      d[i] = (nx / l * 0.5 + 0.5) * 255;
      d[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      d[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(out);
}

// Flat ground geometry: UVs from world x/z so textures tile at a fixed real-world size.
export function worldUV(geo, tile) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
  return geo;
}
