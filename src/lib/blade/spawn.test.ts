import { describe, expect, it } from "vitest";
import { BLADE } from "./options";
import { bombChance, launch, planWave, waveCount, waveInterval } from "./spawn";

/** 결정적 난수 (mulberry32) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("난이도 곡선", () => {
  it("파도 간격은 2초에서 0.7초까지 줄어든다", () => {
    expect(waveInterval(0)).toBe(2);
    expect(waveInterval(30)).toBeCloseTo(1.5);
    expect(waveInterval(600)).toBe(0.7);
  });

  it("파도당 개수는 1~4", () => {
    expect(waveCount(0, () => 0)).toBe(1);
    expect(waveCount(0, () => 0.99)).toBe(2);
    expect(waveCount(45, () => 0.5)).toBe(3);
    expect(waveCount(200, () => 0.99)).toBe(4);
  });

  it("폭탄은 8초 전에는 없고, 최대 25%", () => {
    expect(bombChance(7.9)).toBe(0);
    expect(bombChance(8)).toBeCloseTo(0.08 + 8 / 300);
    expect(bombChance(1000)).toBe(0.25);
  });
});

describe("planWave", () => {
  it("피버는 2~3개, 폭탄이 없다", () => {
    const rng = seeded(1);
    for (let i = 0; i < 200; i++) {
      const w = planWave(100, true, rng);
      expect(w.length).toBeGreaterThanOrEqual(2);
      expect(w.length).toBeLessThanOrEqual(3);
      expect(w.some((s) => s.kind === "bomb")).toBe(false);
    }
  });

  it("평소 파도의 폭탄은 최대 1개, 8초 전에는 없다", () => {
    const rng = seeded(2);
    for (let i = 0; i < 300; i++) {
      expect(planWave(300, false, rng).filter((s) => s.kind === "bomb").length).toBeLessThanOrEqual(1);
      expect(planWave(5, false, rng).some((s) => s.kind === "bomb")).toBe(false);
    }
  });

  it("과일 사이 간격은 0.1~0.3초", () => {
    const w = planWave(100, false, () => 0.99);
    for (let i = 1; i < w.length; i++) {
      const gap = w[i].delay - w[i - 1].delay;
      expect(gap).toBeGreaterThanOrEqual(0.1);
      expect(gap).toBeLessThanOrEqual(0.3);
    }
  });
});

describe("launch", () => {
  it("아래 밖에서 위로 쏘고, 꼭대기는 화면 높이의 25~65%, 화면 안", () => {
    const view = { width: 1280, height: 720 };
    const rng = seeded(3);
    const g = BLADE.physics.gravity * view.height;
    for (let i = 0; i < 300; i++) {
      const b = launch("orange", view, rng);
      expect(b.y).toBeGreaterThan(view.height);
      expect(b.vy).toBeLessThan(0);
      const tApex = -b.vy / g;
      const apexY = b.y + b.vy * tApex + 0.5 * g * tApex * tApex;
      expect(apexY).toBeGreaterThanOrEqual(0.25 * view.height - 1e-6);
      expect(apexY).toBeLessThanOrEqual(0.65 * view.height + 1e-6);
      const apexX = b.x + b.vx * tApex;
      expect(apexX).toBeGreaterThan(0.05 * view.width);
      expect(apexX).toBeLessThan(0.95 * view.width);
      // 비행 시간 약 2초
      expect(2 * tApex).toBeGreaterThan(1.4);
      expect(2 * tApex).toBeLessThan(2.6);
      expect(Math.abs(b.spin)).toBeLessThanOrEqual(2);
    }
  });
});
