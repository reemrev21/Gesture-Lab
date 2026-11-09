import { describe, expect, it } from "vitest";
import type { Curls } from "@/lib/gesture/point";
import { assignSlots, type HandInput } from "./hands";
import { BladeTracker } from "./tracker";

const POINT: Curls = { index: 0, middle: 1, ring: 1, pinky: 1 };
const input = (handedness: "Left" | "Right", x: number, score = 0.9): HandInput => ({
  handedness,
  score,
  tip: { x, y: 300 },
  curls: POINT,
});

describe("assignSlots (two-pen 과 같은 규칙)", () => {
  it("한 손만 보이면 직전 자리를 이어 간다", () => {
    const { picked } = assignSlots([input("Left", 0)], "Right");
    expect(picked.Right?.tip.x).toBe(0);
    expect(picked.Left).toBeNull();
  });

  it("같은 라벨이 둘이면 점수 높은 쪽 + duplicate", () => {
    const r = assignSlots([input("Right", 1, 0.5), input("Right", 2, 0.8)], null);
    expect(r.duplicate).toBe(true);
    expect(r.picked.Right?.tip.x).toBe(2);
  });
});

describe("BladeTracker", () => {
  it("검지를 편 손이 빠르게 그으면 그 손에 베는 선분이 생긴다", () => {
    const t = new BladeTracker();
    const SHORT = 720;
    let tS = 0;
    let last = t.update([input("Right", 100)], tS, 0, SHORT);
    for (let i = 1; i <= 4; i++) last = t.update([input("Right", 100 + i * 2)], (tS += 1 / 30), tS * 1000, SHORT);
    expect(last.Right.cutting).toBe(true);
    expect(last.Right.segment).toBeNull();
    // 한 프레임에 짧은 변의 0.1 (= 속도 3)
    last = t.update([input("Right", 108 + 72)], (tS += 1 / 30), tS * 1000, SHORT);
    expect(last.Right).toMatchObject({ swinging: true, started: true, cutting: true });
    expect(last.Right.segment).not.toBeNull();
    expect(last.Left.visible).toBe(false);
  });
});
