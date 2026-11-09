import { describe, expect, it } from "vitest";
import {
  COLLAPSE_RATIO,
  DamageGrid,
  GRID_COLS,
  GRID_ROWS,
  SCREEN_H,
  SCREEN_W,
  impactRadius,
  strengthFromPower,
} from "./damage";

describe("strengthFromPower", () => {
  it("200N 이하 0, 1500N 이상 1, 850N 0.5", () => {
    expect(strengthFromPower(200)).toBe(0);
    expect(strengthFromPower(1500)).toBe(1);
    expect(strengthFromPower(9999)).toBe(1);
    expect(strengthFromPower(850)).toBeCloseTo(0.5);
  });
  it("NaN·음수는 0", () => {
    expect(strengthFromPower(Number.NaN)).toBe(0);
    expect(strengthFromPower(-5)).toBe(0);
  });
});

it("impactRadius: k=0 → 240, k=1 → 340", () => {
  expect(impactRadius(0)).toBeCloseTo(240);
  expect(impactRadius(1)).toBeCloseTo(340);
});

describe("DamageGrid", () => {
  it("가운데를 최대 세기로 치면 가까운 칸은 깨지고 먼 칸은 그대로다", () => {
    const g = new DamageGrid();
    const r = g.hit(800, 500, 1);
    const near = 2 * GRID_COLS + 3; // 중심 (700,500), d=100 → 피해 1.3·(1−0.147)≈1.11
    expect(r.newlyBroken).toContain(near);
    expect(g.hp[0]).toBe(1); // (100,100), d≈806 > 340
  });
  it("약한 펀치는 칸 한가운데도 두 방, 반경 끝자락 칸은 세 방에 깨지고, newlyBroken 은 깨진 그 순간에만 담긴다", () => {
    const g = new DamageGrid();
    // k=0: R=240. 칸 0 은 d=0 → 피해 0.8, 이웃 칸 1·8 은 d=200 → 피해 0.8·(1−0.417)≈0.47
    expect(g.hit(100, 100, 0).newlyBroken).toEqual([]);
    expect(g.hit(100, 100, 0).newlyBroken).toEqual([0]);
    expect(g.hit(100, 100, 0).newlyBroken).toEqual([1, 8]);
  });
  it("80% 에 닿으면 collapsed, 이후 hit 은 아무것도 바꾸지 않는다", () => {
    const g = new DamageGrid();
    for (let i = 0; i < 40 && !g.collapsed; i++) {
      const c = g.cellCenter(i);
      g.hit(c.x, c.y, 1);
    }
    expect(g.collapsed).toBe(true);
    expect(g.brokenRatio).toBeGreaterThanOrEqual(COLLAPSE_RATIO);
    const before = Array.from(g.hp);
    expect(g.hit(800, 500, 1)).toMatchObject({ newlyBroken: [], collapsed: true });
    expect(Array.from(g.hp)).toEqual(before);
  });
  it("유한하지 않은 좌표는 무시한다", () => {
    const g = new DamageGrid();
    g.hit(Number.NaN, 500, 1);
    expect(Array.from(g.hp).every((h) => h === 1)).toBe(true);
  });
  it("reset 은 처음 상태로 돌린다", () => {
    const g = new DamageGrid();
    for (let i = 0; i < 40 && !g.collapsed; i++) {
      const c = g.cellCenter(i);
      g.hit(c.x, c.y, 1);
    }
    expect(g.collapsed).toBe(true);
    g.reset();
    expect(g.hp).toHaveLength(GRID_COLS * GRID_ROWS);
    expect(Array.from(g.hp).every((h) => h === 1)).toBe(true);
    expect(g.collapsed).toBe(false);
    expect(g.brokenRatio).toBe(0);
    expect(g.hit(800, 500, 1).newlyBroken.length).toBeGreaterThan(0);
  });
  it("cellCenter·cellRect 는 칸 번호 row*cols+col 기준이다", () => {
    const g = new DamageGrid();
    expect(g.cellRect(0)).toEqual({ x: 0, y: 0, w: SCREEN_W / GRID_COLS, h: SCREEN_H / GRID_ROWS });
    expect(g.cellCenter(0)).toEqual({ x: 100, y: 100 });
    expect(g.cellCenter(2 * GRID_COLS + 3)).toEqual({ x: 700, y: 500 });
  });
});
