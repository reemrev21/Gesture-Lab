import type { BreakStyle } from "@/lib/smash/run";

export type SfxName = "hit" | "finale" | "debris" | "miss";

export interface SfxParams {
  /** 세기 0~1 */
  k?: number;
  /** 좌우 위치 -1~1 */
  pan?: number;
  /** 이번에 떨어진 조각 수 */
  shards?: number;
  style?: BreakStyle;
}

/** 맞은 x 위치를 스테레오 팬으로 바꾼다. 화면 폭이 0 이거나 NaN 이면 0 (NaN 이 사슬을 죽이는 것을 막는다). */
export function safePan(x: number, width: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(width) || width <= 0) return 0;
  const p = ((x / width) * 2 - 1) * 0.8;
  return Math.min(1, Math.max(-1, p));
}

const MIN_GAIN = 0.0001;
const CHECK_MS = 400;

/** 유한한 값만 통과시키고, 아니면 대체값을 쓴다. 모든 AudioParam 값은 이것을 거친다. */
const fin = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

type Disconnectable = AudioNode[];

function release(nodes: Disconnectable): void {
  for (const n of nodes) {
    try {
      n.disconnect();
    } catch {
      // 이미 끊긴 노드
    }
  }
}

interface NoiseOpts {
  type?: BiquadFilterType;
  freq?: number;
  Q?: number;
  gain?: number;
  attack?: number;
  decay?: number;
  pan?: number;
}

