// All sound is synthesized with WebAudio: no audio files.

export class Sfx {
  constructor() {
    this.ctx = null;
  }

  // Must be called from a user gesture (click / tap / key) before sound can play.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5;
      comp.attack.value = 0.004; comp.release.value = 0.3;
      this.lp = ctx.createBiquadFilter();
      this.lp.type = 'lowpass';
      this.lp.frequency.value = 18000;
      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      this.bus = ctx.createGain();
      this.bus.connect(this.lp).connect(comp).connect(this.out).connect(ctx.destination);

      const len = ctx.sampleRate * 2;
      this.white = ctx.createBuffer(1, len, ctx.sampleRate);
      const w = this.white.getChannelData(0);
      for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
      this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
      const b = this.brown.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }

      this.curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; this.curve[i] = Math.tanh(x * 3); }

      // Continuous crumble rumble, its level driven by how much debris is moving.
      const src = ctx.createBufferSource();
      src.buffer = this.brown; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 150;
      this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
      src.connect(f).connect(this.rumbleGain).connect(this.bus);
      src.start();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  _noise(buf, t, dur) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur);
    return s;
  }

  _env(t, peak, attack, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  _filter(type, f0, f1, t, dur, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    return f;
  }

  launch() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this._noise(this.white, t, 1).connect(this._filter('bandpass', 3400, 380, t, 0.8, 0.9)).connect(this._env(t, 0.5, 0.012, 0.85)).connect(this.bus);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.18);
    o.connect(this._env(t, 0.55, 0.004, 0.22)).connect(this.bus);
    o.start(t); o.stop(t + 0.3);
  }

  boom(power = 1, dist = 20) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const vol = Math.min(1.2, power) * Math.max(0.3, 1 / (1 + dist / 70));
    const t = ctx.currentTime + Math.min(0.22, dist / 600); // a hint of speed-of-sound delay
    // crack
    const sh = ctx.createWaveShaper(); sh.curve = this.curve;
    this._noise(this.white, t, 2.6).connect(sh).connect(this._filter('lowpass', 7000, 90, t, 1.8)).connect(this._env(t, 0.85 * vol, 0.005, 2.4)).connect(this.bus);
    // body
    this._noise(this.brown, t, 3.4).connect(this._filter('lowpass', 500, 55, t, 2.6)).connect(this._env(t, 1.3 * vol, 0.02, 3.1)).connect(this.bus);
    // sub drop
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 1.1);
    o.connect(this._env(t, 0.95 * vol, 0.004, 1.4)).connect(this.bus);
    o.start(t); o.stop(t + 1.5);
    // debris crackle
    for (let i = 0; i < 8; i++) {
      const tt = t + 0.12 + Math.random() * 1.1;
      this._noise(this.white, tt, 0.09).connect(this._filter('highpass', 1500 + Math.random() * 3000, 1500 + Math.random() * 3000, tt, 0.05)).connect(this._env(tt, 0.05 + 0.13 * vol * Math.random(), 0.002, 0.06)).connect(this.bus);
    }
  }

  collapse() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this._noise(this.brown, t, 5.5).connect(this._filter('lowpass', 320, 90, t, 4.5)).connect(this._env(t, 1.1, 0.5, 4.6)).connect(this.bus);
    this._noise(this.white, t, 4).connect(this._filter('bandpass', 900, 300, t, 3.5, 0.6)).connect(this._env(t, 0.12, 0.3, 3.4)).connect(this.bus);
    const o = ctx.createOscillator();
    o.type = 'sine'; o.frequency.value = 41;
    o.connect(this._env(t, 0.55, 0.4, 3)).connect(this.bus);
    o.start(t); o.stop(t + 3.6);
  }

  rumble(level) {
    if (!this.ctx) return;
    this.rumbleGain.gain.setTargetAtTime(Math.min(0.75, level), this.ctx.currentTime, 0.25);
  }

  // Muffle everything during slow motion.
  slowmo(on) {
    if (!this.ctx) return;
    this.lp.frequency.setTargetAtTime(on ? 1100 : 18000, this.ctx.currentTime, on ? 0.08 : 0.4);
  }
}
