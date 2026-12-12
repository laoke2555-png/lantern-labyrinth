// Synthesised sound: no audio files, just oscillators shaped into
// footsteps, chimes and a low ambient drone. The context is created on
// the first user gesture, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  startAmbient() {
    // Two detuned low sines through a slow filter: a held breath.
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.035;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 120;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    for (const freq of [110, 164.8]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    filter.connect(gain);
    gain.connect(this.master);
    lfo.start();
    this.ambientNodes = { gain };
  }

  tone(freq, { type = 'sine', dur = 0.18, vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.08, vol = 0.08, freq = 900, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
  }

  play(event) {
    if (!this.ctx || this.muted) return;
    switch (event) {
      case 'step':
        this.noise({ dur: 0.045, vol: 0.025, freq: 520 });
        break;
      case 'bump':
        this.tone(92, { type: 'triangle', dur: 0.09, vol: 0.07 });
        break;
      case 'key':
        this.tone(1318, { dur: 0.22, vol: 0.16 });
        this.tone(1975, { dur: 0.3, vol: 0.12, delay: 0.07 });
        break;
      case 'star':
        this.tone(1567, { dur: 0.16, vol: 0.1, slideTo: 2093 });
        break;
      case 'oil':
        this.tone(587, { type: 'triangle', dur: 0.2, vol: 0.12, slideTo: 880 });
        break;
      case 'brazier':
        this.noise({ dur: 0.5, vol: 0.09, freq: 1600 });
        this.tone(392, { type: 'triangle', dur: 0.4, vol: 0.08 });
        break;
      case 'pulse':
        this.tone(1046, { dur: 0.5, vol: 0.1, slideTo: 1568 });
        this.tone(2093, { dur: 0.4, vol: 0.05, delay: 0.12 });
        break;
      case 'chalk':
        this.noise({ dur: 0.07, vol: 0.05, freq: 2400 });
        break;
      case 'shade':
        this.tone(233, { type: 'sawtooth', dur: 0.45, vol: 0.07, slideTo: 110 });
        this.noise({ dur: 0.4, vol: 0.06, freq: 700 });
        break;
      case 'denied':
        this.tone(196, { type: 'square', dur: 0.14, vol: 0.045 });
        break;
      case 'start':
        this.tone(523, { type: 'triangle', dur: 0.25, vol: 0.1 });
        this.tone(784, { type: 'triangle', dur: 0.35, vol: 0.1, delay: 0.1 });
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) =>
          this.tone(f, { type: 'triangle', dur: 0.45, vol: 0.13, delay: i * 0.11 }));
        break;
      default:
        break;
    }
  }
}
