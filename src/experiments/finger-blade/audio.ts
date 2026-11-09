export type BladeSfx =
  | "swish"
  | "slice"
  | "combo"
  | "bomb"
  | "defuse"
  | "miss"
  | "fever-in"
  | "fever-out"
  | "special-start"
  | "special"
  | "gauge-full"
  | "over";

export interface BladeSfxParams {
  /** 좌우 위치 -1~1 */
  pan?: number;
  /** 음높이 배수 (과일 크기: 수박 낮고 딸기 높다) */
  pitch?: number;
  /** 세기 0~1 (휘두른 속도 등) */
  k?: number;
  /** 콤보·일섬 개수 */
  count?: number;
  /** 손날 휘두름 */
  blade?: boolean;
}

/** x 위치를 스테레오 팬으로. 폭이 0 이거나 NaN 이면 0 (NaN 이 사슬을 죽이는 것을 막는다) */
export function safePan(x: number, width: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(width) || width <= 0) return 0;
  const p = ((x / width) * 2 - 1) * 0.8;
  return Math.min(1, Math.max(-1, p));
}

const MIN_GAIN = 0.0001;
const CHECK_MS = 400;

const fin = (v: number, fallback: number): number => (Number.isFinite(v) ? v : fallback);
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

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
  /** 있으면 필터 주파수가 decay 동안 이 값으로 미끄러진다 (휙 소리) */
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

/** 녹음 없이 Web Audio 로 칼 휘두름·과일 베기 소리를 합성한다 (모니터 부수기 GlassAudio 와 같은 사슬) */
export class BladeAudio {
  private readonly ctx: AudioContext;
  private master!: GainNode;
  private comp!: DynamicsCompressorNode;
  private probe!: AnalyserNode;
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

  get context(): AudioContext {
    return this.ctx;
  }

