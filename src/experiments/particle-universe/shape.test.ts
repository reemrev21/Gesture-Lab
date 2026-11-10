import { describe, expect, it } from "vitest";
import { ShapeTracker, type HandShape } from "./shape";

const DT = 1 / 30;
/** 각 구간을 seconds 동안 30fps 로 넣고 마지막 모양을 돌려준다 */
function run(steps: { fist: boolean; ratio: number; seconds?: number }[], t = new ShapeTracker()): HandShape {
  let tS = 0;
  let out: HandShape = "open";
  for (const s of steps) {
    const n = Math.max(1, Math.round((s.seconds ?? DT) / DT));
    for (let i = 0; i < n; i++) {
      out = t.update(s.fist, s.ratio, tS);
      tS += DT;
    }
  }
  return out;
}

describe("ShapeTracker", () => {
  it("fist wins over pinch", () => {
    expect(run([{ fist: true, ratio: 0.1 }])).toBe("fist");
  });

  it("pinch needs holdS below pinchClose", () => {
    expect(run([{ fist: false, ratio: 0.2, seconds: 0.034 }])).toBe("open");
    expect(run([{ fist: false, ratio: 0.2, seconds: 0.14 }])).toBe("pinch");
  });

  it("stays pinch until ratio passes pinchOpen", () => {
    const base = [{ fist: false, ratio: 0.2, seconds: 0.2 }];
    expect(run([...base, { fist: false, ratio: 0.35, seconds: 0.3 }])).toBe("pinch");
    expect(run([...base, { fist: false, ratio: 0.45, seconds: 0.2 }])).toBe("open");
    expect(run([...base, { fist: false, ratio: 0.45 }])).toBe("pinch");
  });

  it("ambiguous shape is open", () => {
    expect(run([{ fist: false, ratio: 0.32, seconds: 0.5 }])).toBe("open");
  });

  it("fist to open passes through no pinch frame", () => {
    expect(run([{ fist: true, ratio: 0.1, seconds: 0.5 }, { fist: false, ratio: 0.2 }])).toBe("open");
  });

  it("treats a non-finite ratio as open", () => {
    expect(run([{ fist: false, ratio: Number.POSITIVE_INFINITY, seconds: 0.3 }])).toBe("open");
    expect(run([{ fist: false, ratio: Number.NaN, seconds: 0.3 }])).toBe("open");
  });

  it("reset forgets the pinch", () => {
    const t = new ShapeTracker();
    run([{ fist: false, ratio: 0.2, seconds: 0.2 }], t);
    t.reset();
    expect(t.update(false, 0.35, 10)).toBe("open");
  });
});
