import { describe, expect, it } from "vitest";
import { gauss, mulberry32 } from "./rng";
import { add, cross, dot, len, norm, scale, sub, v3 } from "./vec";

describe("vec", () => {
  it("cross(x, y) = z", () => {
    expect(cross(v3(1, 0, 0), v3(0, 1, 0))).toEqual(v3(0, 0, 1));
  });
  it("len(3,4,0) = 5", () => {
    expect(len(v3(3, 4, 0))).toBe(5);
  });
  it("add·sub·scale·dot·norm 은 새 값을 돌려준다", () => {
    const a = v3(1, 2, 3);
    expect(add(a, v3(1, 1, 1))).toEqual(v3(2, 3, 4));
    expect(sub(a, v3(1, 1, 1))).toEqual(v3(0, 1, 2));
    expect(scale(a, 2)).toEqual(v3(2, 4, 6));
    expect(dot(a, a)).toBe(14);
    expect(len(norm(a))).toBeCloseTo(1, 10);
    expect(a).toEqual(v3(1, 2, 3));
  });
});

describe("rng", () => {
  it("같은 시드는 같은 수열", () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });
  it("값은 [0,1)", () => {
    const r = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
  it("gauss 평균 0, 표준편차 1", () => {
    const r = mulberry32(3);
    const n = 10000;
    let s = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) {
      const g = gauss(r);
      s += g;
      s2 += g * g;
    }
    const m = s / n;
    const sd = Math.sqrt(s2 / n - m * m);
    expect(Math.abs(m)).toBeLessThan(0.05);
    expect(sd).toBeGreaterThan(0.95);
    expect(sd).toBeLessThan(1.05);
  });
});
