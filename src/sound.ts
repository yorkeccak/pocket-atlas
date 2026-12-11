import type { Impact } from './physics.ts';
import { clamp, randomStream } from './table.ts';

// Short, velocity-sensitive resonators with filtered noise for the attack.
// Routing is shared by live playback and locally recorded replays.
export class Sound {
  private ctx?: BaseAudioContext;
  private time?: number;
  private master?: GainNode;
  private buffer?: AudioBuffer;
  private last = new Map<string, number>();
  enabled = true;
  constructor(ctx?: OfflineAudioContext) {
    if (ctx) this.connect(ctx);
  }
  private connect(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 4;
    comp.attack.value = 0.001;
    comp.release.value = 0.07;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    const buf = (this.buffer = ctx.createBuffer(
      1,
      Math.floor(ctx.sampleRate * 0.46),
      ctx.sampleRate,
    ));
    const channel = buf.getChannelData(0);
    const random = randomStream(94269);
    for (let i = 0; i < channel.length; i++) channel[i] = random() * 2 - 1;
  }
  resume() {
    if (!this.enabled || !window.AudioContext) return;
    if (!this.ctx) this.connect(new AudioContext({ latencyHint: 'interactive' }));
    if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended')
      void this.ctx.resume().catch(() => {});
  }
  set(on: boolean) {
    this.enabled = on;
    if (on) this.resume();
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.012);
  }
  private voice(
    freq: number,
    endFreq: number,
    decay: number,
    volume: number,
    pan: number,
    when = 0,
    noise = false,
  ) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled || ctx.state === 'closed') return;
    const at = (this.time ?? ctx.currentTime) + when;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), at + 0.0015);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      amp.connect(p);
      p.connect(this.master);
    } else amp.connect(this.master);
    if (noise) {
      const source = ctx.createBufferSource();
      source.buffer = this.buffer!;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 0.94;
      source.connect(filter);
      filter.connect(amp);
      source.start(at);
      source.stop(at + decay + 0.01);
    } else {
      const osc = ctx.createOscillator();
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.exponentialRampToValueAtTime(endFreq, at + decay * 0.83);
      osc.connect(amp);
      osc.start(at);
      osc.stop(at + decay + 0.01);
    }
  }
  impact(hit: Impact, width: number, at?: number) {
    if (!this.enabled || !this.ctx) return;
    this.time = at;
    const now = at ?? this.ctx.currentTime;
    const key = hit.kind;
    if ((key === 'ball' || key === 'cushion') && now - (this.last.get(key) ?? -1) < 0.012) return;
    this.last.set(key, now);
    const k = clamp(Math.sqrt(hit.speed / 1270), 0.12, 1);
    const p = (hit.x / width - 0.5) * 1.28;
    const f = 1 + (hit.n % 4) * 0.027;
    if (key === 'ball') {
      this.voice(1570 * f, 1210 * f, 0.049, 0.22 * k, p);
      this.voice(2580 * f, 2500 * f, 0.041, 0.091 * k, p);
      this.voice(680, 548, 0.054, 0.084 * k, p);
      this.voice(4700, 0, 0.024, 0.43 * k, p, 0, true);
    } else if (key === 'cushion') {
      this.voice(259 * f, 127, 0.086, 0.115 * k, p);
      this.voice(821, 0, 0.069, 0.19 * k, p, 0, true);
      this.voice(1840, 0, 0.029, 0.058 * k, p, 0, true);
    } else if (key === 'pocket') {
      this.voice(360, 87, 0.16, 0.175, p);
      this.voice(635, 0, 0.16, 0.43, p, 0.008, true);
      this.voice(547 * f, 211, 0.135, 0.14, p, 0.069);
      this.voice(116, 66, 0.31, 0.18, p, 0.099);
      this.voice(1220, 0, 0.127, 0.18, p, 0.162, true);
      if (hit.n === 0) this.voice(219, 133, 0.42, 0.086, p, 0.14);
    } else {
      this.voice(393, 202, 0.105, 0.245 * k, p);
      this.voice(916, 657, 0.071, 0.165 * k, p);
      this.voice(3230, 0, 0.035, 0.51 * k, p, 0, true);
      this.voice(1820, 1010, 0.054, 0.085 * k, p);
    }
  }
  finish(at?: number) {
    this.time = at;
    [293.66, 369.99, 440, 554.37, 659.26, 880].forEach((v, i) => {
      this.voice(v, v * 0.998, 0.62, 0.077, (i - 2) * 0.16, 0.12 + i * 0.094);
      this.voice(v * 2, v * 2, 0.17, 0.024, 0, 0.12 + i * 0.094);
    });
  }
  tick() {
    this.time = undefined;
    this.voice(997, 811, 0.037, 0.017, 0);
  }
}
