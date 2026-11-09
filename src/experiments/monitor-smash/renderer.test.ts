import { describe, expect, it } from "vitest";
import { makeWeb } from "./cracks";
import { breakPlan, enlargeWeb } from "./renderer";

function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("breakPlan (스펙 5.5 표)", () => {
  it("crack: k>0.45 면 가운데 조각, k>0.8 이면 둘째 고리까지 떨어진다", () => {
    expect(breakPlan("crack", 0.3)).toMatchObject({ lastRing: -1, mode: "fall" });
    expect(breakPlan("crack", 0.45)).toMatchObject({ lastRing: -1 });
    expect(breakPlan("crack", 0.6)).toMatchObject({ lastRing: 0, mode: "fall" });
    expect(breakPlan("crack", 0.8)).toMatchObject({ lastRing: 0 });
    expect(breakPlan("crack", 0.9)).toMatchObject({ lastRing: 1, mode: "fall" });
  });

  it("burst: 항상 조각이 나를 향해 튀어나온다", () => {
    expect(breakPlan("burst", 0)).toMatchObject({ lastRing: 0, mode: "blast" });
    expect(breakPlan("burst", 0.7)).toMatchObject({ lastRing: 1, mode: "blast" });
  });

  it("lcd: 아주 셀 때만 가운데 조각이 빠진다", () => {
    expect(breakPlan("lcd", 0.5)).toMatchObject({ lastRing: -1 });
    expect(breakPlan("lcd", 0.8)).toMatchObject({ lastRing: 0, mode: "fall" });
  });

  it("비정상 k 는 0 으로 본다", () => {
    expect(breakPlan("crack", Number.NaN).lastRing).toBe(-1);
    expect(breakPlan("burst", Number.POSITIVE_INFINITY).lastRing).toBe(0);
  });
});

describe("enlargeWeb", () => {
  const web = makeWeb(800, 500, 1, mulberry32(3));
  const big = enlargeWeb(web, 4);

  it("중심은 그대로, 갈래 끝은 factor 배 멀어진다", () => {
    expect(big.cx).toBe(800);
    expect(big.cy).toBe(500);
    const end = web.rays[0][web.rays[0].length - 1];
    const bigEnd = big.rays[0][big.rays[0].length - 1];
    const d = Math.hypot(end.x - 800, end.y - 500);
    expect(Math.hypot(bigEnd.x - 800, bigEnd.y - 500)).toBeCloseTo(d * 4, 6);
  });

  it("가지 금은 길이를 유지한 채 커진 갈래 끝으로 옮겨진다", () => {
    for (let i = 0; i < web.branches.length; i++) {
      const b = web.branches[i];
      const bb = big.branches[i];
      const len = Math.hypot(b[b.length - 1].x - b[0].x, b[b.length - 1].y - b[0].y);
      const blen = Math.hypot(bb[bb.length - 1].x - bb[0].x, bb[bb.length - 1].y - bb[0].y);
      expect(blen).toBeCloseTo(len, 6);
    }
  });

  it("비정상 factor 면 크기를 바꾸지 않는다", () => {
    const same = enlargeWeb(web, Number.NaN);
    expect(same.rays).toEqual(web.rays);
  });
});
