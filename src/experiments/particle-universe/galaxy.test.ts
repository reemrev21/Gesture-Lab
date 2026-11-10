import { describe, expect, it } from "vitest";
import { universe } from "./config";
import { galaxyAxis, makeGalaxy } from "./galaxy";

const N = 20000;
const g = makeGalaxy(N, 1);
const rs = Array.from({ length: N }, (_, i) => g[i * 4]);
const fraction = (f: (r: number) => boolean) => rs.filter(f).length / N;
const countIn = (a: number, b: number) => rs.filter((r) => r >= a && r < b).length;
function rmsHeight(a: number, b: number): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i < N; i++) {
    const r = g[i * 4];
    if (r >= a && r < b) {
      s += g[i * 4 + 2] ** 2;
      n++;
    }
  }
  return Math.sqrt(s / n);
}

describe("makeGalaxy", () => {
  it("is deterministic for a seed", () => {
    expect(makeGalaxy(500, 7)).toEqual(makeGalaxy(500, 7));
    expect(makeGalaxy(500, 7)).not.toEqual(makeGalaxy(500, 8));
  });

  it("concentrates toward the center", () => {
    expect(fraction((r) => r < 0.35)).toBeGreaterThan(0.5);
  });

  it("has arms with gaps between them", () => {
    const { arms, twist } = universe.galaxy;
    const period = (2 * Math.PI) / arms;
    const bins = new Array<number>(12).fill(0);
    for (let i = 0; i < N; i++) {
      const r = g[i * 4];
      if (r <= 0.3 || r >= 0.9) continue;
      const a = (((g[i * 4 + 1] - twist * r) % period) + period) % period;
      bins[Math.min(11, Math.floor((a / period) * 12))]++;
    }
    expect(Math.max(...bins) / Math.max(1, Math.min(...bins))).toBeGreaterThan(3);
  });

  it("thins out toward the edge", () => {
    expect(countIn(0.8, 1.0)).toBeLessThan(countIn(0.2, 0.4) / 3);
  });

  it("has thickness, thicker at the core", () => {
    expect(rmsHeight(0, 0.2)).toBeGreaterThan(rmsHeight(0.6, 1.0));
    expect(rmsHeight(0.6, 1.0)).toBeGreaterThan(0);
  });

  it("keeps every value finite and r within 0..1", () => {
    expect(g).toHaveLength(N * 4);
    for (let i = 0; i < N; i++) {
      for (let k = 0; k < 4; k++) expect(Number.isFinite(g[i * 4 + k])).toBe(true);
      expect(g[i * 4]).toBeGreaterThanOrEqual(0);
      expect(g[i * 4]).toBeLessThanOrEqual(1);
      expect(g[i * 4 + 3]).toBeGreaterThanOrEqual(0);
      expect(g[i * 4 + 3]).toBeLessThan(1);
    }
  });
});

describe("galaxyAxis", () => {
  it("is a unit vector tilted away from the camera axis", () => {
    const a = galaxyAxis(28);
    expect(Math.hypot(a.x, a.y, a.z)).toBeCloseTo(1);
    expect(a.z).toBeCloseTo(Math.cos((28 * Math.PI) / 180));
    expect(galaxyAxis(0)).toEqual({ x: 0, y: -0, z: 1 });
  });
});