/** 녹음 없이 Web Audio 로 유리 깨지는 소리를 합성한다. */
export class GlassAudio {
  private readonly ctx: AudioContext;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private probe!: AnalyserNode;
  /** master 출력(compressor 앞)을 보는 분석기. NaN 이 어느 쪽에서 생겼는지 가리지 않고 둘 다 본다. */
  private masterProbe!: AnalyserNode;
  private probeBuf!: Float32Array<ArrayBuffer>;
  private noiseBuf: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rebuilds = 0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.buildChain();
    try {
      const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * 2)), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    } catch {
      this.noiseBuf = null;
    }
    this.timer = setInterval(() => this.checkChain(), CHECK_MS);
  }

  get status(): { state: AudioContextState; rebuilds: number } {
    return { state: this.ctx.state, rebuilds: this.rebuilds };
  }

  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    release([this.master, this.comp, this.probe, this.masterProbe]);
  }

  play(name: SfxName, p: SfxParams = {}): void {
    try {
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
      const k = clamp(fin(p.k ?? 0.5, 0.5), 0, 1);
      const pan = clamp(fin(p.pan ?? 0, 0), -1, 1);
      const shards = Math.max(0, Math.floor(fin(p.shards ?? 0, 0)));
      switch (name) {
        case "hit":
          this.sfxHit(k, pan, shards, p.style ?? "crack");
          break;
        case "debris":
          this.sfxDebris(pan);
          break;
        case "finale":
          this.sfxFinale();
          break;
        case "miss":
          this.sfxMiss(pan);
          break;
      }
    } catch {
      // 소리 하나가 실패해도 게임은 계속된다.
    }
  }

  /* ------------------------------------------------ 출력 사슬: master → compressor → 스피커 */

  // NaN 이 한 번 들어가면 compressor 가 영영 무음이 되므로 사슬을 통째로 새로 만든다.
  private buildChain(): void {
    const ctx = this.ctx;
    if (this.master) release([this.master, this.comp, this.probe, this.masterProbe]);
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.probe = ctx.createAnalyser();
    this.probe.fftSize = 512;
    this.probeBuf = new Float32Array(this.probe.fftSize);
    this.masterProbe = ctx.createAnalyser();
    this.masterProbe.fftSize = 512;
    this.master.connect(this.comp);
    this.master.connect(this.masterProbe);
    this.comp.connect(ctx.destination);
    this.comp.connect(this.probe);
  }

  private hasNaN(probe: AnalyserNode): boolean {
    probe.getFloatTimeDomainData(this.probeBuf);
    for (let i = 0; i < this.probeBuf.length; i++) if (!Number.isFinite(this.probeBuf[i])) return true;
    return false;
  }

  private checkChain(): void {
    try {
      if (this.ctx.state === "closed") return;
      if (this.hasNaN(this.probe) || this.hasNaN(this.masterProbe)) {
        this.rebuilds++;
        this.buildChain();
      }
    } catch {
      // 감시 실패가 재생을 막으면 안 된다.
    }
  }

  /* ------------------------------------------------ 소리 조각 */

  /** 소리 하나가 끝나면 거기에 쓰인 노드를 모두 끊는다. */
  private track(source: AudioScheduledSourceNode, nodes: Disconnectable): void {
    source.onended = () => release(nodes);
  }

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    const a = fin(attack, 0.002);
    const d = fin(decay, 0.05);
    const tt = fin(t, this.ctx.currentTime);
    g.gain.setValueAtTime(MIN_GAIN, tt);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, fin(peak, 0.1)), tt + a);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, tt + a + d);
    return g;
  }

  private panner(pan: number): StereoPannerNode {
    const n = this.ctx.createStereoPanner();
    n.pan.value = clamp(fin(pan, 0), -1, 1);
    n.connect(this.master);
    return n;
  }

  private noise(t: number, o: NoiseOpts): void {
    if (!this.noiseBuf) return;
    const { type = "highpass", freq = 2000, Q = 0.7, gain = 0.5, attack = 0.002, decay = 0.05, pan = 0 } = o;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = fin(freq, 2000);
    f.Q.value = fin(Q, 0.7);
    const g = this.env(t, gain, attack, decay);
    const pn = this.panner(pan);
    s.connect(f);
    f.connect(g);
    g.connect(pn);
    this.track(s, [s, f, g, pn]);
    s.start(fin(t, this.ctx.currentTime), rand(0, 0.5));
    s.stop(fin(t, this.ctx.currentTime) + fin(attack, 0.002) + fin(decay, 0.05) + 0.05);
  }

  private tink(t: number, freq: number, gain: number, dur: number, pan: number): void {
    const tt = fin(t, this.ctx.currentTime);
    const f = fin(freq, 4000);
    const d = fin(dur, 0.06);
    const g = this.env(tt, gain, 0.001, d);
    const pn = this.panner(pan);
    g.connect(pn);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(f, tt);
    o.frequency.exponentialRampToValueAtTime(f * 0.97, tt + d);
    const o2 = this.ctx.createOscillator();
    o2.frequency.value = f * 2.76;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.35;
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    // 두 발진기가 같이 끝나므로 o2 가 끝날 때 한 번만 정리한다.
    this.track(o2, [o, o2, g2, g, pn]);
    o.start(tt);
    o2.start(tt);
    o.stop(tt + d + 0.02);
    o2.stop(tt + d + 0.02);
  }

  /** LCD 의 지직: 1~3 kHz 대역의 아주 짧은 노이즈 */
  private zap(t: number, gain: number, pan: number): void {
    this.noise(t, { type: "bandpass", freq: rand(1000, 3000), Q: 3, gain, decay: rand(0.008, 0.03), pan });
  }

  private thump(t: number, k: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    const g = this.env(t, 0.45 + 0.5 * k, 0.004, 0.24);
    o.connect(g);
    g.connect(this.master);
    this.track(o, [o, g]);
    o.start(t);
    o.stop(t + 0.3);
  }

  private sfxHit(k: number, pan: number, shards: number, style: BreakStyle): void {
    const t = this.ctx.currentTime + 0.005;
    const burst = style === "burst";
    const lcd = style === "lcd";
    this.thump(t, k);
    this.noise(t, { freq: 2500, gain: 0.55 + 0.4 * k, decay: 0.035, pan });
    // 바스락
    const ticks = 4 + Math.round(12 * k);
    for (let i = 0; i < ticks; i++) {
      this.noise(t + rand(0, 0.09) * (0.5 + k), {
        type: "bandpass",
        freq: rand(2000, 7000),
        Q: 2,
        gain: rand(0.2, 0.5),
        decay: rand(0.005, 0.016),
        pan: pan + rand(-0.3, 0.3),
      });
    }
    // 쏴아 (burst 는 더 길고 크게)
    this.noise(t, {
      freq: 4200,
      gain: (0.12 + 0.25 * k) * (burst ? 1.5 : 1),
      attack: 0.003,
      decay: (0.12 + 0.35 * k) * (burst ? 1.6 : 1),
      pan,
    });
    // 짤랑 (lcd 는 지직으로 대신한다)
    const base = shards * (burst ? 3 : 2) + 2;
    if (lcd) {
      const zaps = base + 2;
      for (let i = 0; i < zaps; i++) this.zap(t + 0.01 + rand(0, 0.12 + 0.3 * k), rand(0.1, 0.3), pan + rand(-0.5, 0.5));
    } else {
      const tinks = Math.round(base * (burst ? 1.5 : 1));
      for (let i = 0; i < tinks; i++) {
        this.tink(t + 0.02 + rand(0, 0.15 + 0.45 * k), rand(2500, 9000), rand(0.04, 0.11), rand(0.04, 0.14), pan + rand(-0.6, 0.6));
      }
    }
    // 떨어지는 조각이 바닥에 닿는 소리 (시안의 fall 모드. 터지는 burst 는 떨어지지 않는다)
    if (shards > 0 && !burst) {
      for (let i = 0; i < shards * 2; i++) {
        if (lcd) this.zap(t + rand(0.45, 0.95), rand(0.05, 0.15), pan + rand(-0.5, 0.5));
        else this.tink(t + rand(0.45, 0.95), rand(2000, 7000), rand(0.03, 0.08), rand(0.03, 0.1), pan + rand(-0.5, 0.5));
      }
      for (let i = 0; i < shards; i++) {
        this.noise(t + rand(0.45, 0.95), { type: "bandpass", freq: rand(3000, 6000), Q: 3, gain: rand(0.1, 0.25), decay: rand(0.008, 0.02), pan });
      }
    }
  }

  // 다 깨진 뒤 빈 화면을 칠 때: 남은 유리 부스러기가 바스락거리는 소리
  private sfxDebris(pan: number): void {
    const t = this.ctx.currentTime + 0.005;
    this.thump(t, 0.2);
    this.noise(t, { type: "bandpass", freq: 2500, Q: 1, gain: 0.35, decay: 0.08, pan });
    for (let i = 0; i < 8; i++) {
      this.tink(t + rand(0.01, 0.35), rand(2500, 8000), rand(0.03, 0.07), rand(0.03, 0.08), pan + rand(-0.4, 0.4));
    }
  }

  private sfxFinale(): void {
    const t = this.ctx.currentTime + 0.005;
    this.thump(t, 1);
    this.thump(t + 0.012, 1);
    this.noise(t, { freq: 1800, gain: 0.95, decay: 0.06 });
    this.noise(t, { freq: 3500, gain: 0.5, attack: 0.005, decay: 1.1 });
    this.noise(t, { type: "bandpass", freq: 1200, Q: 0.8, gain: 0.4, decay: 0.6 });
    for (let i = 0; i < 150; i++) {
      const d = 1.9 * Math.pow(Math.random(), 1.8);
      this.tink(t + d, rand(2200, 9000), rand(0.03, 0.1) * (1 - d / 2.3), rand(0.03, 0.15), rand(-0.8, 0.8));
    }
    for (let i = 0; i < 50; i++) {
      this.noise(t + rand(0, 1.7), { type: "bandpass", freq: rand(2500, 7000), Q: 3, gain: rand(0.1, 0.3), decay: rand(0.005, 0.02), pan: rand(-0.8, 0.8) });
    }
  }

  /** 빗나감: 아주 작은 바람 소리 */
  private sfxMiss(pan: number): void {
    const t = this.ctx.currentTime + 0.005;
    this.noise(t, { type: "lowpass", freq: 900, Q: 0.5, gain: 0.08, attack: 0.02, decay: 0.08, pan });
  }
}
