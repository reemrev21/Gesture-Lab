import type { Size, Vec2, Vec3 } from "./types";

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
 * 엄지 끝~검지 끝 거리를 손바닥 크기(손목~중지 MCP)로 나눈 값. worldLandmarks(미터 단위 3D) 판.
 *
 * 파이프라인은 더 이상 이 값을 쓰지 않는다 (`pinchRatio2D` 참고). 손끝이 맞닿아도 랜드마크는 손가락 살 가운데라
 * 두께만큼(1.5~2cm, 비율 0.17~0.22) 거리가 남고, world 좌표의 z 추정이 흔들려 잡기 경계(0.25)를 자주 넘겼다.
 */
export function pinchRatio(world: Vec3[]): number {
  const palm = dist3(world[LM.WRIST], world[LM.MIDDLE_MCP]);
  if (palm === 0) return Number.POSITIVE_INFINITY;
  return dist3(world[LM.THUMB_TIP], world[LM.INDEX_TIP]) / palm;
}

/**
 * 영상에 보이는 엄지 끝~검지 끝 거리(픽셀)를 손바닥 크기(픽셀)로 나눈 값. 파이프라인이 쓰는 집게 비율.
 *
 * 맞닿은 두 손끝은 어느 방향에서 봐도 영상에서 거의 한 점이라 집음(0~0.2)과 벌림(0.6 이상)이 뚜렷이 갈린다.
 * 정규화 좌표는 가로·세로 축의 픽셀 크기가 달라 video 로 픽셀로 바꿔 잰다.
 * 손바닥 크기는 길이(손목~중지 MCP)와 폭(검지 MCP~새끼 MCP) 중 긴 쪽: 손끝이 카메라를 향하거나 손이 옆으로 서서
 * 한쪽이 짧아 보여도 비율이 덜 부푼다.
 */
export function pinchRatio2D(lms: Vec2[], video: Size): number {
  const px = (a: Vec2, b: Vec2) => Math.hypot((a.x - b.x) * video.width, (a.y - b.y) * video.height);
  const palm = Math.max(px(lms[LM.WRIST], lms[LM.MIDDLE_MCP]), px(lms[LM.INDEX_MCP], lms[LM.PINKY_MCP]));
  if (palm === 0) return Number.POSITIVE_INFINITY;
  return px(lms[LM.THUMB_TIP], lms[LM.INDEX_TIP]) / palm;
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
