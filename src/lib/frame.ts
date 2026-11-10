import type { Landmark, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { PinchReleaseReason } from "./gesture/pinch";
import type { FistAnalysis, PunchEvent, PunchRejection } from "./gesture/punch";
import type { Size, Vec2 } from "./gesture/types";
import { emptyHandMeasure, type HandMeasure } from "./gesture/two-hand";
import { emptyTwoPen, type TwoPenFrame } from "./gesture/two-pen";
import { emptyTwoPinch, type TwoPinchFrame } from "./gesture/two-pinch";
import { emptyZoomFrame, type ZoomFrame } from "./gesture/zoom";
import { emptyCardsFrame, type CardsFrame } from "./gesture/cards";

/**
 * 매 프레임 바뀌는 손 추적 데이터 (transient state).
 *
 * React state 에 넣으면 30fps 로 리렌더가 일어나므로 일반 객체를 직접 변경한다.
 * 읽는 쪽: R3F useFrame, 디버그 캔버스 rAF, HUD(주기적 폴링).
 */
export interface HandSample {
  landmarks: NormalizedLandmark[];
  world: Landmark[];
  /** 피사체(사용자) 기준 손. 반전 안 된 영상을 넣으므로 실제 손과 일치한다. */
  handedness: "Left" | "Right";
  score: number;
}

/** 집게 상태. 집기 지점은 손바닥 중심 커서와 별개로 엄지·검지 끝 중점을 쓴다 */
export interface PinchState {
  /** 주 사용 손이 있어 집기 지점이 유효한지 */
  visible: boolean;
  /** 엄지 끝·검지 끝 중점, 뷰포트 픽셀, One Euro 필터 후. 손이 사라져도 마지막 값을 유지 */
  point: Vec2;
  held: boolean;
  /** 잡기 전이 누적 횟수. 읽는 쪽은 지난 값과 비교해 "방금 잡았다"를 안다 */
  grabs: number;
  /** 놓기 전이 누적 횟수 */
  releases: number;
  lastRelease: PinchReleaseReason | null;
}

export interface FrameState {
  hands: HandSample[];
  /** 커서를 움직이는 손의 hands 인덱스, 없으면 -1 */
  primaryIndex: number;
  cursor: {
    visible: boolean;
    /** 뷰포트 픽셀 좌표, 필터 전 */
    raw: Vec2;
    /** 뷰포트 픽셀 좌표, One Euro 필터 후 */
    filtered: Vec2;
  };
  /** 주 사용 손의 집게 비율: 영상에 보이는 엄지 끝·검지 끝 거리 / 손바닥 크기 (features.pinchRatio2D). 손이 없으면 null */
  pinchRatio: number | null;
  pinch: PinchState;
  /** 주 사용 손이 주먹인지 */
  fist: boolean;
  /** 주 사용 손의 주먹 점수 0~1 (평활화) */
  fistScore: number;
  /** 주 사용 손의 손가락별 접힘·엄지 분석 (튜닝용) */
  fistAnalysis: FistAnalysis | null;
  /** 주 사용 손의 현재 속도 (m/s, 평활화) */
  speed: number;
  /** 펀치 스윙 중인지 */
  swinging: boolean;
  /** 가장 최근에 펀치로 치지 않은 스윙 (튜닝용) */
  lastRejection: PunchRejection | null;
  /** 마지막으로 확정된 펀치 */
  lastPunch: PunchEvent | null;
  /** 왼손·오른손을 따로 잰 주먹·속도·화면 위치 (양손 측정기) */
  byHand: { Left: HandMeasure; Right: HandMeasure; duplicate: boolean };
  /** 두 손 확대 (007) */
  zoom: ZoomFrame;
  /** 허공 그림판 펜 (008). 왼손·오른손을 따로 잰다 */
  pens: TwoPenFrame;
  /** 쓸기와 뒤집기 (006). 왼손·오른손을 따로 잰 쓸기·뒤집기와 판정 기록 */
  cards: CardsFrame;
  /** 왼손·오른손 집기 지점과 집게 비율 (명화 퍼즐) */
  pinches: TwoPinchFrame;
  videoSize: Size;
  timestampMs: number;
  /** 최근 인식 1회에 걸린 시간 */
  detectMs: number;
  /** 누적 인식 횟수 (HUD 에서 fps 계산용) */
  detectCount: number;
  /** 누적 인식 시간 (HUD 에서 구간 평균 계산용) */
  detectMsTotal: number;
  /** 최근 인식 프레임의 촬영 시각(초, DetectionInfo.frameTimeS). 속도는 처리 시각이 아니라 이것으로 잰다 (012) */
  frameTimeS: number;
}

export const frame: FrameState = createInitialFrame();

export function resetFrame(): void {
  Object.assign(frame, createInitialFrame());
}

function createInitialFrame(): FrameState {
  return {
    hands: [],
    primaryIndex: -1,
    cursor: { visible: false, raw: { x: 0, y: 0 }, filtered: { x: 0, y: 0 } },
    pinchRatio: null,
    pinch: { visible: false, point: { x: 0, y: 0 }, held: false, grabs: 0, releases: 0, lastRelease: null },
    fist: false,
    fistScore: 0,
    fistAnalysis: null,
    speed: 0,
    lastRejection: null,
    swinging: false,
    lastPunch: null,
    byHand: { Left: emptyHandMeasure(), Right: emptyHandMeasure(), duplicate: false },
    zoom: emptyZoomFrame(),
    pens: emptyTwoPen(),
    cards: emptyCardsFrame(),
    pinches: emptyTwoPinch(),
    videoSize: { width: 0, height: 0 },
    timestampMs: 0,
    detectMs: 0,
    detectCount: 0,
    detectMsTotal: 0,
    frameTimeS: 0,
  };
}
