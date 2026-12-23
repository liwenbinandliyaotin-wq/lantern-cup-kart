// Synthesized sound for Lantern Cup Kart: engine hum, item jingles, boost
// whoosh and countdown beeps, all WebAudio oscillators and filtered noise.
// Nothing loads; the context starts on the first user gesture.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.driftSource = null;
    this.driftGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Drift screech: looping noise through a bandpass, gain gated by drifting.
    const noise = this.noiseBuffer();
    this.driftSource = this.ctx.createBufferSource();
    this.driftSource.buffer = noise;
    this.driftSource.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1500;
    band.Q.value = 6;
    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;
    this.driftSource.connect(band);
    band.connect(this.driftGain);
    this.driftGain.connect(this.master);
    this.driftSource.start();
  }

  noiseBuffer() {
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.85;
  }

  // Called every frame while racing.
  updateEngine(speedFrac, boosting, drifting, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 62 + speedFrac * 196 + (boosting ? 34 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(base * 1.494, t, 0.06);
    this.engineGain.gain.setTargetAtTime(running ? 0.045 + speedFrac * 0.05 : 0, t, 0.09);
    this.driftGain.gain.setTargetAtTime(drifting && running ? 0.055 : 0, t, 0.05);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noiseBurst(dur, freq, gain = 0.18, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(freq * 2.6, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  pickup() { this.tone(880, 0.12, 'triangle', 0.18); this.tone(1318, 0.16, 'triangle', 0.18, 0.09); }
  boost() { this.noiseBurst(0.55, 500, 0.22); this.tone(220, 0.5, 'sawtooth', 0.07, 0, 660); }
  shield() { this.tone(523, 0.3, 'sine', 0.15); this.tone(784, 0.34, 'sine', 0.13, 0.08); }
  shell() { this.tone(1174, 0.4, 'triangle', 0.14, 0, 2349); }
  oil() { this.tone(330, 0.25, 'sine', 0.13, 0, 165); }
  hit() { this.noiseBurst(0.3, 300, 0.26); this.tone(196, 0.42, 'square', 0.13, 0, 98); }
  shieldBlock() { this.tone(1046, 0.22, 'triangle', 0.18); this.tone(1568, 0.26, 'triangle', 0.14, 0.07); }
  bump() { this.noiseBurst(0.14, 240, 0.14); }
  countBeep(final) { this.tone(final ? 1046 : 659, final ? 0.55 : 0.22, 'square', 0.14); }
  lap(finalLap) {
    this.tone(784, 0.16, 'triangle', 0.17);
    this.tone(988, 0.16, 'triangle', 0.17, 0.13);
    if (finalLap) this.tone(1318, 0.3, 'triangle', 0.19, 0.26);
  }
  finish(win) {
    const notes = win ? [523, 659, 784, 1046, 784, 1046] : [392, 440, 523, 440];
    notes.forEach((freq, i) => this.tone(freq, 0.34, 'triangle', 0.18, i * 0.17));
  }
}
