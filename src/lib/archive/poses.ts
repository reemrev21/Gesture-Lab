import type { Vec2 } from "../gesture/types";
import { defineText } from "../i18n";

/**
 * 아카이브 썸네일·히어로용 2D 손 포즈 (MediaPipe 21개 랜드마크 순서).
 * 오른손 손바닥이 보이는 방향, 100×125 박스 기준 좌표, y 는 아래로 증가.
 */
export type PoseName = "open" | "pinch" | "fist" | "point" | "thumbsUp";

/** MediaPipe HandLandmarker.HAND_CONNECTIONS 와 같은 연결. 런타임에 MediaPipe 를 불러오지 않으려고 따로 둔다. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export const FINGERTIPS = [4, 8, 12, 16, 20] as const;

export const POSE_VIEWBOX = { width: 100, height: 125 } as const;

const p = (x: number, y: number): Vec2 => ({ x, y });

const PALM = { wrist: p(50, 110), index: p(38, 64), middle: p(50, 62), ring: p(61, 64), pinky: p(71, 70) };

const OPEN_FINGERS = {
  index: [p(35, 46), p(33, 34), p(31, 23)],
  middle: [p(50, 42), p(50, 29), p(50, 17)],
  ring: [p(63, 46), p(64, 34), p(65, 24)],
  pinky: [p(75, 56), p(78, 47), p(80, 38)],
};

/** 앞에서 본 주먹: 둘째 마디가 위로 솟고, 손끝은 손바닥 아래쪽으로 말려 들어간다 */
const CURLED_FINGERS = {
  index: [p(36, 51), p(38, 62), p(40, 73)],
  middle: [p(49, 48), p(49, 60), p(50, 72)],
  ring: [p(61, 50), p(60, 61), p(59, 72)],
  pinky: [p(72, 58), p(70, 66), p(67, 74)],
};

const OPEN_THUMB = [p(36, 100), p(26, 88), p(19, 76), p(13, 66)];
const TUCKED_THUMB = [p(38, 100), p(30, 91), p(38, 85), p(49, 84)];

function build(thumb: Vec2[], fingers: typeof OPEN_FINGERS): Vec2[] {
  return [
    PALM.wrist,
    ...thumb,
    PALM.index, ...fingers.index,
    PALM.middle, ...fingers.middle,
    PALM.ring, ...fingers.ring,
    PALM.pinky, ...fingers.pinky,
  ];
}

export const POSES: Record<PoseName, Vec2[]> = {
  open: build(OPEN_THUMB, OPEN_FINGERS),
  pinch: build([p(37, 100), p(30, 88), p(29, 77), p(32, 67)], {
    ...OPEN_FINGERS,
    index: [p(33, 49), p(28, 57), p(31, 66)],
  }),
  fist: build(TUCKED_THUMB, CURLED_FINGERS),
  point: build(TUCKED_THUMB, { ...CURLED_FINGERS, index: OPEN_FINGERS.index }),
  /**
   * 주먹을 옆으로 눕혀 엄지만 위로 세운 모양. 다른 포즈와 달리 손가락이 오른쪽을 향하고,
   * 손가락마다 둘째 마디에서 아래로 꺾여 손바닥 쪽으로 돌아온다. 파비콘(app/icon.tsx)에 쓴다.
   */
  thumbsUp: [
    p(28, 98),
    p(40, 84), p(50, 60), p(52, 42), p(53, 25),
    p(58, 56), p(80, 54), p(82, 63), p(70, 65),
    p(61, 69), p(84, 67), p(86, 76), p(73, 78),
    p(60, 82), p(82, 81), p(84, 89), p(71, 91),
    p(55, 94), p(76, 94), p(77, 101), p(66, 102),
  ],
};

export const POSE_LABEL = defineText<Record<PoseName, string>>({
  ko: { open: "펼친 손", pinch: "집게", fist: "주먹", point: "가리키기", thumbsUp: "엄지 척" },
  en: { open: "Open hand", pinch: "Pinch", fist: "Fist", point: "Point", thumbsUp: "Thumbs up" },
});

export function lerpPose(a: Vec2[], b: Vec2[], k: number): Vec2[] {
  return a.map((pa, i) => ({ x: pa.x + (b[i].x - pa.x) * k, y: pa.y + (b[i].y - pa.y) * k }));
}
