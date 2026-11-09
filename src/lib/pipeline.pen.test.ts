import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { beforeEach, describe, expect, it } from "vitest";
import { config } from "./config";
import { frame, resetFrame } from "./frame";
import { fistHand, pointHand } from "./gesture/test-hands";
import type { Size, Vec3 } from "./gesture/types";
import { HandPipeline } from "./pipeline";
import type { DetectionInfo } from "./vision/hand-tracker";

const video: Size = { width: 1280, height: 720 };
const viewport: Size = { width: 1280, height: 720 };

const info = (i: number): DetectionInfo => ({ timestampMs: i * 33, detectMs: 5, frameTimeS: i / 30 });

type TestHand = { world: Vec3[]; handedness: "Left" | "Right" };

/** 합성 손(월드 좌표)들로 인식 결과를 만든다. 정규화 좌표는 화면 가운데 근처에 놓는다 */
function resultOf(hands: TestHand[]): HandLandmarkerResult {
  const handedness = hands.map((h) => [
    { categoryName: h.handedness, displayName: h.handedness, score: 0.9, index: 0 },
  ]);
  return {
    landmarks: hands.map((h) => h.world.map((w) => ({ x: 0.5 - w.x * 2, y: 0.5 - w.y * 2, z: w.z }))),
    worldLandmarks: hands.map((h) => h.world),
    handedness,
    handednesses: handedness,
  } as unknown as HandLandmarkerResult;
}

/** 같은 손들을 n 프레임 넣는다. 다음 프레임 번호를 돌려준다 */
function feed(pipe: HandPipeline, hands: TestHand[], n: number, from = 0): number {
  for (let i = from; i < from + n; i++) pipe.update(resultOf(hands), info(i), video, viewport);
  return from + n;
}

const right = (world: Vec3[]): TestHand => ({ world, handedness: "Right" });
const left = (world: Vec3[]): TestHand => ({ world, handedness: "Left" });

describe("HandPipeline: frame.pens", () => {
  beforeEach(resetFrame);

  it("검지만 편 손을 세 프레임 보면 pen 이 가리키기 상태가 된다", () => {
    const pipe = new HandPipeline();
    feed(pipe, [right(pointHand())], 3);
    expect(frame.pens.Right.visible).toBe(true);
    expect(frame.pens.Right.pointing).toBe(true);
    expect(frame.pens.Right.depth).toBeGreaterThan(0.2);
    expect(frame.pens.Right.depth).toBeLessThan(2);
    expect(frame.pens.Right.point.x).toBeGreaterThan(0);
    expect(frame.pens.Right.point.x).toBeLessThan(1280);
  });

  it("주먹은 가리키기가 아니다", () => {
    const pipe = new HandPipeline();
    feed(pipe, [right(fistHand())], 3);
    expect(frame.pens.Right.visible).toBe(true);
    expect(frame.pens.Right.pointing).toBe(false);
  });

  it("손이 없으면 pen 이 보이지 않고 가리키기도 꺼진다", () => {
    const pipe = new HandPipeline();
    const next = feed(pipe, [right(pointHand())], 3);
    expect(frame.pens.Right.pointing).toBe(true);
    const before = { ...frame.pens.Right.point };
    feed(pipe, [], 1, next);
    expect(frame.pens.Right.visible).toBe(false);
    expect(frame.pens.Right.pointing).toBe(false);
    expect(frame.pens.Right.depth).toBe(0);
    // 위치는 마지막 값을 남긴다
    expect(frame.pens.Right.point).toEqual(before);
  });

  it("커서·집게 상태는 그대로 돈다", () => {
    const pipe = new HandPipeline();
    feed(pipe, [right(pointHand())], 3);
    expect(frame.cursor.visible).toBe(true);
    expect(frame.pinch.visible).toBe(true);
  });

  it("왼손도 따로 잡힌다", () => {
    const pipe = new HandPipeline();
    feed(pipe, [left(pointHand()), right(fistHand())], 3);
    expect(frame.pens.Left.pointing).toBe(true);
    expect(frame.pens.Right.pointing).toBe(false);
    expect(frame.pens.duplicate).toBe(false);
  });

  it("손이 없으면 두 자리 다 꺼진다", () => {
    const pipe = new HandPipeline();
    const next = feed(pipe, [right(pointHand())], 3);
    feed(pipe, [], 1, next);
    expect(frame.pens.Right.visible).toBe(false);
    expect(frame.pens.Left.visible).toBe(false);
  });

  it("꼬리 자르기 길이는 가리키기 OFF 유지 시간보다 넉넉히 길다", () => {
    // exitHoldS 동안의 점 + 히스테리시스 미끄러짐(약 1.5 프레임, 0.05 s)이 모두 꼬리다
    expect(config.pen.tailDropS).toBeGreaterThanOrEqual(config.point.exitHoldS + 0.05);
  });
});
