import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { beforeEach, describe, expect, it } from "vitest";
import { frame, resetFrame } from "./frame";
import { openHand, pointHand } from "./gesture/test-hands";
import type { Size, Vec3 } from "./gesture/types";
import { HandPipeline } from "./pipeline";
import type { DetectionInfo } from "./vision/hand-tracker";

const video: Size = { width: 1280, height: 720 };
const viewport: Size = { width: 1280, height: 720 };

const info = (i: number): DetectionInfo => ({ timestampMs: i * 33, detectMs: 5, frameTimeS: i / 30 });

type TestHand = { world: Vec3[]; handedness: "Left" | "Right"; dx: number; withWorld?: boolean };

/** 합성 손(월드 좌표)들로 인식 결과를 만든다. dx 만큼 정규화 x 를 옮겨 두 손이 겹치지 않게 한다 */
function resultOf(hands: TestHand[]): HandLandmarkerResult {
  const handedness = hands.map((h) => [
    { categoryName: h.handedness, displayName: h.handedness, score: 0.9, index: 0 },
  ]);
  return {
    landmarks: hands.map((h) => h.world.map((w) => ({ x: 0.5 + h.dx - w.x * 2, y: 0.5 - w.y * 2, z: w.z }))),
    worldLandmarks: hands.map((h) => (h.withWorld === false ? undefined : h.world)),
    handedness,
    handednesses: handedness,
  } as unknown as HandLandmarkerResult;
}

function feed(pipe: HandPipeline, hands: TestHand[], n: number, from = 0): number {
  for (let i = from; i < from + n; i++) pipe.update(resultOf(hands), info(i), video, viewport);
  return from + n;
}

describe("HandPipeline: frame.pinches", () => {
  beforeEach(resetFrame);

  it("두 손이 보이면 frame.pinches 의 Left·Right 가 모두 visible 이고 비율이 있다", () => {
    const pipe = new HandPipeline();
    feed(
      pipe,
      [
        { world: openHand(), handedness: "Right", dx: -0.2 },
        { world: pointHand(), handedness: "Left", dx: 0.2 },
      ],
      2,
    );
    expect(frame.pinches.Left.visible).toBe(true);
    expect(frame.pinches.Right.visible).toBe(true);
    expect(frame.pinches.Left.ratio).toEqual(expect.any(Number));
    expect(frame.pinches.Right.ratio).toEqual(expect.any(Number));
    // 거울 반전: 영상 왼쪽(dx -0.2)에 있는 손이 화면 오른쪽에 보인다
    expect(frame.pinches.Right.point.x).toBeGreaterThan(frame.pinches.Left.point.x);
  });

  it("월드 좌표가 없는 손도 집기 지점은 기록한다", () => {
    const pipe = new HandPipeline();
    feed(pipe, [{ world: openHand(), handedness: "Left", dx: 0, withWorld: false }], 1);
    expect(frame.pinches.Left.visible).toBe(true);
  });

  it("손이 사라지면 visible 이 꺼지고 ratio 는 null 이다", () => {
    const pipe = new HandPipeline();
    const next = feed(pipe, [{ world: openHand(), handedness: "Right", dx: 0 }], 2);
    feed(pipe, [], 1, next);
    expect(frame.pinches.Right.visible).toBe(false);
    expect(frame.pinches.Right.ratio).toBeNull();
  });
});
