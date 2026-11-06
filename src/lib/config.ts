import type { CursorAnchor } from "./gesture/features";
import type { OneEuroParams } from "./gesture/one-euro";
import type { NormRect } from "./gesture/types";

export const config = {
  camera: { width: 1280, height: 720, frameRate: 30 },

  tracker: {
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  },

  /** 커서를 움직이는 손. 이 손이 없으면 처음 감지된 손을 쓴다. */
  primaryHand: "Right" as "Left" | "Right",

  cursorAnchor: "pinchMid" as CursorAnchor,

  /** 거울 화면 기준 활성 영역. 손이 편하게 닿는 범위를 화면 전체로 늘린다. */
  activeZone: { x0: 0.2, y0: 0.15, x1: 0.8, y1: 0.8 } satisfies NormRect,

  /** 커서 필터 (픽셀 단위) */
  cursorFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,

  /** 디버그 표시용 pinch 임계값 미리보기. 상태 머신은 아직 없음 (Day 4–5 작업). */
  pinchPreviewThreshold: 0.25,
};
