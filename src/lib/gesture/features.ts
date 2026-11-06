import type { Vec2, Vec3 } from "./types";

/** MediaPipe 손 랜드마크 인덱스 (21개 중 자주 쓰는 것) */
export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  PINKY_MCP: 17,
} as const;

export type CursorAnchor = "indexTip" | "indexMcp" | "pinchMid" | "palmCenter";

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * 엄지 끝~검지 끝 거리를 손바닥 크기(손목~중지 MCP)로 나눈 값.
 * worldLandmarks(미터 단위 3D)를 쓰므로 화면 비율이나 카메라 거리, 손 회전에 덜 민감하다.
 * 대략 0.1~0.2 = 집은 상태, 0.6 이상 = 벌린 상태 (실측해서 튜닝할 것)
 */
export function pinchRatio(world: Vec3[]): number {
  const palm = dist3(world[LM.WRIST], world[LM.MIDDLE_MCP]);
  if (palm === 0) return Number.POSITIVE_INFINITY;
  return dist3(world[LM.THUMB_TIP], world[LM.INDEX_TIP]) / palm;
}

/**
 * 커서 기준점.
 * - indexTip: 직관적이지만 pinch 순간 검지가 움직여서 커서가 튄다
 * - indexMcp: 가장 안정적이지만 "가리키는" 느낌이 약하다
 * - pinchMid: 엄지와 검지 끝의 중점. pinch 할 때 양쪽이 서로 다가오므로 위치가 거의 유지된다
 * - palmCenter: 손목·검지 MCP·새끼 MCP 의 평균. 손가락을 접거나 펴도(주먹, pinch) 거의 움직이지 않는다.
 *   펀치 판정의 palmCenterPx 와 같은 점이다.
 */
export function cursorAnchor(lms: Vec2[], anchor: CursorAnchor): Vec2 {
  switch (anchor) {
    case "indexTip":
      return { x: lms[LM.INDEX_TIP].x, y: lms[LM.INDEX_TIP].y };
    case "indexMcp":
      return { x: lms[LM.INDEX_MCP].x, y: lms[LM.INDEX_MCP].y };
    case "pinchMid":
      return {
        x: (lms[LM.THUMB_TIP].x + lms[LM.INDEX_TIP].x) / 2,
        y: (lms[LM.THUMB_TIP].y + lms[LM.INDEX_TIP].y) / 2,
      };
    case "palmCenter":
      return {
        x: (lms[LM.WRIST].x + lms[LM.INDEX_MCP].x + lms[LM.PINKY_MCP].x) / 3,
        y: (lms[LM.WRIST].y + lms[LM.INDEX_MCP].y + lms[LM.PINKY_MCP].y) / 3,
      };
  }
}
