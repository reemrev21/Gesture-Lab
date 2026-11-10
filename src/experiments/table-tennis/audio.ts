export type TTSfx = "paddle" | "table" | "net" | "floor" | "point" | "lose" | "over";

export interface TTSfxParams {
  /** 공 속력 m/s (타구·바운드 세기) */
  speed?: number;
  /** 좌우 위치 -1~1 */
  pan?: number;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const fin = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** 탁구대 x(미터) → 스테레오 팬. ±0.9m 가 ±0.8, 밖은 자르고 NaN·무한은 0 */
export function panFromX(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return clamp((x / 0.9) * 0.8, -0.8, 0.8);
}

/** 라켓 타구음의 울림 주파수. 빠를수록 높고 날카롭다 (0~30 m/s 에서 단조 증가) */
export function paddleHz(speed: number): number {
  const s = clamp(fin(speed, 0), 0, 40);
  return 1400 + 70 * s;
}

/** 0~1 세기: 30 m/s 를 1 로 */
const strength = (speed: number): number => clamp(fin(speed, 8), 0, 30) / 30;

const MIN_GAIN = 0.0001;
const CHECK_MS = 400;

function release(nodes: AudioNode[]): void {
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
  toFreq?: number;
  Q?: number;
  gain?: number;
  attack?: number;
  decay?: number;
  pan?: number;
}

interface ToneOpts {
  type?: OscillatorType;
  freq: number;
  toFreq?: number;
  gain?: number;
  attack?: number;
  decay?: number;
  pan?: number;
}

/** 녹음 없이 Web Audio 로 탁구 타구·바운드 소리를 합성한다 (핑거 블레이드 BladeAudio 와 같은 사슬) */
export class TTAudio {
  private readonly ctx: AudioContext;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private probe!: AnalyserNode;
  private masterProbe!: AnalyserNode;
  private probeBuf!: Float32Array<ArrayBuffer>;
  private noiseBuf: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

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

  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    release([this.master, this.comp, this.probe, this.masterProbe]);
  }

  play(name: TTSfx, p: TTSfxParams = {}): void {
    try {
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
      const pan = clamp(fin(p.pan ?? 0, 0), -1, 1);
      const speed = clamp(fin(p.speed ?? 8, 8), 0, 40);
      const t = this.ctx.currentTime + 0.005;
      switch (name) {
        case "paddle":
          this.sfxPaddle(t, speed, pan);
          break;
        case "table":
          this.sfxTable(t, speed, pan);
          break;
        case "net":
          this.sfxNet(t, speed, pan);
          break;
        case "floor":
          this.sfxFloor(t, speed, pan);
          break;
        case "point":
          this.sfxPoint(t);
          break;
        case "lose":
          this.sfxLose(t);
          break;
        case "over":
          this.sfxOver(t);
          break;
      }
    } catch {
      // 소리 하나가 실패해도 경기는 계속된다
    }
  }

