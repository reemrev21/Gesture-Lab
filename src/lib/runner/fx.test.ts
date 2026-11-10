import { describe, expect, it } from "vitest";
import { config } from "../config";
import { bumpOffset } from "./fx";

const { amount, durationS } = config.runner.bump;

describe("bumpOffset", () => {
  it("튕기는 쪽으로 나갔다가 제자리로 돌아온다", () => {
    expect(bumpOffset(0, 1)).toBeCloseTo(0);
    expect(bumpOffset(durationS / 2, 1)).toBeCloseTo(amount);
    expect(bumpOffset(durationS / 2, -1)).toBeCloseTo(-amount);
    expect(bumpOffset(durationS, 1)).toBeCloseTo(0);
  });

  it("시간이 지났거나 음수·NaN 이면 0", () => {
    expect(bumpOffset(durationS + 0.01, 1)).toBe(0);
    expect(bumpOffset(-0.1, 1)).toBe(0);
    expect(bumpOffset(Number.NaN, -1)).toBe(0);
  });
});
