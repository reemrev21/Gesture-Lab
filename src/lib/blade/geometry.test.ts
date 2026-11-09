import { describe, expect, it } from "vitest";
import { segmentAngle, segmentHitsCircle } from "./geometry";

describe("segmentHitsCircle", () => {
  const c = { x: 100, y: 100 };

  it("원을 가로지르는 선분은 만난다 (두 끝점이 모두 원 밖이어도)", () => {
    expect(segmentHitsCircle({ x: 0, y: 105 }, { x: 200, y: 105 }, c, 20)).toBe(true);
  });

  it("원 밖을 지나는 평행선은 안 만난다", () => {
    expect(segmentHitsCircle({ x: 0, y: 130 }, { x: 200, y: 130 }, c, 20)).toBe(false);
  });

  it("원에 못 미친 짧은 선분은 안 만난다", () => {
    expect(segmentHitsCircle({ x: 0, y: 100 }, { x: 70, y: 100 }, c, 20)).toBe(false);
  });

  it("끝점이 원 안이면 만난다, 길이 0 선분은 점으로 본다", () => {
    expect(segmentHitsCircle({ x: 0, y: 100 }, { x: 95, y: 100 }, c, 20)).toBe(true);
    expect(segmentHitsCircle({ x: 110, y: 100 }, { x: 110, y: 100 }, c, 20)).toBe(true);
  });
});

describe("segmentAngle", () => {
  it("오른쪽 0, 아래 π/2", () => {
    expect(segmentAngle({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(0);
    expect(segmentAngle({ x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(Math.PI / 2);
  });
});
