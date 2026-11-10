import type { OneEuroParams } from "@/lib/gesture/one-euro";

/**
 * 입자 우주(016)의 모든 수치. 촉감은 여기서 조정한다.
 * 좌표: 은하 중심이 원점, 배율 1 일 때 은하 반지름 1. 카메라는 +z 에서 원점을 본다.
 * 손이 카메라 쪽으로 다가오면 세계 z 가 줄어든다 (화면 안쪽으로 들어간다).
 */
export const universe = {
  galaxy: { arms: 2, twist: 2.6 * Math.PI, armWidth: 0.42, coreFraction: 0.22, thickness: 0.06 },
  tiltDeg: 28,
  camera: { fovDeg: 45, fill: 0.55 },

  shape: { pinchClose: 0.25, pinchOpen: 0.4, holdS: 0.06 },
  depth: { baselineSamples: 6, gain: 1.6, min: -1.2, max: 0.8 },
  hand: {
    filter: { minCutoff: 1.5, beta: 0.05, dCutoff: 1.0 } satisfies OneEuroParams,
    depthFilter: { minCutoff: 1.0, beta: 2.0, dCutoff: 1.0 } satisfies OneEuroParams,
    velocityTauS: 0.05,
    maxAheadS: 0.05,
    lostGraceS: 0.15,
    /** 자리 잇기: 직전 위치에서 이 거리(화면 높이 비율) 안이면 같은 손 */
    matchRadius: 0.35,
    /** 집게가 되면 기준점이 손바닥에서 엄지·검지 중점으로 옮겨 가는 시간 */
    anchorEaseS: 0.1,
  },

  interact: {
    minFistS: 0.25,
    chargeS: 1.5,
    mergeDist: 0.25,
    mergeBreak: 1.5,
    mergedPower: 1.6,
    scaleMin: 0.4,
    scaleMax: 2.5,
    /** 양손 벌리기: 두 손이 각각 이 속도(단위/초) 이상으로 서로 반대 방향이어야 한다 */
    spreadMinSpeed: 0.15,
  },

  vortex: {
    max: 8,
    tauS: 2.5,
    /** 빠른 쓸기: 이 속도 이상으로 spacing 만큼 갈 때마다 하나 */
    sweepSpeed: 1.2,
    spacing: 0.25,
    /** 손목 돌리기: 이 각속도(rad/s) 이상이면 손 위치에 씨앗을 유지 */
    rollRate: 2.0,
    /** 중심에 머무르기: 은하 중심에서 이 거리 안의 편 손 */
    coreRadius: 0.3,
    coreStrength: 0.6,
  },

  quality: { startTier: 1, probeS: 2.5, upBelowMs: 17.5, downAboveMs: 20, downHoldS: 3, stallMs: 250 },

  physics: {
    maxDt: 1 / 30,
    /** 제 궤도: 각속도 = omega / (r + omegaSoft), 안쪽이 빠르다 */
    omega: 0.22,
    omegaSoft: 0.35,
    /** 제자리로 끌리는 힘 = homeK * d / (1 + d / homeSat). 멀리 간 입자일수록 늦게 돌아온다 */
    homeK: 2.2,
    homeSat: 0.6,
    /** 제 궤도 속도에 맞춰지는 감쇠 (1/초) */
    homeDamp: 1.1,
  },

  force: {
    repel: { radius: 0.38, strength: 0.3, deflect: 0.8, drag: 3.0, dragFullSpeed: 1.5 },
    attract: { radius: 0.9, strength: 2.4, soft: 0.07, swirl: 1.4, core: 0.05, damp: 3.0 },
    collapse: { strength: 7.0, soft: 0.1, core: 0.07, coreDamp: 6.0, swirl: 2.0, dampZone: 5.0 },
    merged: { strengthMul: 2.2, coreMul: 1.5, swirlMul: 2.5 },
    burst: { speed: 4.5, radius: 0.6, jitter: 0.35 },
    vortex: { radius: 0.3, strength: 5.0 },
  },

  look: {
    pointPx: 2.2,
    pointJitter: 0.6,
    exposure: 0.55,
    /** 이 속도(제 궤도 대비)에서 완전히 파랑·보라 */
    speedBlue: 1.6,
    /** 중력원 가까이의 금빛 달아오름 */
    hot: { radius: 0.12, gain: 1.4 },
    afterimageDamp: 0.86,
    bloom: { strength: 0.28, radius: 0.5, threshold: 0.9 },
    fog: { near: 0.6, far: 2.4, minBrightness: 0.35 },
    /** 손 위치에 따른 카메라 이동 (세계 단위) */
    parallax: 0.12,
    shadow: { radius: 0.22, dim: 0.35 },
    handGlow: 0.15,
  },
};
