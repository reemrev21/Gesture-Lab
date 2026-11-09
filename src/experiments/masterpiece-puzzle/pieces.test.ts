import { describe, expect, it } from "vitest";
import { createTabs, piecePath, tabDepth, type PathCmd, type Tab, type Tabs } from "./pieces";

/** 결정적 난수 (mulberry32) */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 경로의 끝점과 제어점 전부 */
function points(cmds: PathCmd[]): Array<{ x: number; y: number }> {
  return cmds.flatMap((c) =>
    c.op === "C"
      ? [
          { x: c.x1, y: c.y1 },
          { x: c.x2, y: c.y2 },
          { x: c.x, y: c.y },
        ]
      : [{ x: c.x, y: c.y }],
  );
}

const FLAT: Tabs = { top: 0, right: 0, bottom: 0, left: 0 };

describe("createTabs", () => {
  it("바깥 테두리 변은 평평하고 안쪽 변은 볼록이나 오목이다", () => {
    const cols = 5;
    const rows = 4;
    const t = createTabs(cols, rows, seeded(7));
    expect(t).toHaveLength(cols * rows);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = t[r * cols + c];
        expect(p.top === 0).toBe(r === 0);
        expect(p.bottom === 0).toBe(r === rows - 1);
        expect(p.left === 0).toBe(c === 0);
        expect(p.right === 0).toBe(c === cols - 1);
        for (const v of [p.top, p.right, p.bottom, p.left]) expect([-1, 0, 1]).toContain(v);
      }
    }
  });

  it("이웃한 두 조각의 홈은 서로 맞물린다", () => {
    const t = createTabs(5, 4, seeded(1));
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) expect(t[r * 5 + c].right).toBe(-t[r * 5 + c + 1].left as Tab);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) expect(t[r * 5 + c].bottom).toBe(-t[(r + 1) * 5 + c].top as Tab);
  });

  it("홈 방향은 난수에 따라 바뀐다", () => {
    const a = createTabs(4, 4, seeded(1)).map((p) => p.right);
    const b = createTabs(4, 4, seeded(2)).map((p) => p.right);
    expect(a).not.toEqual(b);
  });
});

describe("piecePath", () => {
  const w = 120;
  const h = 90;

  it("tabDepth 는 짧은 변의 0.22 배다", () => {
    expect(tabDepth(w, h)).toBeCloseTo(0.22 * 90);
  });

  it("네 변이 평평하면 경로는 몸통 사각형 안에만 있다", () => {
    for (const p of points(piecePath(FLAT, w, h))) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(w);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(h);
    }
  });

  it("볼록 변은 그 방향으로 tabDepth 만큼 나가고, 오목 변은 몸통 안으로 들어간다", () => {
    const d = tabDepth(w, h);
    const out = points(piecePath({ ...FLAT, right: 1 }, w, h));
    expect(Math.max(...out.map((p) => p.x))).toBeCloseTo(w + d);

    const inn = points(piecePath({ ...FLAT, right: -1 }, w, h));
    expect(Math.max(...inn.map((p) => p.x))).toBeCloseTo(w);
    expect(inn.some((p) => Math.abs(p.x - (w - d)) < 1e-6)).toBe(true);

    const top = points(piecePath({ ...FLAT, top: 1 }, w, h));
    expect(Math.min(...top.map((p) => p.y))).toBeCloseTo(-d);
    const left = points(piecePath({ ...FLAT, left: 1 }, w, h));
    expect(Math.min(...left.map((p) => p.x))).toBeCloseTo(-d);
    const bottom = points(piecePath({ ...FLAT, bottom: -1 }, w, h));
    expect(Math.max(...bottom.map((p) => p.y))).toBeCloseTo(h);
    expect(bottom.some((p) => Math.abs(p.y - (h - d)) < 1e-6)).toBe(true);
  });

  it("홈은 변의 가운데에 있고 이웃 변의 홈과 겹치지 않는다", () => {
    const d = tabDepth(w, h);
    const all = points(piecePath({ top: -1, right: -1, bottom: -1, left: -1 }, w, h));
    // 오목 홈이 들어간 점들은 모서리 근처(가로·세로 d 안쪽 사각형)에 오지 않는다
    for (const p of all) {
      const inCorner = (p.x > 0 && p.x < d) && (p.y > 0 && p.y < d);
      expect(inCorner).toBe(false);
    }
  });

  it("경로는 M 으로 시작해 첫 점으로 닫힌다", () => {
    const cmds = piecePath({ top: 1, right: -1, bottom: 1, left: -1 }, w, h);
    expect(cmds[0].op).toBe("M");
    const first = cmds[0];
    const last = cmds[cmds.length - 1];
    expect(last.x).toBeCloseTo(first.x);
    expect(last.y).toBeCloseTo(first.y);
  });
});
