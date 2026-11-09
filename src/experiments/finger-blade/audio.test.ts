import { describe, expect, it } from "vitest";
import { safePan } from "./audio";

describe("safePan", () => {
  it("가운데 0, 왼쪽 끝 -0.8, 오른쪽 끝 0.8", () => {
    expect(safePan(500, 1000)).toBeCloseTo(0);
    expect(safePan(0, 1000)).toBeCloseTo(-0.8);
    expect(safePan(1000, 1000)).toBeCloseTo(0.8);
  });

  it("범위 밖은 자르고, NaN·무한·폭 0 은 0", () => {
    expect(safePan(5000, 1000)).toBe(1);
    expect(safePan(-5000, 1000)).toBe(-1);
    expect(safePan(Number.NaN, 1000)).toBe(0);
    expect(safePan(Infinity, 1000)).toBe(0);
    expect(safePan(10, 0)).toBe(0);
  });
});
