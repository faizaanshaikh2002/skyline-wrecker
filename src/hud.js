// DOM HUD: score, rockets, banner, menus, fades.
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.lastPct = -1;
    this.bannerTimer = 0;
  }

  loading(msg, p) {
    $('loadmsg').textContent = msg;
    $('loadfill').style.width = Math.round(p * 100) + '%';
  }

  ready() {
    const el = $('loading');
    el.classList.add('gone');
    setTimeout(() => el.remove(), 800);
  }

  error(msg) {
    $('loadmsg').innerHTML = `<span id="error">${msg}</span>`;
  }

  showMenu(v) {
    $('menu').classList.toggle('hidden', !v);
    $('hud').classList.toggle('hidden', v);
  }

  showResult(v, rockets = 0) {
    $('result').classList.toggle('hidden', !v);
    if (v) {
      $('resultRockets').textContent = rockets;
      $('hud').classList.add('hidden');
    }
  }

  setMode(mode, goal) {
    $('modeLabel').innerHTML = mode === 'challenge' ? `CHALLENGE<br>GOAL ${goal}%` : 'SANDBOX';
    const g = $('goalmark');
    g.style.display = mode === 'challenge' ? 'block' : 'none';
    g.style.left = goal + '%';
  }

  setRockets(n) { $('rocketCount').textContent = n; }

  setPct(p) {
    const v = Math.min(100, Math.floor(p));
    if (v === this.lastPct) return;
    const up = v > this.lastPct && this.lastPct >= 0;
    this.lastPct = v;
    $('pct').textContent = v;
    $('pctbar').style.width = v + '%';
    if (up) {
      const el = $('pct').parentElement;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
  }

  banner(title, sub = '') {
    const el = $('banner');
    el.innerHTML = `<div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  crosshairKick() {
    const el = $('crosshair');
    el.classList.remove('kick');
    void el.offsetWidth;
    el.classList.add('kick');
  }

  setHidden(h) { document.body.classList.toggle('hud-off', h); }
  toggle() { this.setHidden(!document.body.classList.contains('hud-off')); }
  fade(v) { $('fade').style.opacity = v; }
  demoHint(v) { $('demoHint').classList.toggle('hidden', !v); }

  fps(text) {
    const el = $('fps');
    el.classList.remove('hidden');
    el.textContent = text;
  }
}
