import { defineText } from "../i18n";

/**
 * 제스처 탁구 상수. 좌표계: 미터, y 위, 바닥 y=0, 탁구대 윗면 y=0.76.
 * x 는 플레이어 화면 오른쪽이 +, z 는 플레이어 쪽이 + (플레이어 끝선 +1.37, 네트 0, 상대 끝선 −1.37).
 */
export const TT = {
  table: { length: 2.74, width: 1.525, top: 0.76, halfL: 1.37, halfW: 0.7625 },
  net: { height: 0.1525 },
  ball: { r: 0.02, m: 0.0027 },
  /** kDrag: ½ρC_dA/m (1/m), kMagnus: (w × v) 계수, spinDecay: 1/s */
  air: { g: 9.81, kDrag: 0.14, kMagnus: 0.0035, spinDecay: 0.4 },
  bounce: { e: 0.89, mu: 0.25 },
  dt: 1 / 240,
  camera: { pos: [0, 1.4, 1.97] as const, lookAt: [0, 0.76, -0.6] as const, fov: 50 },
} as const;

export const INPUT = {
  /** 거울 영상 정규화 좌표에서 손이 편하게 닿는 영역 */
  zone: { x0: 0.15, x1: 0.85, y0: 0.15, y1: 0.85 },
  /** 타격면(플레이어 끝선 위) 라켓 범위 */
  plane: { xMin: -0.9, xMax: 0.9, yMin: 0.76, yMax: 1.36 },
  /** 라켓 위치 One Euro (미터) */
  filter: { minCutoff: 1.0, beta: 0.5, dCutoff: 1.0 },
  /** 스윙: 짧은 변/초 */
  swing: { enter: 1.0, exit: 0.5, maxGapS: 0.25, jumpFrac: 0.4, avgFrames: 3, speedMax: 4.0 },
  /**
   * 라켓 손 고르기. handoffS: 라켓 손이 이만큼 계속 안 보이면 보이는 다른 손에게 넘긴다.
   * 라켓 손을 freshS 안에 봤으면 라벨보다 위치를 믿어, 직전 자리에서 followDist(정규화 영상) 안의 가장 가까운 손을 잇는다
   */
  hands: { handoffS: 0.3, freshS: 0.15, followDist: 0.2 },
  spinAngleDeg: 30,
} as const;

export const HIT = {
  radius: 0.25,
  approach: 0.25,
  slow: 0.35,
  graceS: 0.12,
  serveZ: 1.5,
  tossRise: 0.3,
  tossY: 0.91,
} as const;

export const SHOT = {
  playerSpeed: [4, 14] as const,
  serveSpeed: [3, 7] as const,
  spinMax: 180,
  driveSpin: 30,
  sideSpinRally: 0.25,
  blockSpeedK: 0.5,
  blockSpinReturn: 0.5,
} as const;

export type Difficulty = "easy" | "normal" | "hard";

export interface DiffSpec {
  oppSpeed: readonly [number, number];
  reactionS: number;
  moveSpeed: number;
  reach: number;
  baseErr: number;
  kSpeed: number;
  kSpin: number;
  kMove: number;
  spinMax: number;
  cornerBias: number;
}

export const DIFF: Record<Difficulty, DiffSpec> = {
  easy: { oppSpeed: [5, 7], reactionS: 0.35, moveSpeed: 1.2, reach: 0.3, baseErr: 0.08, kSpeed: 0.02, kSpin: 0.15, kMove: 0.1, spinMax: 60, cornerBias: 0.2 },
  normal: { oppSpeed: [6, 9], reactionS: 0.25, moveSpeed: 1.8, reach: 0.3, baseErr: 0.05, kSpeed: 0.02, kSpin: 0.2, kMove: 0.08, spinMax: 120, cornerBias: 0.5 },
  hard: { oppSpeed: [8, 12], reactionS: 0.15, moveSpeed: 2.6, reach: 0.32, baseErr: 0.03, kSpeed: 0.015, kSpin: 0.2, kMove: 0.05, spinMax: 200, cornerBias: 0.8 },
};

export const DIFF_LABEL = defineText<Record<Difficulty, string>>({
  ko: { easy: "쉬움", normal: "보통", hard: "어려움" },
  en: { easy: "Easy", normal: "Normal", hard: "Hard" },
});

export const POINT_PAUSE_S = 1.2;
export const OPP_SERVE_DELAY_S = 1.0;

/** 상대 공(리턴·서브)이 플레이어 타격면을 지나는 가로 한계(미터, 가운데 ±). 손을 덜 크게 움직여도 받게 */
export const OPP_MAX_CROSS_X = 0.3;
