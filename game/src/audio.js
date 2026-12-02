// All sound is synthesised with WebAudio — no audio files, no network.
// An engine hum whose pitch follows speed, plus one-shot blips.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  /** Created lazily on first user gesture (browsers block audio before it). */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  /** Engine hum follows speed 0..1; silent on the title screen. */
  setEngine(speed01, racing) {
    if (!this.ctx || !this.engineGain) return;
    const target = this.muted || !racing ? 0 : 0.028 + speed01 * 0.05;
    this.engineGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speed01 * 165, this.ctx.currentTime, 0.06);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = 0;
    return this.muted;
  }

  blip(freq, dur, type = 'sine', vol = 0.12) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  count(final) {
    this.blip(final ? 880 : 440, final ? 0.35 : 0.16, 'square', 0.09);
  }

  pickup() {
    this.blip(660, 0.12);
    setTimeout(() => this.blip(990, 0.16), 70);
  }

  boost() {
    this.blip(220, 0.4, 'sawtooth', 0.1);
    setTimeout(() => this.blip(440, 0.3, 'sawtooth', 0.08), 90);
  }

  crash() {
    this.blip(90, 0.3, 'triangle', 0.22);
  }

  lap() {
    [523, 659, 784].forEach((f, i) => setTimeout(() => this.blip(f, 0.14), i * 90));
  }

  finish() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.blip(f, 0.22), i * 130));
  }
}
