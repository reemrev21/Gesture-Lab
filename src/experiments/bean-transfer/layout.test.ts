import { describe, expect, it } from "vitest";
import type { NormRect, Size } from "@/lib/gesture/types";
import { createLayout, stageToScreen } from "./layout";

const zone: NormRect = { x0: 0.2, y0: 0.15, x1: 0.8, y1: 0.8 };
const video: Size = { width: 1280, height: 720 };
/** cover scale 1.25, offset 0 */
const viewport: Size = { width: 1600, height: 900 };

/** 결정적 의사난수 (LCG) */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("stageToScreen", () => {
  it("(0,0) 은 zone 왼쪽 위, (1,1) 은 오른쪽 아래", () => {
    expect(stageToScreen({ x: 0, y: 0 }, zone, video, viewport)).toEqual({ x: 320, y: 135 });
    expect(stageToScreen({ x: 1, y: 1 }, zone, video, viewport)).toEqual({ x: 1280, y: 720 });
  });
});

describe("createLayout", () => {
  it("콩 개수는 방식 규칙을 따른다", () => {
    expect(createLayout("time10", zone, video, viewport, rng(1)).beans).toHaveLength(10);
    expect(createLayout("count30", zone, video, viewport, rng(1)).beans).toHaveLength(40);
  });

  it("모든 콩이 bounds 안에 있다", () => {
    for (const seed of [1, 2, 3]) {
      const { beans, bounds } = createLayout("count30", zone, video, viewport, rng(seed));
      for (const b of beans) {
        expect(b.x).toBeGreaterThanOrEqual(bounds.x0);
        expect(b.x).toBeLessThanOrEqual(bounds.x1);
        expect(b.y).toBeGreaterThanOrEqual(bounds.y0);
        expect(b.y).toBeLessThanOrEqual(bounds.y1);
      }
    }
  });

  it("콩이 그릇과 겹치지 않는다", () => {
    for (const seed of [1, 2, 3]) {
      const { beans, bowl, beanR } = createLayout("count30", zone, video, viewport, rng(seed));
      for (const b of beans) expect(dist(b, bowl)).toBeGreaterThan(bowl.r + beanR);
    }
  });

  it("그릇이 bounds 안에 있다", () => {
    const { bowl, bounds } = createLayout("time10", zone, video, viewport, rng(1));
    expect(bowl.x - bowl.r).toBeGreaterThanOrEqual(bounds.x0);
    expect(bowl.x + bowl.r).toBeLessThanOrEqual(bounds.x1);
    expect(bowl.y - bowl.r).toBeGreaterThanOrEqual(bounds.y0);
    expect(bowl.y + bowl.r).toBeLessThanOrEqual(bounds.y1);
  });

  it("크기는 짧은 변 720px 기준으로 비례한다", () => {
    const l = createLayout("time10", zone, video, viewport, rng(1));
    expect(l.beanR).toBeCloseTo(15);
    expect(l.grabR).toBeCloseTo(30);
    expect(l.bowl.r).toBeCloseTo(106.25);
    expect(l.bounds).toEqual({ x0: 320, y0: 135, x1: 1280, y1: 720 });
  });
});
