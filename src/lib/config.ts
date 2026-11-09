import type { CursorAnchor } from "./gesture/features";
import type { OneEuroParams } from "./gesture/one-euro";
import type { PinchOptions } from "./gesture/pinch";
import type { NormRect } from "./gesture/types";
import type { ZoomOptions } from "./gesture/zoom";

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

  /** 손바닥 중심: 주먹·pinch 로 손가락을 움직여도 커서가 튀지 않는다 */
  cursorAnchor: "palmCenter" as CursorAnchor,

  /**
   * 커서 좌표 계산 방식
   * - video: 화면에 보이는 손 위치에 그대로 겹친다. 손과 커서가 같이 움직인다.
   * - zone: activeZone 을 화면 전체로 늘린다. 손을 조금만 움직여도 끝까지 닿지만 가장자리로 갈수록 손과 벌어진다.
   */
  cursorMapping: "video" as "video" | "zone",

  /** 거울 화면 기준 활성 영역 (cursorMapping 이 zone 일 때만). 손이 편하게 닿는 범위를 화면 전체로 늘린다. */
  activeZone: { x0: 0.2, y0: 0.15, x1: 0.8, y1: 0.8 } satisfies NormRect,

  /** 커서 필터 (픽셀 단위) */
  cursorFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,

  /** 집게 잡기/놓기 판정: 닫힘·열림 임계값(히스테리시스), 연속 프레임 수, 손이 사라졌을 때 유지 시간 */
  pinch: { close: 0.25, open: 0.4, frames: 2, graceMs: 300 } satisfies PinchOptions,

  /** 집기 지점(엄지·검지 끝 중점) 필터. 커서와 같은 값으로 시작 */
  pinchFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,

  /** 두 손 확대(007): 배율 범위, 잡는 순간 최소 거리, 깜빡임 창, 가장자리 제외 폭, 기록 상한, 거리 필터(영상 폭 단위) */
  zoom: {
    min: 1,
    max: 4,
    dMin: 0.05,
    flickerMs: 300,
    edgeMargin: 0.1,
    maxRecords: 200,
    // beta 는 cursorFilter 의 픽셀 단위 값(0.007)을 영상 폭 단위로 환산(×1280 ≈ 9). 카메라 앞에서 조정할 값
    distanceFilter: { minCutoff: 1.0, beta: 9, dCutoff: 1.0 },
  } satisfies Omit<ZoomOptions, "pinch">,
};
