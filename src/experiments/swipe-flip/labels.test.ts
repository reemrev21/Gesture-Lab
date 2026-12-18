import { describe, expect, it } from "vitest";
import { emptyCardsFrame, type CardRecord, type CardsFrame } from "@/lib/gesture/cards";
import { countGroups, handLabel, hintFor, recordLine } from "./labels";

const stroke = (verdict: "swipe" | "return" | "slow" | "gradual" | "diagonal" | "short", dir: "left" | "right" = "left", peakSpeed = 1.84): CardRecord => ({
  kind: "stroke",
  hand: "Right",
  verdict,
  dir,
  peakSpeed,
  accel: 12,
  distance: 0.2,
  durationS: 0.2,
  facingAtPeak: 0.9,
  t: 1,
});

describe("recordLine", () => {
  it("인정된 넘김은 화살표와 최고 속도를 소수 한 자리로", () => {
    expect(recordLine(stroke("swipe", "left"), "ko")).toEqual({ text: "← 넘김 1.8 m/s", accepted: true });
    expect(recordLine(stroke("swipe", "right", 2.06), "ko")).toEqual({ text: "→ 넘김 2.1 m/s", accepted: true });
  });

  it("무시한 쓸기는 이유를 붙이고, 느림만 속도를 붙인다", () => {
    expect(recordLine(stroke("slow", "left", 0.94), "ko")).toEqual({ text: "무시 · 느림 0.9 m/s", accepted: false });
    expect(recordLine(stroke("return"), "ko").text).toBe("무시 · 되돌림");
    expect(recordLine(stroke("gradual"), "ko").text).toBe("무시 · 완만");
    expect(recordLine(stroke("diagonal"), "ko").text).toBe("무시 · 비스듬");
    expect(recordLine(stroke("short"), "ko").text).toBe("무시 · 짧음");
  });

  it("손바닥 뒤집기는 가장 많이 기운 각도를 정수로", () => {
    const flip: CardRecord = { kind: "turn", hand: "Left", verdict: "flip", maxAngle: 112.4, durationS: 0.4, t: 1 };
    expect(recordLine(flip, "ko")).toEqual({ text: "뒤집기 · 손바닥 112°", accepted: true });
    expect(recordLine({ ...flip, verdict: "abort", maxAngle: 71.2 }, "ko")).toEqual({ text: "무시 · 돌다 맒 71°", accepted: false });
    expect(recordLine({ ...flip, verdict: "timeout", maxAngle: 64 }, "ko").text).toBe("무시 · 너무 오래 돌림 64°");
  });

  it("집게 뒤집기와 무시한 집게", () => {
    const pinch: CardRecord = { kind: "pinch", hand: "Right", verdict: "flip", facing: 0.9, t: 1 };
    expect(recordLine(pinch, "ko")).toEqual({ text: "뒤집기 · 집게", accepted: true });
    expect(recordLine({ ...pinch, verdict: "tilted" }, "ko")).toEqual({ text: "무시 · 집게 기울어짐", accepted: false });
    expect(recordLine({ ...pinch, verdict: "turning" }, "ko")).toEqual({ text: "무시 · 돌리는 중 집게", accepted: false });
  });
});

describe("handLabel", () => {
  const hand = (patch: Partial<CardsFrame["Left"]>) => ({ ...emptyCardsFrame().Left, visible: true, ...patch });

  it("놓침 · 돌리는 중 · 쓸기 · 집게 · 편 손 · 주먹 등 순으로 고른다", () => {
    expect(handLabel({ ...emptyCardsFrame().Left }, "ko")).toBe("놓침");
    expect(handLabel(hand({ phase: "turning", open: true }), "ko")).toBe("돌리는 중");
    expect(handLabel(hand({ phase: "swing", open: true }), "ko")).toBe("쓸기");
    expect(handLabel(hand({ pinched: true }), "ko")).toBe("집게");
    expect(handLabel(hand({ open: true, phase: "armed" }), "ko")).toBe("편 손");
    expect(handLabel(hand({ open: false }), "ko")).toBe("주먹 등");
  });
});

describe("hintFor", () => {
  const withHand = (patch: Partial<CardsFrame["Left"]>, other: Partial<CardsFrame> = {}): CardsFrame => {
    const f = emptyCardsFrame();
    return { ...f, ...other, Right: { ...f.Right, visible: true, ...patch } };
  };

  it("같은 손이 가장 먼저, 손이 없으면 그다음", () => {
    expect(hintFor(withHand({ open: true }, { duplicate: true }), "ko")).toBe("두 손이 같은 손으로 잡혔어요");
    expect(hintFor(emptyCardsFrame(), "ko")).toBe("손이 보이지 않아요");
  });

  it("돌리는 중 > 장전 > 편 손 > 편 손 아님", () => {
    expect(hintFor(withHand({ open: true, phase: "turning" }), "ko")).toBe("100° 를 넘기면 뒤집혀요");
    expect(hintFor(withHand({ open: true, phase: "armed" }), "ko")).toBe("그대로 손을 돌리면 카드가 따라 돕니다");
    expect(hintFor(withHand({ open: true }), "ko")).toBe("옆으로 쓸거나 손바닥을 뒤집어 보세요");
    expect(hintFor(withHand({ open: false }), "ko")).toBe("손가락을 모두 펴 보세요");
  });
});

describe("countGroups", () => {
  it("넘김 · 뒤집기 · 무시 세 묶음, 돌다 맒은 그만둠과 시간 초과를 더한다", () => {
    const counts = { ...emptyCardsFrame().counts, swipeLeft: 3, swipeRight: 2, flipPalm: 4, flipPinch: 1, slow: 2, turnAbort: 1, turnTimeout: 2 };
    const groups = countGroups(counts, "ko");
    expect(groups.map((g) => g.title)).toEqual(["넘김", "뒤집기", "무시"]);
    expect(groups[0].items).toEqual([{ label: "←", value: 3 }, { label: "→", value: 2 }]);
    expect(groups[1].items).toEqual([{ label: "손바닥", value: 4 }, { label: "집게", value: 1 }]);
    expect(groups[2].items).toEqual([
      { label: "느림", value: 2 },
      { label: "완만", value: 0 },
      { label: "비스듬", value: 0 },
      { label: "짧음", value: 0 },
      { label: "되돌림", value: 0 },
      { label: "돌다 맒", value: 3 },
      { label: "집게", value: 0 },
    ]);
  });
});

describe("영어", () => {
  it("판정 줄·상태·안내·개수 묶음을 영어로", () => {
    expect(recordLine(stroke("swipe", "left"), "en")).toEqual({ text: "← Swipe 1.8 m/s", accepted: true });
    expect(recordLine(stroke("slow", "left", 0.94), "en").text).toBe("Ignored · Slow 0.9 m/s");
    const turn: CardRecord = { kind: "turn", hand: "Left", verdict: "abort", maxAngle: 71.2, durationS: 0.4, t: 1 };
    expect(recordLine(turn, "en").text).toBe("Ignored · Turn stopped 71°");
    expect(handLabel({ ...emptyCardsFrame().Left }, "en")).toBe("Lost");
    expect(hintFor(emptyCardsFrame(), "en")).toBe("No hands in view");
    expect(countGroups(emptyCardsFrame().counts, "en").map((g) => g.title)).toEqual(["Swipes", "Flips", "Ignored"]);
  });
});
