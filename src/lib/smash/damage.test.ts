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
  it("300N 이하 0, 2300N 이상 1, 1300N 0.5", () => {
    expect(strengthFromPower(300)).toBe(0);
    expect(strengthFromPower(2300)).toBe(1);
    expect(strengthFromPower(9999)).toBe(1);
    expect(strengthFromPower(1300)).toBeCloseTo(0.5);
  });
  it("NaN·음수는 0", () => {
    expect(strengthFromPower(Number.NaN)).toBe(0);
    expect(strengthFromPower(-5)).toBe(0);
  });
});

it("impactRadius: k=0 → 160, k=1 → 400", () => {
  expect(impactRadius(0)).toBeCloseTo(160);
  expect(impactRadius(1)).toBeCloseTo(400);
});

describe("DamageGrid", () => {
  it("가운데를 최대 세기로 치면 가까운 칸은 깨지고 먼 칸은 그대로다", () => {
    const g = new DamageGrid();
    const r = g.hit(800, 500, 1);
    const near = 2 * GRID_COLS + 3; // 중심 (700,500), d=100 → 피해 1.6·(1−0.15)=1.36
    expect(r.newlyBroken).toContain(near);
    expect(g.hp[0]).toBe(1); // (100,100), d≈806 > 400
  });
  it("약한 펀치 두 번에 칸이 깨지고, newlyBroken 은 깨진 그 순간에만 담긴다", () => {
    const g = new DamageGrid();
    expect(g.hit(100, 100, 0).newlyBroken).not.toContain(0); // 피해 0.5
    expect(g.hit(100, 100, 0).newlyBroken).toContain(0);
    expect(g.hit(100, 100, 0).newlyBroken).not.toContain(0);
  });
  it("85% 에 닿으면 collapsed, 이후 hit 은 아무것도 바꾸지 않는다", () => {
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
