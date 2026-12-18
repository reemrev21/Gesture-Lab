import { describe, expect, it } from "vitest";
import type { Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { PuzzleGame, type Piece } from "./game";
import { targetCenter, type PuzzleLayout } from "./layout";
import {
  createPuzzleLoopState,
  debugText,
  hintFor,
  hudText,
  type HandInput,
  type PuzzleEvent,
  type PuzzleInput,
  PUZZLE_PINCH,
  type PuzzleLoopState,
  stepPuzzle,
} from "./loop";

const LAYOUT: PuzzleLayout = {
  board: { x0: 400, y0: 200, x1: 800, y1: 500 },
  cell: { w: 400 / 3, h: 100 },
  trays: [
    { x0: 100, y0: 100, x1: 380, y1: 600 },
    { x0: 820, y0: 100, x1: 1100, y1: 600 },
  ],
  bounds: { x0: 100, y0: 100, x1: 1100, y1: 600 },
  grabR: 90,
  snapHalf: { w: 400 / 6, h: 50 },
  grabMargin: 22,
  looseScale: 0.6,
};
const DT = 33;
const OPEN = 0.8;
const SHUT = 0.2;

function makeGame(): PuzzleGame {
  const game = new PuzzleGame("puzzle9", LAYOUT, () => 0.42);
  // 전부 판과 서로에서 멀리 치운다
  game.pieces.forEach((p, i) => {
    p.x = 5000 + i * 1000;
    p.y = 5000;
  });
  return game;
}

function put(p: Piece, at: Vec2): void {
  p.x = at.x;
  p.y = at.y;
}

type HandFrame = { ratio: number | null; point: Vec2 };
const away: HandFrame = { ratio: null, point: { x: 0, y: 0 } };

function hand(f: HandFrame): HandInput {
  return { ratio: f.ratio, point: f.point, visible: f.ratio !== null };
}

function feeder(game: PuzzleGame, state: PuzzleLoopState) {
  const events: PuzzleEvent[] = [];
  let detectCount = 0;
  let now = 1000;
  return {
    events,
    feed(frames: Partial<Record<Hand, HandFrame>>) {
      detectCount += 1;
      now += DT;
      const input: PuzzleInput = { Left: hand(frames.Left ?? away), Right: hand(frames.Right ?? away), detectCount };
      return stepPuzzle(game, input, now, state, (e) => events.push(e));
    },
    repeat(frames: Partial<Record<Hand, HandFrame>>) {
      now += 16;
      const input: PuzzleInput = { Left: hand(frames.Left ?? away), Right: hand(frames.Right ?? away), detectCount };
      return stepPuzzle(game, input, now, state, (e) => events.push(e));
    },
    now: () => now,
  };
}

describe("stepPuzzle", () => {
  it("빈 곳에서 쥔 채 조각 위로 가면 그때 집힌다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    const empty = { x: 950, y: 500 };
    f.feed({ Right: { ratio: SHUT, point: empty } });
    f.feed({ Right: { ratio: SHUT, point: empty } });
    expect(game.heldPiece("Right")).toBeNull();
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(p);
    expect(f.events).toEqual(["grab"]);
  });

  it("조각을 든 손은 다른 조각 위를 지나가도 바꿔 잡지 않는다", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 300 });
    put(b, { x: 950, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(a);
    f.feed({ Right: { ratio: SHUT, point: { x: 950, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(a);
    expect(b.heldBy).toBeNull();
    expect(f.events).toEqual(["grab"]);
  });

  it("같은 detectCount 로 두 번 불러도 판정은 한 번이다", () => {
    const game = makeGame();
    put(game.pieces[0], { x: 200, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.repeat({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    // frames: 2 인데 인식은 한 번뿐이라 아직 쥐지 않았다
    expect(game.heldPiece("Right")).toBeNull();
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(game.pieces[0]);
  });

  it("든 조각은 인식이 없는 프레임에도 손을 따라온다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.repeat({ Right: { ratio: SHUT, point: { x: 260, y: 320 } } });
    expect({ x: p.x, y: p.y }).toEqual({ x: 260, y: 320 });
  });

  it("왼손·오른손이 각자 조각을 집고 놓는다", () => {
    const game = makeGame();
    const [a, b] = [game.pieces[0], game.pieces[1]];
    put(a, { x: 200, y: 300 });
    put(b, { x: 950, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    const L = (ratio: number, point: Vec2) => ({ ratio, point });
    for (let i = 0; i < 2; i++) f.feed({ Left: L(SHUT, { x: 200, y: 300 }), Right: L(SHUT, { x: 950, y: 300 }) });
    expect(game.heldPiece("Left")).toBe(a);
    expect(game.heldPiece("Right")).toBe(b);
    // 오른손만 놓는다
    for (let i = 0; i < (PUZZLE_PINCH.releaseFrames ?? 1); i++) f.feed({ Left: L(SHUT, { x: 220, y: 300 }), Right: L(OPEN, { x: 900, y: 320 }) });
    expect(game.heldPiece("Right")).toBeNull();
    expect(game.heldPiece("Left")).toBe(a);
    expect({ x: b.x, y: b.y }).toEqual({ x: 900, y: 320 });
    expect(f.events).toEqual(["grab", "grab", "drop"]);
  });

  it("옮기는 중 집게 비율이 잠깐 0.6 으로 벌어져도 조각을 떨어뜨리지 않는다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    // 빠르게 끌면 손끝이 흐려져 비율이 몇 프레임 튄다
    for (let i = 0; i < 4; i++) f.feed({ Right: { ratio: 0.6, point: { x: 230 + i * 30, y: 300 } } });
    f.feed({ Right: { ratio: SHUT, point: { x: 380, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(p);
    expect(f.events).toEqual(["grab"]);
  });

  it("옮기는 중 손이 1초쯤 안 보여도 조각을 계속 든다", () => {
    const game = makeGame();
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
    for (let i = 0; i < 30; i++) f.feed({}); // 약 1초
    f.feed({ Right: { ratio: SHUT, point: { x: 260, y: 300 } } });
    expect(game.heldPiece("Right")).toBe(p);
    expect(f.events).toEqual(["grab"]);
  });

  it("손이 사라진 채 graceMs 가 지나면 제자리 위여도 끼우지 않고 drop", () => {
    const game = makeGame();
    const p = game.pieces[4];
    const t = targetCenter(LAYOUT, p.col, p.row);
    put(p, t);
    const f = feeder(game, createPuzzleLoopState());
    f.feed({ Right: { ratio: SHUT, point: t } });
    f.feed({ Right: { ratio: SHUT, point: t } });
    for (let i = 0; i < 45; i++) f.feed({});
    expect(p.locked).toBe(false);
    expect(game.heldPiece("Right")).toBeNull();
    expect(f.events).toEqual(["grab", "drop"]);
  });

  it("마지막 끼우기에 snap 다음 finish 가 한 번 오고 done 을 돌려준다", () => {
    const game = makeGame();
    const f = feeder(game, createPuzzleLoopState());
    let last: "done" | null = null;
    for (const p of game.pieces) {
      const t = targetCenter(LAYOUT, p.col, p.row);
      put(p, { x: 200, y: 300 });
      f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
      f.feed({ Right: { ratio: SHUT, point: { x: 200, y: 300 } } });
      f.feed({ Right: { ratio: SHUT, point: t } });
      for (let i = 0; i < (PUZZLE_PINCH.releaseFrames ?? 1); i++) last = f.feed({ Right: { ratio: OPEN, point: t } });
      // 다음 조각을 위해 손을 판 밖으로
      if (last !== "done") f.feed({ Right: { ratio: OPEN, point: { x: 950, y: 550 } } });
    }
    expect(last).toBe("done");
    expect(game.phase).toBe("done");
    expect(f.events.filter((e) => e === "snap")).toHaveLength(9);
    expect(f.events.slice(-2)).toEqual(["snap", "finish"]);
    expect(f.feed({ Right: { ratio: SHUT, point: { x: 600, y: 350 } } })).toBeNull();
    expect(f.events.filter((e) => e === "finish")).toHaveLength(1);
  });
});

describe("hudText · hintFor · debugText", () => {
  it("hudText 는 경과 시간과 끼운 개수를 보여 준다", () => {
    const game = makeGame();
    expect(hudText(game, 0)).toEqual({ timer: "00:00.00", count: "0 / 9" });
    const p = game.pieces[0];
    put(p, { x: 200, y: 300 });
    game.grab("Right", { x: 200, y: 300 }, 1000);
    game.move("Right", targetCenter(LAYOUT, p.col, p.row), 1500);
    game.release("Right", 1500, "released");
    expect(hudText(game, 13_370)).toEqual({ timer: "00:12.37", count: "1 / 9" });
  });

  it("hintFor: 그림을 받는 중이면 loading, 손이 없으면 none, 시작 전이면 ready", () => {
    const game = makeGame();
    const none: PuzzleInput = { Left: hand(away), Right: hand(away), detectCount: 1 };
    const one: PuzzleInput = { ...none, Left: hand({ ratio: OPEN, point: { x: 1, y: 1 } }) };
    expect(hintFor(game, one, false)).toBe("loading");
    expect(hintFor(game, none, true)).toBe("none");
    expect(hintFor(game, one, true)).toBe("ready");
    game.pieces[0].x = 200;
    game.pieces[0].y = 300;
    game.grab("Left", { x: 200, y: 300 }, 0);
    expect(hintFor(game, one, true)).toBe("playing");
  });

  it("debugText 는 손마다 비율·쥠과 든 조각의 제자리까지 가로,세로 거리/허용 반폭을 보여 준다", () => {
    const game = makeGame();
    const p = game.pieces[4];
    const t = targetCenter(LAYOUT, p.col, p.row);
    put(p, { x: t.x + 40, y: t.y });
    game.grab("Right", { x: t.x + 40, y: t.y }, 0);
    const state = createPuzzleLoopState();
    state.held.Right = true;
    const input: PuzzleInput = { Left: hand(away), Right: hand({ ratio: 0.18, point: { x: t.x + 40, y: t.y } }), detectCount: 1 };
    expect(debugText(game, input, state, "ko")).toBe("왼 — ○ · 오 0.18 ● 40,0/67×50px");
    expect(debugText(game, input, state, "en")).toBe("L — ○ · R 0.18 ● 40,0/67×50px");
  });
});
