// Skyline Wrecker: boot, game state and the main loop.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { getQuality } from './quality.js';
import { createWorld } from './world.js';
import { Physics } from './physics.js';
import { City } from './city.js';
import { FX } from './fx.js';
import { Sfx } from './audio.js';
import { Player } from './player.js';
import { Rockets } from './rocket.js';
import { HUD } from './hud.js';
import { Demo } from './demo.js';
import { Props } from './props.js';

const WIN_PCT = 75;       // Challenge: wreck this much of the city (≈ 7 of 8 buildings down)
const FIRE_COOLDOWN = 0.4;
const BIG_HIT = 30;       // bodies hit by one blast that trigger a slow-mo moment

const hud = new HUD();

async function boot() {
  hud.loading('Loading physics…', 0.35);
  await RAPIER.init();
  hud.loading('Building the city…', 0.7);
  await new Promise((r) => setTimeout(r, 30));

  const Q = getQuality();
  document.body.classList.toggle('touch', Q.touch);
  const canvas = document.getElementById('game');
  const W = createWorld(Q, canvas);
  const physics = new Physics(RAPIER);
  const fx = new FX(W.scene, Q);
  const sfx = new Sfx();
  const city = new City(W.scene, physics, Q);
  city.build();
  const props = new Props(W.scene, physics);
  props.build(city);
  const player = new Player(W.scene, W.camera, canvas);
  const rockets = new Rockets(W.scene, physics, fx);

  const state = {
    mode: 'menu', rockets: 0, down: 0, cool: 0, winT: -1,
    timeScale: 1, targetScale: 1, slowT: 0, menuT: 0,
  };

  // ---------- game actions ----------
  function slowmo(scale, dur) {
    state.targetScale = Math.min(state.targetScale, scale);
    state.slowT = Math.max(state.slowT, dur);
    sfx.slowmo(true);
  }

  function resetCity() {
    physics.reset();
    city.build();
    props.build(city);
    rockets.clear();
    fx.clear();
    state.down = 0;
    state.winT = -1;
    state.targetScale = state.timeScale = 1;
    state.slowT = 0;
    sfx.slowmo(false);
    hud.setPct(0);
  }

  function fireAt(target, opts = {}) {
    player.pointAt(target);
    const origin = player.muzzle.getWorldPosition(new THREE.Vector3());
    const rear = player.rear.getWorldPosition(new THREE.Vector3());
    const dir = rockets.fire(origin, target, opts);
    fx.muzzle(origin, dir, rear);
    fx.addShake(0.18);
    sfx.launch();
    player.kick();
  }

  function playerFire() {
    if (state.mode !== 'sandbox' && state.mode !== 'challenge') return;
    if (state.cool > 0 || state.winT >= 0) return;
    sfx.unlock();
    state.cool = FIRE_COOLDOWN;
    fireAt(player.aim.clone());
    state.rockets++;
    hud.setRockets(state.rockets);
    hud.crosshairKick();
  }
  player.onFire = playerFire;

  function onRocketHit(p, opts) {
    const power = opts.power ?? 1;
    const hits = physics.explode(p, 5 * Math.pow(power, 0.6), 17 * Math.sqrt(power));
    for (const b of city.wakeFromHits(hits)) b.lastBlast = p.clone();
    city.shatter(hits, p, 2.7 * Math.sqrt(power), (t, color) => fx.chunks(t, color, p));
    fx.explosion(p, Math.min(power, 1.3)); // bigger blasts push harder but don't white out the frame
    const d = p.distanceTo(W.camera.position);
    sfx.boom(power, d);
    fx.addShake(Math.min(0.9, 0.3 + 10 / Math.max(d, 8)) * Math.min(power, 1.4));
    W.flash(0.45 * power);
    if (hits.length >= BIG_HIT) slowmo(0.3, 0.9);
    opts.onHit?.(p);
  }

  function onBuildingDown(b) {
    state.down++;
    hud.banner('BUILDING DOWN!', `${state.down} / ${city.buildings.length} TOWERS`);
    sfx.collapse();
    fx.collapseDust(b);
    fx.addShake(0.45);
    slowmo(0.35, 1.3);
  }

  function start(mode) {
    sfx.unlock();
    resetCity();
    state.mode = mode;
    state.rockets = 0;
    hud.showResult(false);
    hud.showMenu(false);
    hud.setMode(mode, WIN_PCT);
    hud.setRockets(0);
    player.reset();
    player.scripted = false;
    player.enabled = true;
    document.activeElement?.blur?.(); // so Space can't re-press the menu button
    canvas.focus();
    if (!Q.touch) player.requestLock();
  }

  function menu() {
    state.mode = 'menu';
    player.enabled = false;
    document.exitPointerLock?.();
    hud.showResult(false);
    hud.showMenu(true);
  }

  // ---------- UI wiring ----------
  document.querySelectorAll('#menu [data-mode]').forEach((b) => b.addEventListener('click', () => start(b.dataset.mode)));
  document.getElementById('againBtn').addEventListener('click', () => start('challenge'));
  document.getElementById('menuBtn').addEventListener('click', menu);
  const fireBtn = document.getElementById('fireBtn');
  fireBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); playerFire(); });

  addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') hud.toggle();
    if (state.mode === 'demo') return;
    if (e.code === 'KeyR' && state.mode === 'sandbox') resetCity();
    if (e.code === 'KeyR' && state.mode === 'challenge') start('challenge');
    if (e.code === 'KeyM' && (state.mode === 'sandbox' || state.mode === 'challenge')) menu();
  });

  // ---------- demo ----------
  const G = {
    camera: W.camera, player, city,
    fireAt, slowmo,
    reset: resetCity,
    fade: (v) => hud.fade(v),
  };
  const demo = new Demo(G);
  if (Q.demo) {
    state.mode = 'demo';
    hud.setHidden(true);
    hud.demoHint(true);
    demo.start();
    // First click unlocks audio and restarts the take from the top.
    addEventListener('click', () => {
      if (sfx.ctx) return;
      sfx.unlock();
      hud.demoHint(false);
      resetCity();
      demo.start();
    });
  } else {
    hud.showMenu(true);
  }

  // ---------- loop ----------
  const dust = (t) => fx.dust(t);
  let last = performance.now();
  let fpsT = 0, fpsN = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const rdt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (state.slowT > 0) {
      state.slowT -= rdt;
      if (state.slowT <= 0) { state.targetScale = 1; sfx.slowmo(false); }
    }
    state.timeScale += (state.targetScale - state.timeScale) * (1 - Math.exp(-rdt * 7));
    const dt = rdt * state.timeScale;

    const sub = rdt > 0.021 ? Q.substeps : 1;
    for (let i = 0; i < sub; i++) physics.step(dt / sub);
    const st = city.update(dust);
    for (const b of st.events) onBuildingDown(b);
    for (const b of st.fails) { sfx.collapse(); fx.addShake(0.35); slowmo(0.4, 1.6); }
    sfx.rumble(st.energy / 4500);
    rockets.update(dt, onRocketHit);
    props.update(rdt);
    state.cool -= rdt;

    if (state.mode === 'demo') {
      const m = demo.update(rdt);
      player.update(rdt, physics, m === 'player');
    } else if (state.mode === 'menu' || state.mode === 'result') {
      state.menuT += rdt;
      const a = state.menuT * 0.06 + 0.4;
      const R = W.camera.aspect < 1 ? 92 : 64; // portrait screens need to stand further back
      W.camera.position.set(Math.sin(a) * R, R * 0.34, -6 + Math.cos(a) * R);
      W.camera.lookAt(0, 8, -6);
      player.update(rdt, physics, false);
    } else {
      player.update(rdt, physics, true);
    }

    fx.update(dt);
    fx.applyShake(W.camera, rdt);

    hud.setPct(city.percent);
    if (state.mode === 'challenge') {
      if (state.winT < 0 && city.percent >= WIN_PCT) state.winT = 0;
      if (state.winT >= 0) {
        state.winT += rdt;
        if (state.winT > 3) {
          state.mode = 'result';
          player.enabled = false;
          document.exitPointerLock?.();
          hud.showResult(true, state.rockets);
        }
      }
    }

    W.render(rdt);

    if (Q.fps) {
      fpsT += rdt; fpsN++;
      if (fpsT > 0.5) {
        hud.fps(`${Math.round(fpsN / fpsT)} fps · ${Q.level}\nawake ${st.moving} · bodies ${city.blocks.length}`);
        fpsT = 0; fpsN = 0;
      }
    }
  }

  // Debug / recording helpers in the console.
  window.game = { state, city, props, physics, player, W, Q, start, menu, resetCity, fireAt, slowmo, demo };

  requestAnimationFrame((t) => { last = t; frame(t); });
  hud.loading('Ready', 1);
  setTimeout(() => hud.ready(), 150);
}

boot().catch((err) => {
  console.error(err);
  hud.error(`Couldn't start the game: ${err.message || err}. Try a recent Chrome, Safari or Firefox with WebGL enabled.`);
});