  get status(): { state: AudioContextState; rebuilds: number } {
    return { state: this.ctx.state, rebuilds: this.rebuilds };
  }

  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    release([this.master, this.comp, this.probe, this.masterProbe]);
  }

  play(name: BladeSfx, p: BladeSfxParams = {}): void {
    try {
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
      const pan = clamp(fin(p.pan ?? 0, 0), -1, 1);
      const pitch = clamp(fin(p.pitch ?? 1, 1), 0.3, 3);
      const k = clamp(fin(p.k ?? 0.5, 0.5), 0, 1);
      const count = Math.max(0, Math.floor(fin(p.count ?? 0, 0)));
      const t = this.ctx.currentTime + 0.005;
      switch (name) {
        case "swish":
          this.sfxSwish(t, k, pan, p.blade === true);
          break;
        case "slice":
          this.sfxSlice(t, pitch, pan);
          break;
        case "combo":
          this.sfxCombo(t, count);
          break;
        case "bomb":
          this.sfxBomb(t, pan);
          break;
        case "defuse":
          this.sfxDefuse(t, pan);
          break;
        case "miss":
          this.sfxMiss(t, pan);
          break;
        case "fever-in":
          this.sfxFeverIn(t);
          break;
        case "fever-out":
          this.sfxFeverOut(t);
          break;
        case "special-start":
          this.sfxSpecialStart(t, pan);
          break;
        case "special":
          this.sfxSpecial(t, count);
          break;
        case "gauge-full":
          this.sfxGaugeFull(t);
          break;
        case "over":
          this.sfxOver(t);
          break;
      }
    } catch {
      // 소리 하나가 실패해도 게임은 계속된다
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
      if (this.hasNaN(this.probe) || this.hasNaN(this.masterProbe)) {
        this.rebuilds++;
        this.buildChain();
      }
    } catch {
      // 감시 실패가 재생을 막으면 안 된다
    }
  }

  /* ------------------------------------------------ 소리 조각 */

  private track(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    source.onended = () => release(nodes);
  }

  private env(t: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.ctx.createGain();
    const a = Math.max(0.001, fin(attack, 0.002));
    const d = Math.max(0.005, fin(decay, 0.05));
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
    const tt = fin(t, this.ctx.currentTime);
    const end = tt + Math.max(0.001, fin(attack, 0.002)) + Math.max(0.005, fin(decay, 0.05));
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(clamp(fin(freq, 2000), 20, 18000), tt);
    if (o.toFreq !== undefined) f.frequency.exponentialRampToValueAtTime(clamp(fin(o.toFreq, freq), 20, 18000), end);
    f.Q.value = fin(Q, 0.7);
    const g = this.env(tt, gain, attack, decay);
    const pn = this.panner(pan);
    s.connect(f);
    f.connect(g);
    g.connect(pn);
    this.track(s, [s, f, g, pn]);
    s.start(tt, rand(0, 0.5));
    s.stop(end + 0.05);
  }

  private tone(t: number, o: ToneOpts): void {
    const { type = "sine", gain = 0.2, attack = 0.003, decay = 0.15, pan = 0 } = o;
    const tt = fin(t, this.ctx.currentTime);
    const f0 = clamp(fin(o.freq, 440), 20, 18000);
    const end = tt + Math.max(0.001, fin(attack, 0.003)) + Math.max(0.005, fin(decay, 0.15));
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, tt);
    if (o.toFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(clamp(fin(o.toFreq, f0), 20, 18000), end);
    const g = this.env(tt, gain, attack, decay);
    const pn = this.panner(pan);
    osc.connect(g);
    g.connect(pn);
    this.track(osc, [osc, g, pn]);
    osc.start(tt);
    osc.stop(end + 0.03);
  }

  /* ------------------------------------------------ 효과음 */

  /** 휙: 위로 쓸려 올라가는 대역 노이즈. 손날은 낮고 길게 */
  private sfxSwish(t: number, k: number, pan: number, blade: boolean): void {
    const f0 = blade ? 500 : 900 + 600 * k;
    this.noise(t, {
      type: "bandpass",
      freq: f0,
      toFreq: f0 * (blade ? 2.2 : 3.2),
      Q: blade ? 1.2 : 2.2,
      gain: 0.12 + 0.18 * k,
      attack: 0.03,
      decay: blade ? 0.22 : 0.13,
      pan,
    });
  }

  /** 슥 + 철퍽: 날카로운 고음 노이즈, 물기 있는 저음 덩어리, 과일 크기만큼의 퉁 */
  private sfxSlice(t: number, pitch: number, pan: number): void {
    this.noise(t, { type: "highpass", freq: 3500 * pitch, gain: 0.32, attack: 0.002, decay: 0.05, pan });
    this.noise(t + 0.008, { type: "bandpass", freq: 3200 * pitch, toFreq: 1400 * pitch, Q: 3, gain: 0.25, decay: 0.07, pan });
    // 즙: 낮은 대역의 짧은 덩어리 여러 개
    for (let i = 0; i < 3; i++) {
      this.noise(t + 0.015 + rand(0, 0.05), {
        type: "lowpass",
        freq: rand(500, 900) * pitch,
        Q: 4,
        gain: rand(0.18, 0.3),
        attack: 0.004,
        decay: rand(0.04, 0.08),
        pan: pan + rand(-0.15, 0.15),
      });
    }
    this.tone(t, { freq: 220 * pitch, toFreq: 90 * pitch, gain: 0.32, attack: 0.002, decay: 0.09, pan });
  }

  /** 콤보: 개수만큼 올라가는 맑은 음 */
  private sfxCombo(t: number, count: number): void {
    const n = clamp(count, 3, 8);
    const scale = [0, 4, 7, 12, 16, 19, 24, 28];
    for (let i = 0; i < n; i++) {
      const f = 660 * Math.pow(2, scale[i] / 12);
      this.tone(t + i * 0.055, { type: "triangle", freq: f, gain: 0.16, attack: 0.004, decay: 0.18 });
      this.tone(t + i * 0.055, { type: "sine", freq: f * 2, gain: 0.05, attack: 0.004, decay: 0.12 });
    }
  }

  /** 펑: 묵직한 저음과 긴 거친 노이즈 */
  private sfxBomb(t: number, pan: number): void {
    this.tone(t, { freq: 120, toFreq: 32, gain: 0.85, attack: 0.004, decay: 0.55, pan: pan * 0.5 });
    this.noise(t, { type: "lowpass", freq: 1800, toFreq: 200, Q: 0.6, gain: 0.9, attack: 0.003, decay: 0.9, pan: pan * 0.5 });
    this.noise(t, { type: "highpass", freq: 2500, gain: 0.35, attack: 0.002, decay: 0.12, pan });
    for (let i = 0; i < 10; i++) {
      this.noise(t + rand(0.05, 0.5), { type: "bandpass", freq: rand(800, 3000), Q: 2, gain: rand(0.08, 0.2), decay: rand(0.01, 0.04), pan: rand(-0.8, 0.8) });
    }
  }

  /** 일섬에 튕겨 나간 폭탄: 쨍 */
  private sfxDefuse(t: number, pan: number): void {
    this.tone(t, { type: "triangle", freq: 1500, toFreq: 1400, gain: 0.18, attack: 0.002, decay: 0.3, pan });
    this.tone(t, { type: "sine", freq: 1500 * 2.76, gain: 0.06, attack: 0.002, decay: 0.2, pan });
  }

  /** 놓침: 아래로 꺼지는 둔탁한 음 */
  private sfxMiss(t: number, pan: number): void {
    this.tone(t, { type: "triangle", freq: 330, toFreq: 140, gain: 0.28, attack: 0.005, decay: 0.28, pan });
    this.noise(t, { type: "lowpass", freq: 400, gain: 0.25, attack: 0.004, decay: 0.12, pan });
  }

  /** 피버 시작: 위로 쓸려 올라가는 바람 + 화음 */
  private sfxFeverIn(t: number): void {
    this.noise(t, { type: "bandpass", freq: 400, toFreq: 6000, Q: 1.5, gain: 0.35, attack: 0.25, decay: 0.35 });
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this.tone(t + 0.25 + i * 0.06, { type: "triangle", freq: f, gain: 0.16, attack: 0.01, decay: 0.7 });
      this.tone(t + 0.25 + i * 0.06, { type: "square", freq: f / 2, gain: 0.03, attack: 0.01, decay: 0.5 });
    });
  }

  /** 피버 끝: 내려가는 바람 */
  private sfxFeverOut(t: number): void {
    this.noise(t, { type: "bandpass", freq: 4000, toFreq: 300, Q: 1.5, gain: 0.25, attack: 0.02, decay: 0.5 });
    this.tone(t, { type: "triangle", freq: 784, toFreq: 392, gain: 0.12, attack: 0.01, decay: 0.45 });
  }

  /** 일섬 발동: 칼을 뽑는 금속음 */
  private sfxSpecialStart(t: number, pan: number): void {
    this.noise(t, { type: "bandpass", freq: 2500, toFreq: 7000, Q: 6, gain: 0.3, attack: 0.04, decay: 0.2, pan });
    this.tone(t, { type: "sawtooth", freq: 220, toFreq: 880, gain: 0.05, attack: 0.05, decay: 0.2, pan });
  }

  /** 일섬: 크게 울리는 쇳소리 + 한꺼번에 베이는 소리 */
  private sfxSpecial(t: number, count: number): void {
    for (const [f, g, d] of [
      [1320, 0.22, 1.2],
      [1320 * 2.76, 0.07, 0.8],
      [1320 * 5.4, 0.03, 0.5],
    ] as const) {
      this.tone(t, { type: "sine", freq: f, toFreq: f * 0.995, gain: g, attack: 0.002, decay: d });
    }
    this.noise(t, { type: "highpass", freq: 5000, gain: 0.45, attack: 0.002, decay: 0.25 });
    this.tone(t, { freq: 90, toFreq: 40, gain: 0.5, attack: 0.004, decay: 0.3 });
    const n = clamp(count, 0, 10);
    for (let i = 0; i < n; i++) {
      const at = t + 0.03 + i * 0.03;
      this.noise(at, { type: "lowpass", freq: rand(500, 900), Q: 4, gain: 0.2, attack: 0.004, decay: 0.06, pan: rand(-0.7, 0.7) });
    }
  }

  /** 게이지 다 참: 딩 */
  private sfxGaugeFull(t: number): void {
    this.tone(t, { type: "sine", freq: 1046.5, gain: 0.18, attack: 0.003, decay: 0.5 });
    this.tone(t + 0.08, { type: "sine", freq: 1568, gain: 0.14, attack: 0.003, decay: 0.6 });
  }

  /** 끝: 내려가는 세 음 */
  private sfxOver(t: number): void {
    [523.25, 415.3, 311.13].forEach((f, i) => {
      this.tone(t + i * 0.16, { type: "triangle", freq: f, gain: 0.2, attack: 0.005, decay: 0.35 });
    });
  }
}
