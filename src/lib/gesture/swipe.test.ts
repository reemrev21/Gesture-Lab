import { describe, expect, it } from "vitest";
import { SwipeDetector, type Stroke, type SwipeSample } from "./swipe";

const DT = 1 / 30;
/** 최고 3 m/s, 가속 (3 − 0) / (2/30) = 45 m/s², 거리 (2 + 3 + 3 + 2.5 + 0.5) / 30 ≈ 0.37 m */
const FAST = [0, 0, 2.0, 3.0, 3.0, 2.5, 0.5];
const rest = (s: number) => Array.from({ length: Math.round(s / DT) }, () => 0);

/**
 * 30fps 로 속도 열을 넣는다. 화면은 거울이라 영상 속도 vx 가 양수면 화면 x 는 줄어든다.
 * vy 는 vxs 의 비율로 준다.
 */
class Feeder {
  t = 0;
  x = 500;
  y = 300;
  constructor(readonly det = new SwipeDetector({ smoothing: 1 })) {}
  feed(vxs: number[], extra: Partial<SwipeSample> & { vyRatio?: number; vxRatio?: number } = {}): Stroke[] {
    const { vyRatio = 0, vxRatio = 1, ...rest } = extra;
    const out: Stroke[] = [];
    for (const v of vxs) {
      const vx = v * vxRatio;
      const vy = v * vyRatio;
      this.x -= vx * DT * 1000;
      this.y += vy * DT * 1000;
      const s = this.det.push({
        t: this.t,
        velocity: { x: vx, y: vy, z: 0 },
        screen: { x: this.x, y: this.y },
        open: true,
        facing: 1,
        blocked: false,
        ...rest,
      });
      if (s) out.push(s);
      this.t += DT;
    }
    return out;
  }
}

describe("SwipeDetector", () => {
  it("fast horizontal stroke is a swipe; dir comes from screen, not velocity", () => {
    const f = new Feeder();
    const out = f.feed(FAST);
    expect(out).toHaveLength(1);
    expect(out[0].verdict).toBe("swipe");
    expect(out[0].dir).toBe("left");
    expect(out[0].peakSpeed).toBeCloseTo(3);
    expect(out[0].accel).toBeCloseTo(45);
    expect(out[0].distance).toBeCloseTo(11 / 30);
    expect(out[0].facingAtPeak).toBe(1);
  });

  it("negative velocity strokes go right", () => {
    const out = new Feeder().feed(FAST.map((v) => -v));
    expect(out[0]).toMatchObject({ verdict: "swipe", dir: "right" });
  });

  it("slow stroke is slow", () => {
    expect(new Feeder().feed([0, 0.9, 1.0, 1.1, 1.0, 0.3])[0].verdict).toBe("slow");
  });

  it("gentle ramp is gradual", () => {
    const ramp = [0, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 0.5];
    const out = new Feeder().feed(ramp);
    expect(out[0].verdict).toBe("gradual");
    expect(out[0].accel).toBeLessThan(8);
  });

  it("mostly vertical stroke is diagonal", () => {
    const out = new Feeder().feed(FAST, { vyRatio: 1, vxRatio: 0.5 });
    expect(out[0].verdict).toBe("diagonal");
  });

  it("fast but short stroke is short", () => {
    const out = new Feeder().feed([0, 1.8, 0.5]);
    expect(out[0].verdict).toBe("short");
    expect(out[0].distance).toBeCloseTo(2.3 / 30);
  });

  it("opposite stroke within returnWindowS is return", () => {
    const f = new Feeder();
    expect(f.feed(FAST)[0]).toMatchObject({ verdict: "swipe", dir: "left" });
    f.feed(rest(0.5));
    expect(f.feed(FAST.map((v) => -v))[0]).toMatchObject({ verdict: "return", dir: "right" });
  });

  it("opposite stroke after returnWindowS is a swipe", () => {
    const f = new Feeder();
    f.feed(FAST);
    f.feed(rest(1.0));
    expect(f.feed(FAST.map((v) => -v))[0]).toMatchObject({ verdict: "swipe", dir: "right" });
  });

  it("same direction stroke soon after is still a swipe", () => {
    const f = new Feeder();
    f.feed(FAST);
    f.feed(rest(0.5));
    expect(f.feed(FAST)[0]).toMatchObject({ verdict: "swipe", dir: "left" });
  });

  it("does not start when not open, blocked, or tilted", () => {
    for (const extra of [{ open: false }, { blocked: true }, { facing: 0.5 }, { facing: -0.5 }]) {
      const f = new Feeder();
      expect(f.feed(FAST, extra)).toEqual([]);
      expect(f.det.state).toBe("idle");
    }
  });

  it("back of the hand facing the camera can swipe", () => {
    expect(new Feeder().feed(FAST, { facing: -0.9 })[0].verdict).toBe("swipe");
  });

  it("swing continues when open drops mid-stroke", () => {
    const f = new Feeder();
    f.feed(FAST.slice(0, 3));
    expect(f.det.state).toBe("swing");
    expect(f.feed(FAST.slice(3), { open: false })[0].verdict).toBe("swipe");
  });

  it("lost mid-swing judges with the peak so far", () => {
    const f = new Feeder();
    f.feed(FAST.slice(0, 4));
    const s = f.det.lost(f.t);
    expect(s).toMatchObject({ verdict: "swipe", dir: "left", peakSpeed: 3 });
    expect(f.det.state).toBe("idle");
    expect(f.det.lost(f.t + DT)).toBeNull();
  });

  it("a long gap ends the swing", () => {
    const f = new Feeder();
    f.feed(FAST.slice(0, 4));
    f.t += 0.3;
    expect(f.feed([0])[0]?.verdict).toBe("swipe");
  });

  it("cooldown only after an accepted swipe", () => {
    const f = new Feeder();
    expect(f.feed([0, 0.9, 1.0, 1.1, 1.0, 0.3])[0].verdict).toBe("slow");
    expect(f.feed([0, ...FAST])[0].verdict).toBe("swipe");
    expect(f.feed([0, ...FAST])).toEqual([]);
  });

  it("clamps speed to maxSpeed", () => {
    const out = new Feeder().feed([0, 30, 0]);
    expect(out[0].peakSpeed).toBeLessThanOrEqual(8);
  });

  it("reports current speed", () => {
    const f = new Feeder();
    f.feed([0, 0, 2.0]);
    expect(f.det.speed).toBeCloseTo(2);
    f.det.reset();
    expect(f.det.speed).toBe(0);
    expect(f.det.state).toBe("idle");
  });
});
