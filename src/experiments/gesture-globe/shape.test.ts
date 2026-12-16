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

  describe("sticky modes: sweeping and zooming do not bleed into each other", () => {
    const openF: ShapeFeatures = { curls: { index: 0, middle: 0, ring: 0, pinky: 0 }, thumbOut: 0.7, pinchRatio: 1.2 };
    const blur: ShapeFeatures = { curls: { index: 0.8, middle: 0.8, ring: 0.8, pinky: 0.8 }, thumbOut: 0.7, pinchRatio: 1.2 };
    const fist: ShapeFeatures = { curls: { index: 0.9, middle: 0.9, ring: 0.9, pinky: 0.9 }, thumbOut: 0.1, pinchRatio: 0.2 };

    it("open survives a curl blur shorter than openLeaveHoldS and keeps open afterwards", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, openF, 15, 0);
      r = run(tr, blur, 4, r.t); // 0.13 s: 편 손 판정기의 exit(0.08 s)은 지났지만 openLeaveHoldS 는 안 됐다
      expect(r.last.shape).toBe("open");
      r = run(tr, openF, 6, r.t);
      expect(r.last.shape).toBe("open");
    });

    it("open -> pinch only after the pinch shape is held openLeaveHoldS", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, openF, 15, 0);
      r = run(tr, feat(0.8, 1.0), 4, r.t); // 0.13 s
      expect(r.last.shape).toBe("open");
      r = run(tr, feat(0.8, 1.0), 5, r.t); // 0.3 s
      expect(r.last.shape).toBe("pinch");
    });

    it("open -> rest once a fist is held past openLeaveHoldS", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, openF, 15, 0);
      r = run(tr, fist, 12, r.t); // 0.4 s
      expect(r.last.shape).toBe("rest");
    });

    it("pinch holds while the middle and ring fingers half-extend during a wide spread", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, feat(0.8, 1.0), 10, 0);
      const spread: ShapeFeatures = {
        curls: { index: 0, middle: 0.35, ring: 0.45, pinky: 0.5 },
        thumbOut: 0.8,
        pinchRatio: 1.6,
      };
      r = run(tr, spread, 30, r.t); // 1 s: 가리키기 판정은 깨졌지만(중지 0.35) 편 손도 아니다
      expect(r.last.shape).toBe("pinch");
    });

    it("pinch -> open only when all four fingers are straight for pinchToOpenHoldS", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, feat(0.8, 1.0), 10, 0);
      // 편 손 판정기 기준(≥ 0.6)으로는 편 손이지만 pinchToOpenScore(0.75) 에는 못 미친다
      const half: ShapeFeatures = {
        curls: { index: 0.1, middle: 0.35, ring: 0.35, pinky: 0.35 },
        thumbOut: 0.8,
        pinchRatio: 1.6,
      };
      r = run(tr, half, 30, r.t);
      expect(r.last.shape).toBe("pinch");
      const straight: ShapeFeatures = {
        curls: { index: 0, middle: 0.1, ring: 0.1, pinky: 0.1 },
        thumbOut: 0.8,
        pinchRatio: 1.6,
      };
      r = run(tr, straight, 3, r.t); // 0.1 s
      expect(r.last.shape).toBe("pinch");
      r = run(tr, straight, 6, r.t); // 0.3 s
      expect(r.last.shape).toBe("open");
    });

    it("pinch -> rest after pinchToRestHoldS once the index curls (fist)", () => {
      const tr = new ShapeTracker(config.globe.shape);
      let r = run(tr, feat(0.8, 1.0), 10, 0);
      r = run(tr, fist, 2, r.t); // 0.07 s
      expect(r.last.shape).toBe("pinch");
      r = run(tr, fist, 3, r.t); // 0.17 s
      expect(r.last.shape).toBe("rest");
    });

    it("leaving open reports when the fist actually began (sinceS), well before the change is confirmed", () => {
      const tr = new ShapeTracker(config.globe.shape);
      const r = run(tr, openF, 15, 0);
      const tF = r.t;
      let t = tF;
      let u = tr.update(fist, t);
      while (!u.changed) u = tr.update(fist, (t += DT));
      expect(u.shape).toBe("rest");
      expect(t - tF).toBeGreaterThan(0.2); // 판정기 유지 + openLeaveHoldS 뒤에야 바뀐다
      expect(u.sinceS).toBeGreaterThan(tF - 1e-9);
      expect(u.sinceS).toBeLessThan(tF + 2 * DT);
    });

    it("open -> pinch reports sinceS at the first pinch frame, not at the confirmed change", () => {
      const tr = new ShapeTracker(config.globe.shape);
      const r = run(tr, openF, 15, 0);
      const tP = r.t;
      let t = tP;
      let u = tr.update(feat(0.8, 1.0), t);
      while (!u.changed) u = tr.update(feat(0.8, 1.0), (t += DT));
      expect(u.shape).toBe("pinch");
      expect(t - tP).toBeGreaterThan(0.2);
      expect(u.sinceS).toBeGreaterThan(tP - 1e-9);
      expect(u.sinceS).toBeLessThan(tP + 2 * DT);
    });
  });
});
