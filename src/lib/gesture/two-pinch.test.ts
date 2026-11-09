import { describe, expect, it } from "vitest";
import { config } from "../config";
import { emptyTwoPinch, TwoPinchPoints, type PinchHandInput } from "./two-pinch";

const hand = (handedness: "Left" | "Right", x: number, score = 0.9, ratio = 0.5): PinchHandInput => ({
  handedness,
  score,
  point: { x, y: 300 },
  ratio,
});

describe("TwoPinchPoints", () => {
  it("같은 손이 둘이면 점수 높은 손만 그 자리에 넣고 duplicate 를 알린다", () => {
    const t = new TwoPinchPoints(config.pinchFilter);
    const out = emptyTwoPinch();
    t.update(
      [
        { handedness: "Right", score: 0.6, point: { x: 100, y: 100 }, ratio: 0.5 },
        { handedness: "Right", score: 0.9, point: { x: 500, y: 300 }, ratio: 0.2 },
      ],
      out,
      0,
    );
    expect(out.duplicate).toBe(true);
    expect(out.Right).toMatchObject({ visible: true, point: { x: 500, y: 300 }, ratio: 0.2 });
    expect(out.Left.visible).toBe(false);
    expect(out.Left.ratio).toBeNull();
  });

  it("왼손·오른손이 하나씩이면 둘 다 보이고 duplicate 가 아니다", () => {
    const t = new TwoPinchPoints(config.pinchFilter);
    const out = emptyTwoPinch();
    t.update([hand("Left", 200, 0.9, 0.3), hand("Right", 900, 0.8, 0.7)], out, 0);
    expect(out.duplicate).toBe(false);
    expect(out.Left).toMatchObject({ visible: true, point: { x: 200, y: 300 }, ratio: 0.3 });
    expect(out.Right).toMatchObject({ visible: true, point: { x: 900, y: 300 }, ratio: 0.7 });
  });

  it("손이 사라지면 ratio 는 null, point 는 마지막 값을 유지한다", () => {
    const t = new TwoPinchPoints(config.pinchFilter);
    const out = emptyTwoPinch();
    t.update([hand("Right", 400)], out, 0);
    const last = { ...out.Right.point };
    t.update([], out, 33);
    expect(out.Right.visible).toBe(false);
    expect(out.Right.ratio).toBeNull();
    expect(out.Right.point).toEqual(last);
  });

  it("사라졌다 다시 나타난 손은 새 위치에서 바로 시작한다", () => {
    const t = new TwoPinchPoints(config.pinchFilter);
    const out = emptyTwoPinch();
    t.update([hand("Right", 100)], out, 0);
    t.update([hand("Right", 100)], out, 33);
    t.update([], out, 66);
    t.update([hand("Right", 900)], out, 99);
    expect(out.Right.point.x).toBe(900);
  });

  it("보이는 손의 위치는 필터를 거친다 (한 프레임에 끝까지 튀지 않는다)", () => {
    const t = new TwoPinchPoints(config.pinchFilter);
    const out = emptyTwoPinch();
    t.update([hand("Right", 100)], out, 0);
    t.update([hand("Right", 900)], out, 33);
    expect(out.Right.point.x).toBeGreaterThan(100);
    expect(out.Right.point.x).toBeLessThan(900);
  });
});
