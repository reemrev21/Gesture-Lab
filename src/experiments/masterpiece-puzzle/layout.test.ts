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
    // 제 칸 안 어디서 놓아도 끼워지게, 허용 반폭은 칸의 절반
    expect(l.snapHalf.w).toBeCloseTo(l.cell.w / 2);
    expect(l.snapHalf.h).toBeCloseTo(l.cell.h / 2);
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

  it("36조각 트레이 조각(looseScale 배)의 짧은 변이 1440×900 에서 40px 이상이다", () => {
    const l = createPuzzleLayout("puzzle36", config.activeZone, VIDEO, WIDE);
    expect(l.looseScale).toBe(PUZZLE_STAGE.looseScale);
    expect(Math.min(l.cell.w, l.cell.h) * l.looseScale).toBeGreaterThanOrEqual(40);
  });

  it("가로 창(1920×1080·1440×900·1280×800)에서 판은 모든 조각 수에서 놀이 영역 폭의 절반 이상이다", () => {
    for (const viewport of [{ width: 1920, height: 1080 }, WIDE, { width: 1280, height: 800 }]) {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const zw = l.bounds.x1 - l.bounds.x0;
        expect((l.board.x1 - l.board.x0) / zw, `${mode} ${viewport.width}×${viewport.height}`).toBeGreaterThanOrEqual(0.5 - EPS);
      }
    }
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

/** 노트북·모니터·미술관(16:9), 세로 창까지 */
const VIEWPORTS = [
  { width: 1920, height: 1080 },
  WIDE,
  { width: 1280, height: 800 },
  { width: 1000, height: 700 },
  { width: 800, height: 1000 },
  TALL,
];

describe("scatterPieces", () => {
  for (const viewport of VIEWPORTS) {
    it(`흩은 조각은 판과 겹치지 않고 놀이 영역 안에 있으며 양옆에 반씩 놓인다 (${viewport.width}×${viewport.height})`, () => {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const { cols, rows } = gridOf(mode);
        const centers = scatterPieces(cols * rows, l, seeded(3));
        expect(centers).toHaveLength(cols * rows);
        // 느슨한 조각은 looseScale 배로 그려진다
        const hw = (l.cell.w / 2) * l.looseScale;
        const hh = (l.cell.h / 2) * l.looseScale;
        const mid = (l.bounds.x0 + l.bounds.x1) / 2;
        let onLeft = 0;
        for (const c of centers) {
          const body = { x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh };
          expect(overlaps(body, l.board)).toBe(false);
          expect(inside(body, l.bounds)).toBe(true);
          if (c.x < mid) onLeft++;
        }
        // 두 손이 나눠 집게 왼쪽·오른쪽에 반씩
        expect(onLeft).toBe(Math.ceil((cols * rows) / 2));
      }
    });

    it(`흩은 조각은 볼록한 홈까지 포함해 서로·판과 겹치지 않는다 (${viewport.width}×${viewport.height})`, () => {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const { cols, rows } = gridOf(mode);
        for (const seed of [1, 3, 7]) {
          const m = l.grabMargin;
          const hw = (l.cell.w / 2 + m) * l.looseScale;
          const hh = (l.cell.h / 2 + m) * l.looseScale;
          const outer = scatterPieces(cols * rows, l, seeded(seed)).map((c) => ({
            x0: c.x - hw,
            y0: c.y - hh,
            x1: c.x + hw,
            y1: c.y + hh,
          }));
          for (let i = 0; i < outer.length; i++) {
            expect(overlaps(outer[i], l.board), `${mode} #${i} 판`).toBe(false);
            for (let j = i + 1; j < outer.length; j++) {
              expect(overlaps(outer[i], outer[j]), `${mode} #${i}·#${j}`).toBe(false);
            }
          }
        }
      }
    });
  }

  it("판 위로 흩은 조각은 홈까지 타이머(HUD) 아래에 놓인다", () => {
    for (const viewport of VIEWPORTS) {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const { cols, rows } = gridOf(mode);
        const hw = (l.cell.w / 2) * l.looseScale;
        const hh = (l.cell.h / 2 + l.grabMargin) * l.looseScale;
        for (const c of scatterPieces(cols * rows, l, seeded(11))) {
          if (c.x + hw <= l.trays[0].x1 || c.x - hw >= l.trays[1].x0) continue;
          expect(c.y - hh, `${mode} ${viewport.width}×${viewport.height}`).toBeGreaterThanOrEqual(PUZZLE_STAGE.hudBottom);
        }
      }
    }
  });

  it("자리가 넉넉하면 판을 줄이지 않는다 (세로 창 16조각)", () => {
    const l = createPuzzleLayout("puzzle16", config.activeZone, VIDEO, TALL);
    expect(l.board.x1 - l.board.x0).toBeCloseTo((l.bounds.x1 - l.bounds.x0) * PUZZLE_STAGE.boardWidth);
  });

  it("판은 아무리 줄어도 놀이 영역 폭 × minBoardWidth 이상이다", () => {
    for (const viewport of VIEWPORTS) {
      for (const mode of PUZZLE_MODES) {
        const l = createPuzzleLayout(mode, config.activeZone, VIDEO, viewport);
        const zw = l.bounds.x1 - l.bounds.x0;
        const zh = l.bounds.y1 - l.bounds.y0;
        expect(l.board.x1 - l.board.x0).toBeGreaterThanOrEqual(Math.min(zw * PUZZLE_STAGE.minBoardWidth, (zh * 4) / 3) - EPS);
      }
    }
  });

  it("자리가 모자라도(손으로 만든 좁은 배치) 조각 수만큼 놀이 영역 안에 흩는다", () => {
    const l = createPuzzleLayout("puzzle9", config.activeZone, VIDEO, WIDE);
    const tight = { ...l, cell: { w: l.cell.w * 3, h: l.cell.h * 3 } };
    const centers = scatterPieces(9, tight, seeded(5));
    expect(centers).toHaveLength(9);
    for (const c of centers) {
      expect(c.x).toBeGreaterThanOrEqual(l.bounds.x0);
      expect(c.x).toBeLessThanOrEqual(l.bounds.x1);
      expect(c.y).toBeGreaterThanOrEqual(l.bounds.y0);
      expect(c.y).toBeLessThanOrEqual(l.bounds.y1);
    }
  });
});