  /* ------------------------------------------------ 출력 사슬 */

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
      if (this.hasNaN(this.probe) || this.hasNaN(this.masterProbe)) this.buildChain();
    } catch {
      // 감시 실패가 재생을 막으면 안 된다
    }
  }

  /* ------------------------------------------------ 소리 조각 */

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    const a = Math.max(0.001, fin(attack, 0.002));
    const d = Math.max(0.005, fin(decay, 0.05));
    g.gain.setValueAtTime(MIN_GAIN, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, fin(peak, 0.1)), t + a);
    g.gain.exponentialRampToValueAtTime(MIN_GAIN, t + a + d);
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
    const end = t + Math.max(0.001, attack) + Math.max(0.005, decay);
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(clamp(fin(freq, 2000), 20, 18000), t);
    if (o.toFreq !== undefined) f.frequency.exponentialRampToValueAtTime(clamp(fin(o.toFreq, freq), 20, 18000), end);
    f.Q.value = fin(Q, 0.7);
    const g = this.env(t, gain, attack, decay);
    const pn = this.panner(pan);
    s.connect(f);
    f.connect(g);
    g.connect(pn);
    s.onended = () => release([s, f, g, pn]);
    s.start(t, rand(0, 0.5));
    s.stop(end + 0.05);
  }

  private tone(t: number, o: ToneOpts): void {
    const { type = "sine", gain = 0.2, attack = 0.003, decay = 0.15, pan = 0 } = o;
    const f0 = clamp(fin(o.freq, 440), 20, 18000);
    const end = t + Math.max(0.001, attack) + Math.max(0.005, decay);
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (o.toFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(clamp(fin(o.toFreq, f0), 20, 18000), end);
    const g = this.env(t, gain, attack, decay);
    const pn = this.panner(pan);
    osc.connect(g);
    g.connect(pn);
    osc.onended = () => release([osc, g, pn]);
    osc.start(t);
    osc.stop(end + 0.03);
  }

  /* ------------------------------------------------ 효과음 */

  /** 딱: 짧은 고음 노이즈 + 라켓 판의 울림. 세게 칠수록 높고 크고 짧다 */
  private sfxPaddle(t: number, speed: number, pan: number): void {
    const k = strength(speed);
    const hz = paddleHz(speed);
    this.noise(t, { type: "highpass", freq: 2500 + 2500 * k, gain: 0.25 + 0.35 * k, attack: 0.001, decay: 0.03 - 0.012 * k, pan });
    this.noise(t, { type: "bandpass", freq: hz, Q: 6, gain: 0.3 + 0.3 * k, attack: 0.001, decay: 0.05, pan });
    this.tone(t, { type: "triangle", freq: hz * 0.5, toFreq: hz * 0.4, gain: 0.12 + 0.1 * k, attack: 0.001, decay: 0.04, pan });
  }

  /** 똑: 타구음보다 높고 짧은 대 울림 */
  private sfxTable(t: number, speed: number, pan: number): void {
    const k = strength(speed);
    this.noise(t, { type: "bandpass", freq: 3200 + 800 * k, Q: 8, gain: 0.2 + 0.3 * k, attack: 0.001, decay: 0.025, pan });
    this.tone(t, { type: "sine", freq: 1900 + 400 * k, toFreq: 1500, gain: 0.08 + 0.1 * k, attack: 0.001, decay: 0.03, pan });
  }

  /** 툭: 낮고 둔한 그물 소리 */
  private sfxNet(t: number, speed: number, pan: number): void {
    const k = strength(speed);
    this.noise(t, { type: "lowpass", freq: 600, Q: 1, gain: 0.25 + 0.25 * k, attack: 0.003, decay: 0.09, pan });
    this.tone(t, { type: "sine", freq: 180, toFreq: 110, gain: 0.12 + 0.1 * k, attack: 0.003, decay: 0.08, pan });
  }

  /** 바닥: 둔탁한 탁 한 번. 계속 튀는 소리는 물리가 바운드마다 이벤트로 낸다 */
  private sfxFloor(t: number, speed: number, pan: number): void {
    const g = 0.22 * Math.max(0.3, strength(speed)) + 0.06;
    this.noise(t, { type: "bandpass", freq: 1100, Q: 3, gain: g, attack: 0.002, decay: 0.035, pan });
    this.tone(t, { type: "sine", freq: 420, toFreq: 300, gain: g * 0.5, attack: 0.002, decay: 0.04, pan });
  }

  /** 득점: 올라가는 두 음 */
  private sfxPoint(t: number): void {
    [659.25, 987.77].forEach((f, i) => {
      this.tone(t + i * 0.09, { type: "triangle", freq: f, gain: 0.16, attack: 0.004, decay: 0.22 });
    });
  }

  /** 실점: 내려가는 두 음 */
  private sfxLose(t: number): void {
    [392, 293.66].forEach((f, i) => {
      this.tone(t + i * 0.11, { type: "triangle", freq: f, gain: 0.15, attack: 0.005, decay: 0.25 });
    });
  }

  /** 경기 끝: 세 음 화음 */
  private sfxOver(t: number): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(t + i * 0.12, { type: "triangle", freq: f, gain: 0.16, attack: 0.005, decay: 0.5 });
    });
  }
}
