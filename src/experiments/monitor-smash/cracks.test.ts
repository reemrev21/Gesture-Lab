import { describe, expect, it } from "vitest";
import { collapseShards, makeWeb, polygonArea } from "./cracks";

function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = mulberry32(7);

function allPoints(w: ReturnType<typeof makeWeb>) {
  return [...w.rays, ...w.rings, ...w.branches, ...w.cells].flat();
}

describe("makeWeb", () => {
  it("갈래 수는 9~17", () => {
    for (const k of [0, 0.5, 1]) {
      for (let i = 0; i < 20; i++) {
        const n = makeWeb(800, 500, k, rng).rays.length;
        expect(n).toBeGreaterThanOrEqual(9);
        expect(n).toBeLessThanOrEqual(17);
      }
    }
  });

  it("세게 칠수록 금이 길다", () => {
    const mean = (k: number) => {
      let sum = 0;
      let cnt = 0;
      for (let i = 0; i < 20; i++) {
        const w = makeWeb(800, 500, k, rng);
        for (const r of w.rays) {
          const e = r[r.length - 1];
          sum += Math.hypot(e.x - 800, e.y - 500);
          cnt++;
        }
      }
      return sum / cnt;
    };
    expect(mean(1)).toBeGreaterThan(mean(0));
  });

  it("조각은 꼭짓점 3개 이상, 좌표는 모두 유한, 넓이 > 0", () => {
    for (const k of [0, 0.3, 1]) {
      for (let i = 0; i < 30; i++) {
        const w = makeWeb(800, 500, k, rng);
        expect(w.cellRing).toHaveLength(w.cells.length);
        for (const c of w.cells) {
          expect(c.length).toBeGreaterThanOrEqual(3);
          expect(polygonArea(c)).toBeGreaterThan(0);
        }
        for (const p of allPoints(w)) {
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
        }
      }
    }
  });

  it("cellRing 은 0~3 이고 고리 0 은 꼭짓점 3개, 나머지는 4개", () => {
    for (let i = 0; i < 20; i++) {
      const web = makeWeb(800, 500, i / 19, rng);
      web.cells.forEach((c, idx) => {
        const ring = web.cellRing[idx];
        expect([0, 1, 2, 3]).toContain(ring);
        expect(c).toHaveLength(ring === 0 ? 3 : 4);
      });
    }
  });

  it("범위 밖·비정상 k 도 유한 좌표를 만든다", () => {
    for (const k of [-5, 7, NaN, Infinity, -Infinity]) {
      const w = makeWeb(800, 500, k, rng);
      expect(w.rays.length).toBeGreaterThanOrEqual(9);
      expect(w.rays.length).toBeLessThanOrEqual(17);
      for (const p of allPoints(w)) {
        expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      }
    }
  });
});

describe("collapseShards", () => {
  it("붕괴 조각 154개가 화면을 빈틈없이 덮는다", () => {
    const shards = collapseShards(1600, 1000, rng);
    expect(shards).toHaveLength(154);
    const sum = shards.reduce((a, p) => a + polygonArea(p), 0);
    expect(sum).toBeCloseTo(1600 * 1000, -2);
  });

  it("여러 시드에서도 모든 조각 넓이 > 0 이고 합이 화면 넓이와 같다", () => {
    for (let s = 1; s <= 20; s++) {
      const shards = collapseShards(1600, 1000, mulberry32(s));
      expect(shards.every((p) => p.length === 3 && polygonArea(p) > 0)).toBe(true);
      const sum = shards.reduce((a, p) => a + polygonArea(p), 0);
      expect(Math.abs(sum - 1600 * 1000)).toBeLessThan(1e-3);
    }
  });

  it("바깥 테두리 꼭짓점은 두 축 모두 격자 위치에 고정된다", () => {
    const w = 1600;
    const h = 1000;
    const sx = w / 11;
    const sy = h / 7;
    const near = (v: number, step: number) => Math.abs(v / step - Math.round(v / step)) < 1e-9;
    let edgeCount = 0;
    for (let s = 1; s <= 20; s++) {
      for (const shard of collapseShards(w, h, mulberry32(s))) {
        for (const p of shard) {
          const onEdge = p.x < 1e-9 || p.x > w - 1e-9 || p.y < 1e-9 || p.y > h - 1e-9;
          if (!onEdge) continue;
          edgeCount++;
          expect(near(p.x, sx)).toBe(true);
          expect(near(p.y, sy)).toBe(true);
        }
      }
    }
    expect(edgeCount).toBeGreaterThan(0);
  });
});
