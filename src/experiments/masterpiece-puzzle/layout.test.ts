import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { PUZZLE_MODES } from "@/lib/rank/types";
import { createPuzzleLayout, gridOf, PUZZLE_STAGE, scatterPieces, targetCenter, type Rect } from "./layout";
import { tabDepth } from "./pieces";

const VIDEO = { width: 1280, height: 720 };
const WIDE = { width: 1440, height: 900 };
const TALL = { width: 800, height: 1200 };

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

const EPS = 1e-6;
function inside(inner: Rect, outer: Rect): boolean {
  return inner.x0 >= outer.x0 - EPS && inner.y0 >= outer.y0 - EPS && inner.x1 <= outer.x1 + EPS && inner.y1 <= outer.y1 + EPS;
}
function overlaps(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe("gridOf", () => {
  it("9·16·25·36 은 3×3·4×4·5×5·6×6", () => {
    expect(PUZZLE_MODES.map((m) => gridOf(m))).toEqual([
      { cols: 3, rows: 3 },
      { cols: 4, rows: 4 },
      { cols: 5, rows: 5 },
      { cols: 6, rows: 6 },
    ]);
  });
});

describe("createPuzzleLayout", () => {
  it("판은 4:3 이고 놀이 영역 안 가운데에 있다", () => {
    const l = createPuzzleLayout("puzzle16", config.activeZone, VIDEO, WIDE);
    const w = l.board.x1 - l.board.x0;
    const h = l.board.y1 - l.board.y0;
    expect(w / h).toBeCloseTo(4 / 3);
    expect(inside(l.board, l.bounds)).toBe(true);
    expect((l.board.x0 + l.board.x1) / 2).toBeCloseTo((l.bounds.x0 + l.bounds.x1) / 2);
    expect((l.board.y0 + l.board.y1) / 2).toBeCloseTo((l.bounds.y0 + l.bounds.y1) / 2);
  });

  it("세로로 긴 창에서도 판과 트레이가 놀이 영역과 화면을 넘지 않는다", () => {
    const l = createPuzzleLayout("puzzle16", config.activeZone, VIDEO, TALL);
    const screen = { x0: 0, y0: 0, x1: TALL.width, y1: TALL.height };
    expect(inside(l.bounds, screen)).toBe(true);
    expect(inside(l.board, l.bounds)).toBe(true);
    for (const t of l.trays) {
      expect(inside(t, l.bounds)).toBe(true);
      expect(t.x1 - t.x0).toBeGreaterThan(0);
    }
  });

  it("칸 크기는 판 크기 / 격자 수다", () => {
    const l = createPuzzleLayout("puzzle25", config.activeZone, VIDEO, WIDE);
    expect(l.cell.w).toBeCloseTo((l.board.x1 - l.board.x0) / 5);
    expect(l.cell.h).toBeCloseTo((l.board.y1 - l.board.y0) / 5);
    const s = Math.min(l.cell.w, l.cell.h);
    expect(l.snapR).toBeCloseTo(0.3 * s);
    expect(l.grabR).toBeCloseTo(PUZZLE_STAGE.grab * s);
    // 너그러운 반경은 홈 여유로 넓힌 몸통보다 커야 의미가 있다
    expect(l.grabR).toBeGreaterThan(Math.min(l.cell.w, l.cell.h) / 2 + l.grabMargin);
    expect(l.grabMargin).toBeCloseTo(tabDepth(l.cell.w, l.cell.h));
  });

  it("트레이는 판 양옆에 있고 판과 겹치지 않는다", () => {
    const l = createPuzzleLayout("puzzle9", config.activeZone, VIDEO, WIDE);
    const [left, right] = l.trays;
    expect(left.x1).toBeLessThan(l.board.x0);
    expect(right.x0).toBeGreaterThan(l.board.x1);
  });

  it("36조각에서도 1440×900 창의 칸 짧은 변이 48px 이상이다", () => {
    const l = createPuzzleLayout("puzzle36", config.activeZone, VIDEO, WIDE);
    expect(Math.min(l.cell.w, l.cell.h)).toBeGreaterThanOrEqual(48);
  });
});

describe("targetCenter", () => {
  it("칸 가운데를 돌려준다", () => {
    const l = createPuzzleLayout("puzzle16", config.activeZone, VIDEO, WIDE);
    expect(targetCenter(l, 0, 0)).toEqual({ x: l.board.x0 + l.cell.w / 2, y: l.board.y0 + l.cell.h / 2 });
    const p = targetCenter(l, 3, 2);
    expect(p.x).toBeCloseTo(l.board.x0 + 3.5 * l.cell.w);
    expect(p.y).toBeCloseTo(l.board.y0 + 2.5 * l.cell.h);
  });
});

describe("scatterPieces", () => {
  for (const viewport of [WIDE, TALL]) {
    it(`흩은 조각은 모두 트레이 안에 있고 판과 겹치지 않는다 (${viewport.width}×${viewport.height})`, () => {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const { cols, rows } = gridOf(mode);
        const centers = scatterPieces(cols * rows, l, seeded(3));
        expect(centers).toHaveLength(cols * rows);
        const hw = l.cell.w / 2;
        const hh = l.cell.h / 2;
        let onLeft = 0;
        for (const c of centers) {
          const body = { x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh };
          expect(overlaps(body, l.board)).toBe(false);
          expect(inside(body, l.bounds)).toBe(true);
          if (c.x < l.board.x0) onLeft++;
        }
        // 두 트레이에 번갈아 흩는다
        expect(onLeft).toBe(Math.ceil((cols * rows) / 2));
      }
    });
  }
});
