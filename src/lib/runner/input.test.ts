import { describe, expect, it } from "vitest";
import { emptyCardsFrame, type CardsFrame } from "../gesture/cards";
import type { Hand } from "../gesture/two-hand";
import { createInputState, handStatus, readActions } from "./input";

function swipe(cards: CardsFrame, dir: "left" | "right", n = 1): void {
  cards.swipes += n;
  cards.counts[dir === "left" ? "swipeLeft" : "swipeRight"] += n;
  cards.lastSwipe = {
    verdict: "swipe",
    dir,
    peakSpeed: 2,
    accel: 20,
    distance: 0.2,
    durationS: 0.2,
    facingAtPeak: 0.9,
    t: 1,
    hand: "Right",
  };
}

function flip(cards: CardsFrame, method: "palm" | "pinch", facing: number, hand: Hand = "Right"): void {
  cards.flips += 1;
  cards.counts[method === "palm" ? "flipPalm" : "flipPinch"] += 1;
  cards.lastFlip = { method, dir: 1, hand, t: 1 };
  cards[hand].visible = true;
  cards[hand].facing = facing;
}

describe("readActions", () => {
  it("시작 때 카운터가 이미 쌓여 있어도 첫 readActions 는 []", () => {
    const cards = emptyCardsFrame();
    swipe(cards, "left", 7);
    flip(cards, "palm", -0.9);
    const state = createInputState(cards);
    expect(readActions(cards, state)).toEqual([]);
  });

  it("swipes +1, lastSwipe.dir left → move −1 / right → +1", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    swipe(cards, "left");
    expect(readActions(cards, state)).toEqual([{ type: "move", dir: -1 }]);
    expect(readActions(cards, state)).toEqual([]);
    swipe(cards, "right");
    expect(readActions(cards, state)).toEqual([{ type: "move", dir: 1 }]);
  });

  it("swipes 가 한 프레임에 2 늘어도 move 는 하나", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    swipe(cards, "right", 2);
    expect(readActions(cards, state)).toEqual([{ type: "move", dir: 1 }]);
    expect(readActions(cards, state)).toEqual([]);
  });

  it("flipPalm +1, method palm, 그 손 facing −0.6 → open", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    flip(cards, "palm", -0.6, "Left");
    expect(readActions(cards, state)).toEqual([{ type: "open" }]);
    expect(readActions(cards, state)).toEqual([]);
  });

  it("flipPalm +1 인데 facing +0.9(원위치로 돌아온 뒤집기) → 동작 없음", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    flip(cards, "palm", 0.9);
    expect(readActions(cards, state)).toEqual([]);
    // 지나간 뒤집기는 나중에 손등이 보여도 되살아나지 않는다
    cards.Right.facing = -0.9;
    expect(readActions(cards, state)).toEqual([]);
  });

  it("flips 와 counts.flipPinch 만 늘고 lastFlip.method pinch, facing −0.9 → 동작 없음", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    flip(cards, "pinch", -0.9);
    expect(readActions(cards, state)).toEqual([]);
  });

  it("return·slow·short 등 counts 만 늘면 동작 없음", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    cards.counts.return += 1;
    cards.counts.slow += 2;
    cards.counts.short += 1;
    cards.counts.turnAbort += 1;
    cards.seq += 5;
    expect(readActions(cards, state)).toEqual([]);
  });

  it("쓸기와 여는 뒤집기가 같은 프레임이면 둘 다", () => {
    const cards = emptyCardsFrame();
    const state = createInputState(cards);
    swipe(cards, "left");
    flip(cards, "palm", -0.7);
    expect(readActions(cards, state)).toEqual([{ type: "move", dir: -1 }, { type: "open" }]);
  });

  it("카운터가 줄면(초기화) 동작 없이 기준을 다시 맞추고, 그 뒤 +1 은 정상 인식", () => {
    const cards = emptyCardsFrame();
    swipe(cards, "left", 5);
    flip(cards, "palm", -0.9);
    cards.counts.flipPalm = 4;
    const state = createInputState(cards);

    const reset = emptyCardsFrame();
    expect(readActions(reset, state)).toEqual([]);
    swipe(reset, "right");
    expect(readActions(reset, state)).toEqual([{ type: "move", dir: 1 }]);
    flip(reset, "palm", -0.8);
    expect(readActions(reset, state)).toEqual([{ type: "open" }]);
  });
});

describe("handStatus", () => {
  it("손 없음 none / armed·facing 0.9 ready / facing −0.8 back / turning busy", () => {
    const cards = emptyCardsFrame();
    expect(handStatus(cards)).toBe("none");

    cards.Right.visible = true;
    cards.Right.phase = "armed";
    cards.Right.facing = 0.9;
    expect(handStatus(cards)).toBe("ready");

    cards.Right.phase = "idle";
    cards.Right.facing = -0.8;
    expect(handStatus(cards)).toBe("back");

    cards.Right.phase = "turning";
    cards.Right.facing = 0.3;
    expect(handStatus(cards)).toBe("busy");
  });

  it("보이지 않는 손의 상태는 보지 않는다", () => {
    const cards = emptyCardsFrame();
    cards.Left.phase = "armed";
    cards.Left.facing = 0.9;
    expect(handStatus(cards)).toBe("none");
    cards.Right.visible = true;
    cards.Right.facing = -0.8;
    expect(handStatus(cards)).toBe("back");
  });

  it("한 손이 준비됐으면 다른 손이 손등이어도 ready", () => {
    const cards = emptyCardsFrame();
    cards.Left.visible = true;
    cards.Left.facing = -0.8;
    cards.Right.visible = true;
    cards.Right.phase = "armed";
    cards.Right.facing = 0.8;
    expect(handStatus(cards)).toBe("ready");
  });
});
