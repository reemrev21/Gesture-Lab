import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlassAudio, safePan } from "./audio";

describe("safePan", () => {
  it("가운데 0, 왼쪽 끝 -0.8, 오른쪽 끝 0.8", () => {
    expect(safePan(500, 1000)).toBeCloseTo(0);
    expect(safePan(0, 1000)).toBeCloseTo(-0.8);
    expect(safePan(1000, 1000)).toBeCloseTo(0.8);
  });
  it("범위 밖은 자르고, NaN·폭 0 은 0", () => {
    expect(safePan(5000, 1000)).toBe(1);
    expect(safePan(Number.NaN, 1000)).toBe(0);
    expect(safePan(10, 0)).toBe(0);
  });
});

// ---- GlassAudio 내구성: Web Audio 가 없는 node 환경용 최소 가짜 AudioContext ----

function param() {
  return { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} };
}
function node(extra: Record<string, unknown> = {}) {
  return { connect() {}, disconnect() {}, start() {}, stop() {}, onended: null, ...extra };
}

interface FakeOpts {
  state?: string;
  samples?: () => number;
  /** 분석기별 값(0 = compressor 뒤, 1 = master). 있으면 samples 대신 쓴다. */
  samplesAt?: (probe: 0 | 1) => number;
  failGain?: boolean;
}

function makeFakeCtx(o: FakeOpts = {}) {
  const calls = { resume: 0, probeReads: 0, gains: 0, analysers: 0 };
  const ctx = {
    state: o.state ?? "running",
    sampleRate: 100,
    currentTime: 0,
    destination: node(),
    resume() {
      calls.resume++;
      return Promise.resolve();
    },
    createDynamicsCompressor: () => node({ threshold: param(), ratio: param() }),
    createGain: () => {
      calls.gains++;
      if (o.failGain && calls.gains > 1) throw new Error("boom"); // 사슬 생성(첫 호출) 뒤부터 실패
      return node({ gain: param() });
    },
    createAnalyser: () => {
      const which = (calls.analysers++ % 2) as 0 | 1; // buildChain 마다 compressor 뒤 → master 순서로 만든다
      return node({
        fftSize: 0,
        getFloatTimeDomainData(buf: Float32Array) {
          calls.probeReads++;
          buf.fill(o.samplesAt ? o.samplesAt(which) : o.samples ? o.samples() : 0);
        },
      });
    },
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => node({ buffer: null }),
    createBiquadFilter: () => node({ type: "", frequency: param(), Q: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createOscillator: () => node({ frequency: param() }),
  };
  return { ctx: ctx as unknown as AudioContext, calls };
}

describe("GlassAudio 내구성", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("분석기가 NaN 을 주면 400ms 검사에서 사슬을 새로 만든다", () => {
    let bad = false;
    const { ctx } = makeFakeCtx({ samples: () => (bad ? Number.NaN : 0) });
    const audio = new GlassAudio(ctx);
    vi.advanceTimersByTime(400);
    expect(audio.status.rebuilds).toBe(0);
    bad = true;
    vi.advanceTimersByTime(400);
    expect(audio.status.rebuilds).toBe(1);
    audio.dispose();
  });

  it.each([0, 1] as const)("분석기 %i 번만 NaN 이어도 사슬을 새로 만든다 (0 = compressor 뒤, 1 = master)", (which) => {
    let bad = false;
    const { ctx } = makeFakeCtx({ samplesAt: (p) => (bad && p === which ? Number.NaN : 0) });
    const audio = new GlassAudio(ctx);
    vi.advanceTimersByTime(400);
    expect(audio.status.rebuilds).toBe(0);
    bad = true;
    vi.advanceTimersByTime(400);
    expect(audio.status.rebuilds).toBe(1);
    audio.dispose();
  });

  it("dispose 하면 타이머가 멈춘다", () => {
    const { ctx, calls } = makeFakeCtx();
    const audio = new GlassAudio(ctx);
    vi.advanceTimersByTime(400);
    expect(calls.probeReads).toBe(2); // 분석기 둘을 한 번씩 읽는다
    audio.dispose();
    vi.advanceTimersByTime(2000);
    expect(calls.probeReads).toBe(2);
  });

  it("팩토리가 던져도 play 는 예외를 던지지 않는다", () => {
    const { ctx } = makeFakeCtx({ failGain: true });
    const audio = new GlassAudio(ctx);
    expect(() => audio.play("hit", { k: 1, shards: 3 })).not.toThrow();
    audio.dispose();
  });

  it("running 이 아니면 play 때 resume 한다", () => {
    const { ctx, calls } = makeFakeCtx({ state: "suspended" });
    const audio = new GlassAudio(ctx);
    audio.play("miss");
    expect(calls.resume).toBe(1);
    audio.dispose();
  });

  it("running 이면 resume 하지 않는다", () => {
    const { ctx, calls } = makeFakeCtx();
    const audio = new GlassAudio(ctx);
    audio.play("miss");
    expect(calls.resume).toBe(0);
    audio.dispose();
  });
});
