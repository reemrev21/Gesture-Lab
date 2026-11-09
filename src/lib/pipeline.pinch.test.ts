import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { beforeEach, describe, expect, it } from "vitest";
import { frame, resetFrame } from "./frame";
import { LM } from "./gesture/features";
import { openHand } from "./gesture/test-hands";
import type { Size, Vec2, Vec3 } from "./gesture/types";
import { HandPipeline } from "./pipeline";
import type { DetectionInfo } from "./vision/hand-tracker";

const video: Size = { width: 1280, height: 720 };
const viewport: Size = { width: 1280, height: 720 };

const info = (i: number): DetectionInfo => ({ timestampMs: i * 33, detectMs: 5, frameTimeS: i / 30 });

/** 손바닥이 카메라를 보는 2D 손. 손바닥 길이 144px, 폭 128px. 손끝 위치만 바꿔 쓴다 */
function screenHand(thumbTip: Vec2, indexTip: Vec2): Vec2[] {
  const pts: Vec2[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  pts[LM.WRIST] = { x: 0.5, y: 0.8 };
  pts[LM.MIDDLE_MCP] = { x: 0.5, y: 0.6 };
  pts[LM.INDEX_MCP] = { x: 0.45, y: 0.6 };
  pts[LM.PINKY_MCP] = { x: 0.55, y: 0.6 };
  pts[LM.THUMB_TIP] = thumbTip;
  pts[LM.INDEX_TIP] = indexTip;
  return pts;
}

/** world 좌표에서 엄지 끝과 검지 끝이 한 점인 손 (world 비율 0) */
function worldTouching(): Vec3[] {
  const pts: Vec3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  pts[LM.MIDDLE_MCP] = { x: 0, y: 0.09, z: 0 };
  pts[LM.THUMB_TIP] = { x: 0.02, y: 0.15, z: 0 };
  pts[LM.INDEX_TIP] = { x: 0.02, y: 0.15, z: 0 };
  return pts;
}

function resultOf(landmarks: Vec2[], world: Vec3[]): HandLandmarkerResult {
  const handedness = [[{ categoryName: "Right", displayName: "Right", score: 0.9, index: 0 }]];
  return {
    landmarks: [landmarks.map((p) => ({ ...p, z: 0 }))],
    worldLandmarks: [world],
    handedness,
    handednesses: handedness,
  } as unknown as HandLandmarkerResult;
}

function feed(pipe: HandPipeline, landmarks: Vec2[], world: Vec3[], n: number): void {
  for (let i = 0; i < n; i++) pipe.update(resultOf(landmarks, world), info(i), video, viewport);
}

describe("HandPipeline: 집게 비율은 영상 2D 기준", () => {
  beforeEach(resetFrame);

  it("영상에서 겹친 엄지·검지 끝은 world 거리가 멀어도 집게로 잡는다", () => {
    const touching = screenHand({ x: 0.4, y: 0.4 }, { x: 0.4, y: 0.4 });
    feed(new HandPipeline(), touching, openHand(), 2);
    expect(frame.pinchRatio).toBe(0);
    expect(frame.pinch.held).toBe(true);
  });

  it("영상에서 벌어진 손끝은 world 거리가 0이어도 잡지 않는다", () => {
    // 손끝 간격 256px / 손바닥 길이 144px
    const apart = screenHand({ x: 0.3, y: 0.4 }, { x: 0.5, y: 0.4 });
    feed(new HandPipeline(), apart, worldTouching(), 3);
    expect(frame.pinchRatio).toBeCloseTo(256 / 144);
    expect(frame.pinch.held).toBe(false);
  });
});
