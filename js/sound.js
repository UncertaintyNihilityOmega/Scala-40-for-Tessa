'use strict';
/* Synthesised sound effects (no audio files). */
const Sfx = {
  ctx: null, on: true,
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try { const A = window.AudioContext || window.webkitAudioContext; if (A) this.ctx = new A(); } catch (e) { this.ctx = null; }
  },
  noise(t, dur, freq, gain, q) {
    const c = this.ctx, len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination); src.start(t); src.stop(t + dur + 0.02);
  },
  tone(t, freq, dur, gain, type, endFreq) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  },
  play(name) {
    if (!this.on || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const t = this.ctx.currentTime + 0.01;
      switch (name) {
        case 'draw': this.noise(t, 0.12, 2600, 0.35, 0.8); break;
        case 'place': this.noise(t, 0.07, 1400, 0.5, 1.5); this.tone(t, 140, 0.08, 0.15, 'sine', 90); break;
        case 'shuffle': for (let i = 0; i < 9; i++) this.noise(t + i * 0.055, 0.05, 1800 + Math.random() * 1500, 0.25, 1); break;
        case 'meld': this.tone(t, 660, 0.18, 0.12, 'triangle'); this.tone(t + 0.09, 990, 0.25, 0.1, 'triangle'); break;
        case 'open': [523, 659, 784].forEach((f, i) => this.tone(t + i * 0.07, f, 0.4, 0.09, 'triangle')); break;
        case 'joker': [880, 1175, 1568, 2093].forEach((f, i) => this.tone(t + i * 0.05, f, 0.16, 0.07, 'sine')); break;
        case 'turn': this.tone(t, 1046, 0.35, 0.06, 'sine'); this.tone(t + 0.1, 1318, 0.4, 0.05, 'sine'); break;
        case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(t + i * 0.1, f, 0.45, 0.09, 'triangle')); break;
        case 'lose': [440, 370, 311, 262].forEach((f, i) => this.tone(t + i * 0.14, f, 0.35, 0.08, 'triangle')); break;
        case 'error': this.tone(t, 150, 0.14, 0.08, 'square', 110); break;
        case 'tick': this.tone(t, 1800, 0.03, 0.03, 'sine'); break;
      }
    } catch (e) { /* audio is optional */ }
  }
};
