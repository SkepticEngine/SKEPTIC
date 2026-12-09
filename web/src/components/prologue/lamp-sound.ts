/**
 * Sound for the lamp prologue, synthesised with Web Audio. The AudioContext is created
 * by the click that switches the light on (a user gesture, as browsers require).
 *
 * A wall switch, an electrical hum that stutters with the flickering bulb and then
 * settles, a low room tone, and a push-in whoosh when the file is opened.
 */
export const FLICKER: [number, number][] = [
  // [time in s, light level 0..1] (the CSS flicker uses the same shape)
  [0, 0],
  [0.12, 0.7],
  [0.18, 0.05],
  [0.33, 0.9],
  [0.39, 0.15],
  [0.51, 0.2],
  [0.6, 1],
  [0.69, 0.5],
  [0.78, 1],
];

export class LampSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private hum: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  on = false;

  enable() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(ctx.destination);
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      this.startHum();
      this.startRoom();
    }
    void this.ctx.resume();
    this.on = true;
    this.master!.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.05);
  }

  disable() {
    this.on = false;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
  }

  private startHum() {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    gain.connect(lp).connect(this.master!);
    for (const [f, type, amp] of [
      [100, "sawtooth", 0.35],
      [50, "sine", 1],
      [150, "square", 0.08],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = amp;
      o.connect(g).connect(gain);
      o.start();
    }
    this.hum = gain;
  }

  private startRoom() {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 280;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    s.connect(lp).connect(g).connect(this.master!);
    s.start();
  }

  private burst(peak: number, decay: number, type: BiquadFilterType, freq: number, at = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t, Math.random());
    s.stop(t + decay + 0.05);
  }

  private thump(freq: number, peak: number, decay: number, at = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** Wall switch, then the bulb stutters on. The hum follows the flicker. */
  switchOn() {
    if (!this.on || !this.ctx || !this.hum) return;
    this.burst(0.5, 0.03, "highpass", 2500);
    this.thump(140, 0.35, 0.08);
    const t0 = this.ctx.currentTime + 0.05;
    const g = this.hum.gain;
    g.cancelScheduledValues(t0);
    g.setValueAtTime(0, t0);
    for (const [t, level] of FLICKER) {
      g.setValueAtTime(level * 0.06, t0 + t);
      if (level > 0.6) this.burst(0.04 * level, 0.02, "bandpass", 3200, 0.05 + t);
    }
    // settle to a quiet, steady hum
    g.setTargetAtTime(0.022, t0 + 1, 0.6);
  }

  /** Camera pushes into the file. */
  push() {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(1800, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    s.connect(f).connect(g).connect(this.master!);
    s.start(t, Math.random());
    s.stop(t + 1.7);
    this.thump(60, 0.4, 0.9, 1.25);
  }

  /** The wax seal cracks: a sharp snap, glass-like shards, a deep boom. */
  crack() {
    if (!this.on || !this.ctx) return;
    this.burst(0.7, 0.05, "highpass", 3000);
    this.burst(0.35, 0.25, "bandpass", 900);
    this.burst(0.18, 0.6, "lowpass", 400, 0.04);
    this.thump(52, 0.8, 1.4, 0.02);
    if (this.hum) this.hum.gain.setTargetAtTime(0, this.ctx.currentTime + 0.1, 0.3);
  }

  /** Low swell under the chapter card. */
  swell() {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const f of [55, 82.4, 110]) {
      const o = ctx.createOscillator();
      o.type = f === 82.4 ? "triangle" : "sine";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 6);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 6.1);
    }
  }

  /** Camera shutter between engine cuts. */
  shutter() {
    if (!this.on || !this.ctx) return;
    this.burst(0.35, 0.025, "highpass", 4000);
    this.burst(0.2, 0.05, "bandpass", 1200, 0.045);
  }

  /** Rubber stamp landing on the verdict. */
  stamp() {
    if (!this.on || !this.ctx) return;
    this.thump(90, 0.7, 0.35);
    this.burst(0.3, 0.08, "lowpass", 1200);
  }

  /** Soft tick for hover and the typed line. */
  tick() {
    if (!this.on || !this.ctx) return;
    this.burst(0.05, 0.018, "bandpass", 2200 + Math.random() * 1400);
  }
}
