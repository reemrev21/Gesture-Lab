import { describe, expect, it } from "vitest";
import { POSES } from "@/lib/archive/poses";
import { DECK, SWIPE_STEP, consumeCounter, faceOf, frontAngle, stepIndex } from "./deck";

describe("deck", () => {
  it("deck has 6 to 8 cards with known poses", () => {
    expect(DECK.length).toBeGreaterThanOrEqual(6);
    expect(DECK.length).toBeLessThanOrEqual(8);
    for (const card of DECK) {
      expect(Object.keys(POSES)).toContain(card.glyph.pose);
      expect(card.title.length).toBeGreaterThan(0);
      expect(card.back.length).toBeGreaterThan(0);
    }
    expect(new Set(DECK.map((c) => c.title)).size).toBe(DECK.length);
  });

  it("stepIndex wraps both ways", () => {
    expect(stepIndex(7, 8, 1)).toBe(0);
    expect(stepIndex(0, 8, -1)).toBe(7);
    expect(stepIndex(3, 8, 2)).toBe(5);
  });

  it("left swipe goes to the next card", () => {
    expect(SWIPE_STEP.left).toBe(1);
    expect(SWIPE_STEP.right).toBe(-1);
  });

  it("frontAngle snaps to the nearest full turn", () => {
    expect(frontAngle(0)).toBe(0);
    expect(frontAngle(180)).toBe(360);
    expect(frontAngle(-180)).toBe(-360);
    expect(frontAngle(540)).toBe(720);
    expect(frontAngle(170)).toBe(0);
    expect(frontAngle(-170)).toBe(0);
  });

  it("faceOf reads the shown side", () => {
    expect(faceOf(0, "ko")).toBe("앞면");
    expect(faceOf(180, "ko")).toBe("뒷면");
    expect(faceOf(-180, "ko")).toBe("뒷면");
    expect(faceOf(360, "ko")).toBe("앞면");
    expect(faceOf(-540, "ko")).toBe("뒷면");
  });

  it("counter going down resyncs without firing", () => {
    expect(consumeCounter(5, 0)).toEqual({ fire: 0, seen: 0 });
    expect(consumeCounter(0, 2)).toEqual({ fire: 2, seen: 2 });
    expect(consumeCounter(2, 2)).toEqual({ fire: 0, seen: 2 });
  });
});
