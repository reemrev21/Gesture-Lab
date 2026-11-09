import { describe, expect, it } from "vitest";
import type { Vec2 } from "@/lib/gesture/types";
import { PuzzleGame, type Piece } from "./game";
import { targetCenter, type PuzzleLayout } from "./layout";

/** 판 (400,200)-(800,500), 3×3 → 칸 133.3×100, 짧은 변 100 */
const LAYOUT: PuzzleLayout = {
  board: { x0: 400, y0: 200, x1: 800, y1: 500 },
  cell: { w: 400 / 3, h: 100 },
  trays: [
    { x0: 100, y0: 100, x1: 380, y1: 600 },
    { x0: 820, y0: 100, x1: 1100, y1: 600 },
  ],
  bounds: { x0: 100, y0: 100, x1: 1100, y1: 600 },
  grabR: 90,
  snapR: 30,
  grabMargin: 22,
};

/** 모든 조각을 겹치지 않게 오른쪽 아래 구석 근처로 치운다 (판·서로에서 멀리) */
function park(game: PuzzleGame): void {
  game.pieces.forEach((p, i) => {
    p.x = 1050 - (i % 3) * 300;
    p.y = 560 - Math.floor(i / 3) * 1000;
  });
}

function makeGame(): PuzzleGame {
  const game = new PuzzleGame("puzzle9", LAYOUT, () => 0.42);
  park(game);
  return game;
}

function put(p: Piece, at: Vec2): void {
  p.x = at.x;
  p.y = at.y;
}

/** 조각을 집어 제자리로 옮겨 놓는다 */
function solve(game: PuzzleGame, p: Piece, now: number): "snap" | "drop" | null {
  const start = { x: 250, y: 350 };
  put(p, start);
  expect(game.grab("Right", start, now)).toBe(p);
  game.move("Right", targetCenter(game.layout, p.col, p.row));
  return game.release("Right", now, "released");
}

