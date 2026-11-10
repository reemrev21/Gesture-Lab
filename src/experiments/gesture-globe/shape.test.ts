import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { analyzeFist } from "@/lib/gesture/fist";
import { pointHand } from "@/lib/gesture/test-hands";
import { ShapeTracker, type ShapeFeatures, type ShapeUpdate } from "./shape";

const DT = 1 / 30;
const idx = { index: 0, middle: 1, ring: 1, pinky: 1 };
const feat = (thumbOut: number, pinchRatio: number): ShapeFeatures => ({ curls: idx, thumbOut, pinchRatio });

/** 같은 특징을 frames 프레임 넣고 마지막 결과를 돌려준다 */
function run(tr: ShapeTracker, f: ShapeFeatures | null, frames: number, t0: number): { last: ShapeUpdate; t: number } {
  let last!: ShapeUpdate;
  let t = t0;
  for (let i = 0; i < frames; i++) {
    last = tr.update(f, t);
    t += DT;
  }
  return { last, t };
}

describe("ShapeTracker", () => {
  it("null -> rest immediately", () => {
    const tr = new ShapeTracker(config.globe.shape);
    run(tr, feat(0.1, 0.7), 10, 0);
    expect(tr.update(null, 1).shape).toBe("rest");
  });

  it("all fingers straight -> open", () => {
    const tr = new ShapeTracker(config.globe.shape);
    const f = { curls: { index: 0, middle: 0, ring: 0, pinky: 0 }, thumbOut: 0.5, pinchRatio: 1 };
    expect(run(tr, f, 10, 0).last.shape).toBe("open");
  });

  it("index only, thumb tucked -> point", () => {
    const tr = new ShapeTracker(config.globe.shape);
    expect(run(tr, feat(0.1, 0.7), 10, 0).last.shape).toBe("point");
  });

  it("index only, thumb out -> pinch", () => {
    const tr = new ShapeTracker(config.globe.shape);
    expect(run(tr, feat(0.8, 1.0), 10, 0).last.shape).toBe("pinch");
  });

  it("pinch stays pinch while fingers close", () => {
    const tr = new ShapeTracker(config.globe.shape);
    const r = run(tr, feat(0.8, 1.0), 10, 0);
    expect(run(tr, feat(0.1, 0.2), 10, r.t).last.shape).toBe("pinch");
  });

  it("pinch holds while closing even when the thumb reads tucked (ratio below pinchApart)", () => {
    const tr = new ShapeTracker(config.globe.shape);
    const r = run(tr, feat(0.8, 1.0), 10, 0);
    // 오므리는 동안 엄지 끝이 검지 마디에 가까워져 thumbOut 이 0 근처로 떨어지지만, 두 끝은 아직 안 벌어졌다
    expect(run(tr, feat(0.2, 0.45), 10, r.t).last.shape).toBe("pinch");
  });

  it("pinch -> point waits pinchExitHoldS with the fingers apart", () => {
    const tr = new ShapeTracker(config.globe.shape);
    const r = run(tr, feat(0.8, 1.0), 10, 0);
    expect(tr.update(feat(0.3, 0.6), r.t).shape).toBe("pinch");
    expect(run(tr, feat(0.3, 0.6), 5, r.t + DT).last.shape).toBe("point");
  });

  it("pinch -> point needs thumb tucked and fingers apart", () => {
    const tr = new ShapeTracker(config.globe.shape);
    let r = run(tr, feat(0.8, 1.0), 10, 0);
    r = run(tr, feat(0.45, 0.6), 10, r.t);
    expect(r.last.shape).toBe("pinch");
    r = run(tr, feat(0.3, 0.6), 10, r.t);
    expect(r.last.shape).toBe("point");
  });

  it("shape change sets settling for settleS", () => {
    const tr = new ShapeTracker(config.globe.shape);
    const r = run(tr, feat(0.1, 0.7), 10, 0);
    let t = r.t;
    let u = tr.update(feat(0.8, 1.0), t);
    expect(u.changed && u.settling).toBe(true);
    t += 0.1;
    u = tr.update(feat(0.8, 1.0), t);
    expect(u.settling).toBe(false);
  });

  it("real landmarks: thumb thresholds match real hand shapes", () => {
    expect(analyzeFist(pointHand("wrapped")).thumbOut).toBeLessThan(0.35);
    expect(analyzeFist(pointHand("open")).thumbOut).toBeGreaterThan(0.6);
  });
});
