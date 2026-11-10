import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { panFromX, paddleHz, TTAudio, type TTSfx } from "./audio";

describe("panFromX", () => {
  it("가운데 0, 라켓 범위 끝(±0.9m) ±0.8", () => {
    expect(panFromX(0)).toBeCloseTo(0);
    expect(panFromX(0.9)).toBeCloseTo(0.8);
    expect(panFromX(-0.9)).toBeCloseTo(-0.8);
    expect(panFromX(0.45)).toBeCloseTo(0.4);
  });
  it("범위 밖은 ±0.8 로 자르고, NaN·무한은 0", () => {
    expect(panFromX(3)).toBe(0.8);
    expect(panFromX(-3)).toBe(-0.8);
    expect(panFromX(Number.NaN)).toBe(0);
    expect(panFromX(Infinity)).toBe(0);
  });
});

describe("paddleHz", () => {
  it("공이 빠를수록 높아진다", () => {
    let prev = -Infinity;
    for (let s = 0; s <= 30; s += 1) {
      const hz = paddleHz(s);
      expect(hz).toBeGreaterThan(prev);
      prev = hz;
    }
  });
  it("NaN·음수도 유한한 값", () => {
    expect(Number.isFinite(paddleHz(Number.NaN))).toBe(true);
    expect(Number.isFinite(paddleHz(-5))).toBe(true);
  });
});

// ---- Web Audio 가 없는 node 환경용 최소 가짜 AudioContext (monitor-smash/audio.test.ts 와 같은 방식) ----

function param() {
  return { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} };
}
function node(extra: Record<string, unknown> = {}) {
  return { connect() {}, disconnect() {}, start() {}, stop() {}, onended: null, ...extra };
}

function makeFakeCtx(o: { state?: string; failGain?: boolean } = {}) {
  const calls = { resume: 0, gains: 0, sources: 0 };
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
      if (o.failGain && calls.gains > 1) throw new Error("boom");
      return node({ gain: param() });
    },
    createAnalyser: () => node({ fftSize: 0, getFloatTimeDomainData(buf: Float32Array) { buf.fill(0); } }),
    createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => {
      calls.sources++;
      return node({ buffer: null });
    },
    createBiquadFilter: () => node({ type: "", frequency: param(), Q: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createOscillator: () => {
      calls.sources++;
      return node({ type: "", frequency: param() });
    },
  };
  return { ctx: ctx as unknown as AudioContext, calls };
}

const ALL: TTSfx[] = ["paddle", "table", "net", "floor", "point", "lose", "over"];

describe("TTAudio", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("바닥 소리는 이벤트 하나에 한 번만 (튀는 횟수는 물리가 이벤트로 낸다)", () => {
    const { ctx, calls } = makeFakeCtx();
    const a = new TTAudio(ctx);
    const table0 = calls.sources;
    a.play("table", { speed: 5 });
    const perHit = calls.sources - table0;
    const floor0 = calls.sources;
    a.play("floor", { speed: 5 });
    expect(calls.sources - floor0).toBe(perHit);
    a.dispose();
  });

  it("모든 소리가 예외 없이 소리 노드를 만든다", () => {
    const { ctx, calls } = makeFakeCtx();
    const a = new TTAudio(ctx);
    for (const n of ALL) {
      const before = calls.sources;
      expect(() => a.play(n, { speed: 12, pan: 0.3 })).not.toThrow();
      expect(calls.sources).toBeGreaterThan(before);
    }
    a.dispose();
  });

  it("멈춘 컨텍스트면 다시 깨우고, 이상한 값에도 던지지 않는다", () => {
    const { ctx, calls } = makeFakeCtx({ state: "suspended" });
    const a = new TTAudio(ctx);
    expect(() => a.play("paddle", { speed: Number.NaN, pan: Infinity })).not.toThrow();
    expect(calls.resume).toBe(1);
    a.dispose();
  });

  it("노드 만들기가 실패해도 던지지 않는다", () => {
    const { ctx } = makeFakeCtx({ failGain: true });
    const a = new TTAudio(ctx);
    for (const n of ALL) expect(() => a.play(n)).not.toThrow();
    a.dispose();
  });

  it("dispose 뒤 감시 타이머가 멈춘다", () => {
    const { ctx } = makeFakeCtx();
    const a = new TTAudio(ctx);
    a.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