describe("PuzzleGame", () => {
  it("조각은 격자 수만큼 있고 판 위에 놓여 시작하지 않는다", () => {
    const game = new PuzzleGame("puzzle9", LAYOUT, () => 0.42);
    expect(game.pieces).toHaveLength(9);
    expect(new Set(game.pieces.map((p) => `${p.col},${p.row}`)).size).toBe(9);
    for (const p of game.pieces) {
      const onBoard = p.x > LAYOUT.board.x0 && p.x < LAYOUT.board.x1 && p.y > LAYOUT.board.y0 && p.y < LAYOUT.board.y1;
      expect(onBoard).toBe(false);
    }
    expect(game.order).toHaveLength(9);
    expect(game.phase).toBe("ready");
  });

  it("첫 집기에 시계가 시작되고 조각이 맨 위로 온다", () => {
    const game = makeGame();
    const p = game.pieces[game.order[0]];
    put(p, { x: 200, y: 200 });
    expect(game.grab("Right", { x: 200, y: 200 }, 1000)).toBe(p);
    expect(game.phase).toBe("playing");
    expect(game.startedAt).toBe(1000);
    expect(game.order[game.order.length - 1]).toBe(p.id);
    expect(p.heldBy).toBe("Right");
    expect(game.heldPiece("Right")).toBe(p);
    expect(game.elapsed(1500)).toBe(500);
  });

  it("겹친 조각은 맨 위 조각이 집힌다", () => {
    const game = makeGame();
    const [lower, upper] = [game.pieces[game.order[2]], game.pieces[game.order[5]]];
    put(lower, { x: 200, y: 300 });
    put(upper, { x: 210, y: 300 });
    expect(game.grab("Left", { x: 205, y: 300 }, 0)).toBe(upper);
  });

  it("몸통 바깥이어도 홈 여유(grabMargin) 안이면 집히고, 그것도 아니면 grabR 안의 가장 가까운 조각을 집는다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    // 몸통 오른쪽 끝은 266.7, 여유 22 → 285 는 집힌다
    expect(game.pieceAt({ x: 285, y: 300 })).toBe(p);
    // 몸통 위 끝 250, 여유 22 → 228 이 경계. 215 는 그 밖이지만 중심에서 85 라 grabR(90) 안
    expect(game.pieceAt({ x: 200, y: 215 })).toBe(p);
    // 중심에서 95 → 못 집는다
    expect(game.pieceAt({ x: 200, y: 205 })).toBeNull();
    expect(game.pieceAt({ x: 295, y: 300 })).toBeNull();
  });

  it("제자리에서 snapR 안에서 놓으면 끼워지고 다시 집히지 않는다", () => {
    const game = makeGame();
    const p = game.pieces[4];
    const t = targetCenter(LAYOUT, p.col, p.row);
    put(p, { x: 250, y: 350 });
    game.grab("Right", { x: 250, y: 350 }, 0);
    game.move("Right", { x: t.x + 29, y: t.y });
    expect(game.release("Right", 100, "released")).toBe("snap");
    expect(p.locked).toBe(true);
    expect(p.lockedAt).toBe(100);
    expect({ x: p.x, y: p.y }).toEqual(t);
    expect(p.heldBy).toBeNull();
    expect(game.placed).toBe(1);
    expect(game.order).not.toContain(p.id);
    expect(game.pieceAt(t)).toBeNull();
    expect(game.grab("Right", t, 200)).toBeNull();
  });

  it("snapR 바로 바깥에서 놓으면 그 자리에 남는다", () => {
    const game = makeGame();
    const p = game.pieces[4];
    const t = targetCenter(LAYOUT, p.col, p.row);
    put(p, { x: 250, y: 350 });
    game.grab("Right", { x: 250, y: 350 }, 0);
    game.move("Right", { x: t.x + 31, y: t.y });
    expect(game.release("Right", 100, "released")).toBe("drop");
    expect(p.locked).toBe(false);
    expect({ x: p.x, y: p.y }).toEqual({ x: t.x + 31, y: t.y });
    expect(game.placed).toBe(0);
  });

  it("lost 로 놓이면 제자리 위여도 끼우지 않는다", () => {
    const game = makeGame();
    const p = game.pieces[4];
    const t = targetCenter(LAYOUT, p.col, p.row);
    put(p, { x: 250, y: 350 });
    game.grab("Right", { x: 250, y: 350 }, 0);
    game.move("Right", t);
    expect(game.release("Right", 100, "lost")).toBe("drop");
    expect(p.locked).toBe(false);
    expect(game.placed).toBe(0);
  });

  it("다른 손이 든 조각은 집지 못하고 그 아래 조각도 집지 않는다", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 300 });
    put(b, { x: 200, y: 300 });
    const first = game.grab("Right", { x: 200, y: 300 }, 0);
    expect(first).not.toBeNull();
    const other = first === a ? b : a;
    expect(game.grab("Left", { x: 200, y: 300 }, 10)).toBeNull();
    expect(other.heldBy).toBeNull();
    expect(game.heldPiece("Left")).toBeNull();
  });

  it("놓은 조각은 맨 위로 온다 — 다른 손이 먼저 집었다 놓은 조각 아래로 가라앉지 않는다", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 200 });
    put(b, { x: 950, y: 400 });
    expect(game.grab("Left", { x: 200, y: 200 }, 0)).toBe(a);
    expect(game.grab("Right", { x: 950, y: 400 }, 10)).toBe(b);
    game.move("Right", { x: 250, y: 450 });
    expect(game.release("Right", 20, "released")).toBe("drop");
    game.move("Left", { x: 250, y: 450 });
    expect(game.release("Left", 30, "released")).toBe("drop");
    expect(game.order[game.order.length - 1]).toBe(a.id);
    expect(game.pieceAt({ x: a.x, y: a.y })).toBe(a);
  });

  it("다른 손이 든 조각 아래에 놓인 조각은 그 자리에서 집히지 않는다 (보이는 건 든 조각이니까)", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 200 });
    put(b, { x: 950, y: 400 });
    expect(game.grab("Left", { x: 200, y: 200 }, 0)).toBe(a);
    expect(game.grab("Right", { x: 950, y: 400 }, 10)).toBe(b);
    game.move("Left", { x: 250, y: 450 });
    game.move("Right", { x: 250, y: 450 });
    expect(game.release("Right", 20, "released")).toBe("drop");
    expect(game.grab("Right", { x: 250, y: 450 }, 30)).toBeNull();
    expect(b.heldBy).toBeNull();
    expect(a.heldBy).toBe("Left");
  });

  it("두 손이 서로 다른 조각을 동시에 들 수 있다", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 200 });
    put(b, { x: 950, y: 400 });
    expect(game.grab("Left", { x: 200, y: 200 }, 0)).toBe(a);
    expect(game.grab("Right", { x: 950, y: 400 }, 0)).toBe(b);
    game.move("Left", { x: 220, y: 210 });
    game.move("Right", { x: 900, y: 380 });
    expect({ x: a.x, y: a.y }).toEqual({ x: 220, y: 210 });
    expect({ x: b.x, y: b.y }).toEqual({ x: 900, y: 380 });
    // 이미 든 손은 또 집지 않는다
    expect(game.grab("Left", { x: 900, y: 380 }, 5)).toBeNull();
  });

  it("영역 밖으로 끌고 가면 조각 중심이 bounds 안에 멈춘다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 200 });
    game.grab("Right", { x: 200, y: 200 }, 0);
    game.move("Right", { x: 5000, y: -300 });
    expect(p.x).toBe(LAYOUT.bounds.x1);
    expect(p.y).toBe(LAYOUT.bounds.y0);
    expect(game.release("Right", 10, "released")).toBe("drop");
    // 놓으면 몸통까지 영역 안으로 들어온다
    expect(p.x).toBeCloseTo(LAYOUT.bounds.x1 - LAYOUT.cell.w / 2);
    expect(p.y).toBeCloseTo(LAYOUT.bounds.y0 + LAYOUT.cell.h / 2);
  });

  /** 홈까지 넣은 바깥 상자 크기 (중심 사이가 이만큼 떨어지면 안 겹친다) */
  const OUT_W = LAYOUT.cell.w + 2 * LAYOUT.grabMargin;
  const OUT_H = LAYOUT.cell.h + 2 * LAYOUT.grabMargin;
  const apart = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) >= OUT_W - 1e-6 || Math.abs(a.y - b.y) >= OUT_H - 1e-6;

  it("다른 조각 위에 놓으면 홈까지 겹치지 않는 가장 가까운 자리로 비켜 놓인다", () => {
    const game = makeGame();
    const [p, q] = [game.pieces[0], game.pieces[1]];
    put(q, { x: 250, y: 350 });
    put(p, { x: 950, y: 300 });
    game.grab("Right", { x: 950, y: 300 }, 0);
    game.move("Right", { x: 250, y: 300 });
    expect(game.release("Right", 10, "released")).toBe("drop");
    expect(apart(p, q)).toBe(true);
    // 위로 비키는 게 가장 가깝다 (아래·옆은 더 멀다)
    expect(p.x).toBeCloseTo(250);
    expect(p.y).toBeCloseTo(350 - OUT_H);
  });

  it("손이 사라져(lost) 놓여도 겹치지 않게 비켜 놓인다", () => {
    const game = makeGame();
    const [p, q] = [game.pieces[0], game.pieces[1]];
    put(q, { x: 600, y: 350 });
    put(p, { x: 950, y: 300 });
    game.grab("Right", { x: 950, y: 300 }, 0);
    game.move("Right", { x: 630, y: 360 });
    expect(game.release("Right", 10, "lost")).toBe("drop");
    expect(apart(p, q)).toBe(true);
    for (const r of game.pieces) if (r !== p && r.y > 0) expect(apart(p, r)).toBe(true);
  });

  it("든 조각은 피하지 않는다 — 곧 움직일 테니까", () => {
    const game = makeGame();
    const [p, q] = [game.pieces[0], game.pieces[1]];
    put(q, { x: 250, y: 350 });
    put(p, { x: 950, y: 300 });
    game.grab("Left", { x: 250, y: 350 }, 0);
    game.grab("Right", { x: 950, y: 300 }, 0);
    game.move("Right", { x: 260, y: 340 });
    game.release("Right", 10, "released");
    expect({ x: p.x, y: p.y }).toEqual({ x: 260, y: 340 });
  });

  it("빈 곳이 전혀 없으면 몸통만 영역 안에 맞춰 놓은 자리에 둔다", () => {
    const game = makeGame();
    const p = game.pieces[8];
    // 남은 8조각으로 영역을 빈틈없이 덮는다
    const fill = [250, 600, 950].flatMap((x) => [200, 480].map((y) => ({ x, y })));
    game.pieces.slice(0, 6).forEach((r, i) => put(r, fill[i]));
    put(p, { x: 600, y: 340 });
    game.grab("Right", { x: 600, y: 340 }, 0);
    game.move("Right", { x: 600, y: 590 });
    game.release("Right", 10, "released");
    expect(p.x).toBeCloseTo(600);
    expect(p.y).toBeCloseTo(LAYOUT.bounds.y1 - LAYOUT.cell.h / 2);
  });

  it("손과 조각 중심 사이 오프셋을 유지한 채 따라온다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    game.grab("Right", { x: 210, y: 305 }, 0);
    expect({ x: p.x, y: p.y }).toEqual({ x: 200, y: 300 });
    game.move("Right", { x: 600, y: 350 });
    expect({ x: p.x, y: p.y }).toEqual({ x: 590, y: 345 });
  });

  it("마지막 조각을 끼우면 done 이고 result.ms 가 경과 시간이다", () => {
    const game = makeGame();
    const pieces = [...game.pieces];
    pieces.forEach((p, i) => {
      expect(solve(game, p, 1000 + i * 500)).toBe("snap");
      expect(game.phase).toBe(i === pieces.length - 1 ? "done" : "playing");
    });
    expect(game.placed).toBe(9);
    expect(game.order).toEqual([]);
    expect(game.endedAt).toBe(1000 + 8 * 500);
    expect(game.result()).toEqual({ mode: "puzzle9", ms: 4000 });
    expect(game.elapsed(99_999)).toBe(4000);
  });

  it("done 뒤의 grab·release 는 아무 일도 하지 않는다", () => {
    const game = makeGame();
    for (const p of [...game.pieces]) solve(game, p, 100);
    expect(game.phase).toBe("done");
    expect(game.grab("Left", { x: 600, y: 350 }, 200)).toBeNull();
    expect(game.release("Left", 200, "released")).toBeNull();
  });

  it("relayout 하면 끼운 조각은 새 제자리, 나머지는 새 bounds 안에서 같은 비율 자리에 있다", () => {
    const game = makeGame();
    const [locked, held, free] = [game.pieces[0], game.pieces[1], game.pieces[2]];
    solve(game, locked, 0);
    put(held, { x: 200, y: 300 });
    game.grab("Left", { x: 210, y: 310 }, 10);
    put(free, { x: 1100, y: 600 });

    // 두 배로 커진 창
    const next: PuzzleLayout = {
      board: { x0: 800, y0: 400, x1: 1600, y1: 1000 },
      cell: { w: 800 / 3, h: 200 },
      trays: [
        { x0: 200, y0: 200, x1: 760, y1: 1200 },
        { x0: 1640, y0: 200, x1: 2200, y1: 1200 },
      ],
      bounds: { x0: 200, y0: 200, x1: 2200, y1: 1200 },
      grabR: 180,
      snapR: 60,
      grabMargin: 44,
    };
    game.relayout(next);
    expect(game.layout).toBe(next);
    expect({ x: locked.x, y: locked.y }).toEqual(targetCenter(next, locked.col, locked.row));
    expect({ x: free.x, y: free.y }).toEqual({ x: 2200, y: 1200 });
    expect({ x: held.x, y: held.y }).toEqual({ x: 400, y: 600 });
    // 든 조각의 오프셋도 두 배: 손 (420, 620) → 중심 (400, 600)
    game.move("Left", { x: 420, y: 620 });
    expect({ x: held.x, y: held.y }).toEqual({ x: 400, y: 600 });
  });
});
