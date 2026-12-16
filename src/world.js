// Renderer, dusk sky, lights, ground, streets, lamps, far skyline and post-processing.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, glowTexture, canvasTexture, painter, worldUV } from './util.js';

// Low sun in the west, slightly behind the city: long shadows across the avenue.
export const SUN_DIR = new THREE.Vector3(-0.8, 0.3, -0.42).normalize();

const C = {
  skyTop: '#120f33',
  skyMid: '#4b3277',
  horizon: '#e07f6e',
  warm: '#ffa65c',
  sun: '#ffcf8a',
  fog: '#c9776f',
};

const BLOOM_BASE = 0.62;

export function createWorld(Q, canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Q.pixelRatio);
  renderer.shadowMap.enabled = Q.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.fog);
  scene.fog = new THREE.FogExp2(C.fog, 0.0034); // depth haze: far skyline melts into the dusk

  const camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1600);
  camera.position.set(0, 3, 46);

  const sky = makeSky();
  scene.add(sky);

  // Image-based light: bake the sunset sky (plus a dark ground) into an environment map, so glass,
  // car paint and wet asphalt reflect the dusk instead of flat grey.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), sky.material));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(400, 32), new THREE.MeshBasicMaterial({ color: '#241c28' }));
  envGround.rotation.x = -Math.PI / 2;
  envGround.position.y = -3;
  envScene.add(envGround);
  scene.environment = pmrem.fromScene(envScene, 0.015, 0.1, 500).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  // Lights
  const hemi = new THREE.HemisphereLight('#8f9bff', '#6a4646', 0.65);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffa964', 3.6);
  sun.position.copy(SUN_DIR).multiplyScalar(160);
  sun.castShadow = Q.shadows;
  sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
  const sc = sun.shadow.camera;
  sc.left = -64; sc.right = 64; sc.top = 64; sc.bottom = -64; sc.near = 20; sc.far = 420;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);

  buildGround(scene);
  buildLamps(scene);
  buildSkyline(scene, Q);

  // Post: HDR render -> bloom -> tone mapping + sRGB
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM_BASE, 0.55, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE);
  composer.addPass(grade);

  function resize() {
    const w = innerWidth, h = innerHeight;
    camera.aspect = w / h;
    camera.fov = w < h ? 74 : 58; // portrait phones need a wider view
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setPixelRatio(Q.pixelRatio);
    composer.setSize(w, h);
    if (Q.bloomScale < 1) bloom.setSize(Math.round(w * Q.pixelRatio * Q.bloomScale), Math.round(h * Q.pixelRatio * Q.bloomScale));
  }
  resize();
  addEventListener('resize', resize);

  let flash = 0;
  return {
    renderer, scene, camera, composer, sky, sun, bloom,
    flash(a) { flash = Math.min(1.6, flash + a); },
    render(rdt) {
      flash = Math.max(0, flash - rdt * 2.2);
      bloom.strength = BLOOM_BASE + flash * 0.8;
      grade.uniforms.uTime.value = (grade.uniforms.uTime.value + rdt) % 100;
      grade.uniforms.uRes.value.set(innerWidth, innerHeight);
      sky.position.copy(camera.position);
      composer.render();
    },
  };
}

// Filmic finish, applied in display space: split-tone (cool shadows, warm highlights),
// a touch of saturation, vignette and fine film grain.
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uRes;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, 1.08);
      c.rgb += vec3(-0.018, 0.0, 0.03) * (1.0 - l) + vec3(0.025, 0.01, -0.02) * l;
      vec2 d = vUv - 0.5;
      d.x *= uRes.x / max(uRes.y, 1.0) * 0.75;
      c.rgb *= mix(0.68, 1.0, smoothstep(0.85, 0.2, length(d)));
      float n = fract(sin(dot(floor(vUv * uRes) + fract(uTime) * 97.0, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (n - 0.5) * 0.03;
      gl_FragColor = c;
    }`,
};

function asphaltTextures() {
  const P = painter(512), S = 512, g = P.g;
  P.rect(0, 0, S, S, { a: '#2c2a31', h: 0.5, r: 0.88 });
  // repair patches and darker oily lanes: smoother, so they catch reflections
  for (let i = 0; i < 14; i++) {
    const w = 40 + Math.random() * 160, h = 30 + Math.random() * 120;
    const x = Math.random() * S, y = Math.random() * S, v = Math.random() < 0.5;
    P.rect(x, y, w, h, { a: v ? 'rgba(20,18,24,0.55)' : 'rgba(70,66,72,0.35)', r: v ? 0.5 : 0.8 });
  }
  P.grain(9000, 0.25, 0.12, 0.18);
  // cracks
  g.a.strokeStyle = 'rgba(10,8,12,0.7)';
  g.h.strokeStyle = 'rgba(0,0,0,0.6)';
  for (let i = 0; i < 7; i++) {
    let x = Math.random() * S, y = Math.random() * S;
    for (const c of [g.a, g.h]) { c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); }
    for (let k = 0; k < 14; k++) {
      x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.3) * 22;
      g.a.lineTo(x, y); g.h.lineTo(x, y);
    }
    g.a.stroke(); g.h.stroke();
  }
  return P.textures(THREE, 3);
}

function pavingTextures() {
  const P = painter(512), S = 512, n = 4, s = S / n;
  P.rect(0, 0, S, S, { a: '#3c363c', h: 0.3, r: 0.95, ao: 0.6 }); // joints
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 110 + Math.random() * 28 | 0;
      P.rect(i * s + 3, j * s + 3, s - 6, s - 6, { a: `rgb(${v + 6},${v},${v + 2})`, h: 0.55 + Math.random() * 0.06, r: 0.86, ao: 1 });
    }
  }
  P.grain(7000, 0.18, 0.08, 0.12);
  return P.textures(THREE, 5);
}

function groundMaterial(t, repeatTint) {
  return new THREE.MeshStandardMaterial({
    map: t.map, normalMap: t.normal, roughnessMap: t.orm, aoMap: t.orm, aoMapIntensity: 0.9,
    color: repeatTint || '#ffffff', roughness: 1, metalness: 0,
  });
}

function makeSky() {
  const col = (c) => new THREE.Color(c);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: col(C.skyTop) },
      uMid: { value: col(C.skyMid) },
      uHorizon: { value: col(C.fog) },
      uWarm: { value: col(C.warm) },
      uSunCol: { value: col(C.sun) },
      uSunDir: { value: SUN_DIR },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uMid, uHorizon, uWarm, uSunCol, uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float az = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz)), 0.0);
        vec3 hor = mix(uHorizon, uWarm, pow(az, 3.0) * 0.85);
        vec3 col = mix(hor, uMid, smoothstep(0.0, 0.32, h + (1.0 - az) * 0.04));
        col = mix(col, uTop, smoothstep(0.28, 0.95, h));
        col = mix(col, uHorizon, smoothstep(0.0, -0.06, h));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(s, 5.0) * 0.28 + pow(s, 60.0) * 0.9);
        col += uSunCol * smoothstep(0.9988, 0.9994, s) * 9.0;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

const flat = (w, d, x, z, y) => {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
};

function buildGround(scene) {
  // Paved plaza/sidewalks everywhere off the road (1 m slabs).
  const ground = new THREE.Mesh(worldUV(flat(2400, 2400, 0, 0, 0), 4), groundMaterial(pavingTextures(), '#b8aab0'));
  ground.receiveShadow = true;
  scene.add(ground);

  // Roads: the avenue runs toward the player (z), a cross street (x) and a back street.
  const roads = worldUV(mergeGeometries([
    flat(14, 260, 0, -30, 0.02),
    flat(260, 8, 0, 1, 0.021),
    flat(260, 7, 0, -32.5, 0.021),
  ]), 11);
  const road = new THREE.Mesh(roads, groundMaterial(asphaltTextures()));
  road.receiveShadow = true;
  scene.add(road);

  const lines = [];
  for (let z = 95; z > -150; z -= 6) if (!(z > -4 && z < 6) && !(z > -37 && z < -28)) lines.push(flat(0.22, 3, 0, z, 0.035));
  for (let x = -120; x < 120; x += 6) if (Math.abs(x) > 8) { lines.push(flat(3, 0.22, x, 1, 0.035)); }
  for (let x = -6; x <= 6.01; x += 1.5) { lines.push(flat(0.8, 2.4, x, 7, 0.036)); lines.push(flat(0.8, 2.4, x, -5, 0.036)); }
  const lineMesh = new THREE.Mesh(
    mergeGeometries(lines),
    new THREE.MeshStandardMaterial({ color: '#e8dcb0', emissive: '#3a2f1c', roughness: 0.8 })
  );
  lineMesh.receiveShadow = true;
  scene.add(lineMesh);

  // Curbs along the avenue
  const curbs = [];
  const curb = (len, x, z) => { const g = new THREE.BoxGeometry(0.3, 0.16, len); g.translate(x, 0.08, z); curbs.push(g); };
  for (const s of [-1, 1]) {
    curb(85, s * 7.15, 48);      // z 5.5 .. 90
    curb(25, s * 7.15, -16);     // z -28.5 .. -3.5
    curb(80, s * 7.15, -76);
  }
  const curbMesh = new THREE.Mesh(mergeGeometries(curbs), new THREE.MeshStandardMaterial({ color: '#8b8088', roughness: 0.9 }));
  curbMesh.receiveShadow = true;
  scene.add(curbMesh);
}

function buildLamps(scene) {
  const poles = [], bulbs = [], pools = [];
  for (const s of [-1, 1]) {
    for (const z of [44, 30, 16, -11, -24, -44]) {
      const x = s * 7.9;
      const pole = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6); pole.translate(x, 3.1, z); poles.push(pole);
      const arm = new THREE.BoxGeometry(1.5, 0.09, 0.09); arm.translate(x - s * 0.72, 6.15, z); poles.push(arm);
      const head = new THREE.BoxGeometry(0.6, 0.16, 0.32); head.translate(x - s * 1.42, 6.1, z); poles.push(head);
      const bulb = new THREE.BoxGeometry(0.48, 0.05, 0.22); bulb.translate(x - s * 1.42, 6.0, z); bulbs.push(bulb);
      pools.push(flat(7, 7, x - s * 1.6, z, 0.045));
    }
  }
  const poleMesh = new THREE.Mesh(mergeGeometries(poles), new THREE.MeshStandardMaterial({ color: '#2b2732', roughness: 0.6, metalness: 0.4 }));
  poleMesh.castShadow = true;
  scene.add(poleMesh);
  scene.add(new THREE.Mesh(mergeGeometries(bulbs), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 4.6, 2.4) })));
  // Fake light pools on the ground (cheap, no real lights)
  const pool = new THREE.Mesh(
    mergeGeometries(pools),
    new THREE.MeshBasicMaterial({ map: glowTexture(THREE), color: new THREE.Color(0.55, 0.32, 0.14), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })
  );
  scene.add(pool);
}

function skylineTextures() {
  const rnd = mulberry32(7);
  const S = 256, N = 8, cell = S / N;
  const map = canvasTexture(THREE, S, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#2a2732';
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) g.fillRect(i * cell + cell * 0.25, j * cell + cell * 0.25, cell * 0.5, cell * 0.45);
  });
  const emissive = canvasTexture(THREE, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (rnd() < 0.38) {
        const v = 150 + rnd() * 105 | 0;
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(i * cell + cell * 0.25, j * cell + cell * 0.25, cell * 0.5, cell * 0.45);
      }
    }
  });
  for (const t of [map, emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; }
  return { map, emissive };
}

function buildSkyline(scene, Q) {
  const rnd = mulberry32(99);
  const geos = [];
  for (let i = 0; i < Q.skyline; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 135 + rnd() * 150;
    const w = 10 + rnd() * 18, d = 10 + rnd() * 18;
    const h = 12 + Math.pow(rnd(), 2) * 58;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const ou = Math.floor(rnd() * 8) / 8, ov = Math.floor(rnd() * 8) / 8;
    for (let f = 0; f < 6; f++) {
      const width = f < 2 ? d : w;
      for (let k = 0; k < 4; k++) {
        const vi = f * 4 + k;
        if (f === 2 || f === 3) { uv.setXY(vi, 0.01, 0.99); continue; }
        uv.setXY(vi, uv.getX(vi) * (width / 16) + ou, uv.getY(vi) * (h / 13) + ov);
      }
    }
    g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    geos.push(g);
  }
  const tex = skylineTextures();
  const mesh = new THREE.Mesh(
    mergeGeometries(geos),
    new THREE.MeshStandardMaterial({ color: '#463c55', map: tex.map, emissiveMap: tex.emissive, emissive: '#ffb672', emissiveIntensity: 1.3, roughness: 0.9 })
  );
  scene.add(mesh);
}
