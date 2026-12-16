import type { CursorAnchor } from "./gesture/features";
import type { OneEuroParams } from "./gesture/one-euro";
import type { PinchOptions } from "./gesture/pinch";
import type { PointOptions } from "./gesture/point";
import type { PokeOptions } from "./gesture/poke";
import type { ElevationOptions, TouchOptions } from "./sculpt/hands";
import type { NormRect } from "./gesture/types";
import type { ZoomOptions } from "./gesture/zoom";
import type { CardsOptions } from "./gesture/cards";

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

  /**
   * 커서 기준점 기본값. 실험이 defaults.cursorAnchor 로 따로 정하지 않으면 이 값을 쓴다.
   * 손바닥 중심은 주먹·pinch 로 손가락을 움직여도 커서가 튀지 않는다.
   */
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

  /** 가리키기(008): 켜짐·꺼짐 점수(히스테리시스), 유지 시간, 끊김 간격 */
  point: { enter: 0.6, exit: 0.4, enterHoldS: 0.05, exitHoldS: 0.08, maxGapS: 0.25 } satisfies PointOptions,

  /** 찌르기(008): 깊이 변화·시간·손끝 이동 한도, 쿨다운, 가리키기 유예, 깊이 평활화 */
  poke: {
    minDepthDrop: 0.04,
    maxDurationS: 0.4,
    returnRatio: 0.5,
    driftPalmRatio: 0.6,
    minDriftPx: 30,
    cooldownS: 0.3,
    pointingGraceS: 0.15,
    depthSmoothing: 0.5,
    maxGapS: 0.25,
  } satisfies PokeOptions,

  /** 펜 끝(검지 끝) 필터 (008). 커서와 같은 값으로 시작 */
  penFilter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,

  /**
   * 펜 끝 후처리(008). tailDropS 는 선이 끝날 때 떼어 내는 꼬리 길이(초) — 주먹을 쥐는 동안 찍힌 점을 지운다.
   * point.exitHoldS(가리키기 OFF 유지 시간) 동안 찍힌 점이 전부 꼬리이고 그 앞 히스테리시스 구간(1~2 프레임)도 손가락이 접히는 중이므로
   * 항상 exitHoldS + 0.05 이상이어야 한다 (pipeline.pen.test.ts 가 고정). stripMarginPx 는 손끝이 이만큼 팔레트 띠 가까이 오면 띠 안으로 치는 여유(px)
   * jumpFrac 는 한 검출 사이에 손끝이 뷰포트 짧은 변의 이 비율보다 멀리 튀면 자리가 다른 손으로 넘어간 것으로 보고 선을 끊는 기준.
   * dwellS 는 검지를 편 손끝이 팔레트 한 칸 위에 이만큼(초) 머물면 고르는 시간, clearDwellS 는 모두 지우기 칸만 더 길게 (실수로 지우지 않게)
   */
  pen: { tailDropS: 0.15, stripMarginPx: 24, jumpFrac: 0.4, dwellS: 0.5, clearDwellS: 1.2 },

  /**
   * 허공 조각실(011). touch: 손바닥 중심에서 점토 표면까지의 여유·최소 굵기·두 손 높이 차 한도(월드 단위, 1 = 10cm).
   * pressRate 는 손 간격 쪽으로 점토가 따라가는 속도(1/s), wheelSpeed 는 물레 회전(rad/s),
   * elevation 은 한 손 손목 기울기 → 카메라 고도(도), cameraRate 는 카메라가 목표 고도로 가는 속도(1/s)
   */
  sculpt: {
    touch: { inset: 0.12, minRadius: 0.08, maxLevel: 0.7 } satisfies TouchOptions,
    /** 손 간격 굵기가 지금 점토 굵기에서 이보다 멀면 닿지 않은 것으로 본다 (멀리서 손을 넣어도 부풀지 않게) */
    reach: 0.6,
    pressRate: 10,
    wheelSpeed: 0.9,
    elevation: { rollMax: Math.PI / 2.2, min: 10, max: 65 } satisfies ElevationOptions,
    cameraRate: 5,
    /** 꼭대기에서 이만큼 위까지 감싼 손은 끌어올리기로 본다 */
    liftRange: 0.8,
    /** 손을 뗐을 때 카메라가 점토 키에 맞춰 물러나는 속도(1/s) */
    reframeRate: 1.5,
  },

  /** 쓸기와 뒤집기(006). 값의 근거는 docs/superpowers/specs/2026-11-09-swipe-flip-design.md 5절 */
  cards: {
    /** 편 손: 점수(1 − 가장 접힌 손가락) 히스테리시스와 유지 시간. enter 를 올리면 손가락을 더 곧게 펴야 한다 */
    open: { enter: 0.6, exit: 0.4, enterHoldS: 0.05, exitHoldS: 0.08, maxGapS: 0.25 },
    /**
     * 쓸기: startSpeed 를 넘으면 스트로크 시작, minPeakSpeed·minAccel 을 못 넘으면 느림·완만으로 무시.
     * horizontalRatio 를 올리면 비스듬한 쓸기를 더 많이 버리고, returnWindowS 를 늘리면 되돌림으로 보는 시간이 길어진다
     */
    swipe: {
      minFacing: 0.7,
      startSpeed: 0.8,
      endRatio: 0.4,
      minPeakSpeed: 1.2,
      minAccel: 8,
      horizontalRatio: 1.5,
      minDistance: 0.12,
      maxDurationS: 0.7,
      returnWindowS: 0.8,
      cooldownS: 0.3,
      maxSpeed: 8,
      smoothing: 0.6,
      maxGapS: 0.15,
    },
    /** 손바닥 돌리기: armFacing ≈ 32° 안에서 장전, startFacing ≈ 45° 에서 시작, −commitFacing ≈ 100° 에서 뒤집기 확정 */
    turn: {
      armFacing: 0.85,
      armHoldS: 0.1,
      startFacing: 0.7,
      commitFacing: 0.17,
      timeoutS: 2.0,
      facingSmoothing: 0.5,
      lostGraceS: 0.2,
    },
    /** 집게 뒤집기: 손바닥이 이보다 기울면(≈ 60°) 엄지·검지가 겹쳐 보인 것으로 보고 무시 */
    pinchFlip: { minFacing: 0.5 },
    maxRecords: 200,
  } satisfies Omit<CardsOptions, "pinch">,

  /** 허공 미술관: 집게 끌기·두 손 줌·탭. 시작값이며 화면의 조절판(T)에서 바꿀 수 있다 */
  gallery: {
    /**
     * 집게는 콩 옮기기 값에서 왔지만 손 놓침 유지만 800 → 300ms. 미술관에서 잡은 손이 사라지는 가장 흔한 경우는
     * 두 손 줌 뒤 한 손을 내리는 것이라, 길면 내린 손의 점선 커서가 그만큼 남는다. 깜빡임 유예로는 300ms(공용 pinch 와 같음)면 된다
     */
    pinch: { close: 0.35, open: 0.55, frames: 2, releaseFrames: 3, graceMs: 300 } satisfies PinchOptions,
    filter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,
    /** 탭: 이 시간(ms) 안에 놓고, 손바닥 크기 × tapSlop 보다 덜 움직여야 한다 */
    tapMaxMs: 350,
    tapSlop: 0.25,
    panGain: 1,
    zoomGain: 1,
    /** 관성 속도가 줄어드는 시간 상수(ms) */
    frictionMs: 325,
    /** 놓기 직전 이 시간(ms) 동안의 움직임으로 관성 속도를 잰다 */
    velocityWindowMs: 100,
    /** px/s. 이보다 느리면 관성 없음 */
    minFlingSpeed: 60,
    /** px/s. 보기가 이보다 빠르면 "움직이는 중" (잡으면 멈춤만, 탭 아님) */
    movingSpeed: 40,
    /** 두 손 줌 기준 거리 최소값(px) */
    minZoomDistPx: 80,
    closeBelow: 0.85,
    /** 단독 보기에서 한 손 집게로 아래로 끌어 닫기: 화면 높이의 이 비율만큼 끌어 내리고 놓으면 닫힌다 */
    pullCloseDistance: 0.22,
    /** px/s. 거리에 못 미쳐도 아래로 이보다 빠르게 던지며 놓으면 닫힌다 */
    pullCloseSpeed: 500,
    gridMaxZoom: 3,
    /** 단독 보기 최대 배율: 원본 1px 이 화면 CSS px 몇 개를 덮을 때까지 */
    maxCssPerImagePx: 2,
    /** 편 손 커서가 정보 패널 위에 이 시간(ms) 머물면 패널이 밝아진다 */
    panelDwellMs: 200,
    /** 패널을 이 시간(ms) 떠나 있으면 다시 흐려진다 */
    panelLeaveMs: 500,
  },
  /** 손짓 지구본: 손 모양 판정·보기 조작·나라 찍기 수치 */
  globe: {
    shape: {
      open: { enter: 0.6, exit: 0.4, enterHoldS: 0.05, exitHoldS: 0.08, maxGapS: 0.25 },
      point: { enter: 0.6, exit: 0.4, enterHoldS: 0.05, exitHoldS: 0.08, maxGapS: 0.25 },
      thumbOutEnter: 0.6,
      thumbOutExit: 0.35,
      pinchClosed: 0.3,
      /**
       * 핀치에서 나가려면 엄지를 접은(thumbOutExit 이하) 채 두 끝이 이 비율 이상 벌어져 있어야 한다.
       * 오므리는 동안 엄지 끝이 검지 마디 곁을 지나며 thumbOut 이 0 근처로 떨어지므로, 비율만으로 "아직 핀치" 를 지킨다.
       */
      pinchApart: 0.5,
      /** 그 상태가 이 시간(초) 이어져야 핀치에서 나간다 (한 프레임 튐 방지) */
      pinchExitHoldS: 0.1,
      /**
       * 편 손(돌리기)에서 다른 모양으로 넘어가려면 그 모양이 이 시간(초) 이어져야 한다 — 빠르게 쓸 때 손가락이 흐려져
       * 잠깐 접힌 듯 읽혀도 쓸기가 끊기거나 핀치로 튀지 않게. 판정기 자체의 유지 시간(0.05~0.08 s)이 더해진다.
       */
      openLeaveHoldS: 0.15,
      /** 핀치(확대)에서 편 손으로 넘어가려면 네 손가락 접힘이 모두 1 − 이 값 이하 — 크게 벌릴 때 따라 올라온 중지·약지로는 안 넘어가게 */
      pinchToOpenScore: 0.75,
      /** 그 상태가 이 시간(초) 이어져야 편 손이 된다 */
      pinchToOpenHoldS: 0.2,
      /** 핀치에서 검지 접힘이 이 값 이상이면 주먹으로 보고 */
      indexCurled: 0.6,
      /** 이 시간(초) 뒤 핀치를 끝낸다 */
      pinchToRestHoldS: 0.1,
      settleS: 0.1,
    },
    filter: {
      minCutoff: 1.0,
      beta: 0.007,
      dCutoff: 1.0,
      /** 검지 끝용. 손바닥보다 조금 더 차분하게 — 섬나라 위에서 머무를 때 손끝 떨림을 줄인다 (굼뜨면 minCutoff 를 1.0 으로) */
      tip: { minCutoff: 0.6, beta: 0.007, dCutoff: 1.0 },
      /** log(pinchRatio) 용. 손을 멈추면 비율 잡음(1~3%)을 거르고, 벌리면 빨리 따라간다 */
      pinch: { minCutoff: 0.5, beta: 3, dCutoff: 1.0 },
    },
    orbit: {
      fovDeg: 45,
      fill: 0.7,
      minZoom: 1,
      maxZoom: 8,
      rubber: 0.3,
      /**
       * 끌기가 시작되는 반지름(px). 손바닥이 편 손이 된 자리에서 이만큼 벗어나는 순간 그 방향으로 축(돌리기/기울이기)이
       * 정해지고, 원을 넘은 만큼부터 따라간다. 손 떨림보다 넉넉해야 방향이 제대로 읽힌다.
       */
      dragSlopPx: 24,
      /** 끌기 시작 방향이 세로에서 이 각도 안이면 기울이기, 밖이면 돌리기 — 가로 쓸기가 비스듬히 흘러도 돌리기로 읽히게 */
      tiltConeDeg: 30,
      /**
       * 끌던 손이 이 반지름(px) 안에서 rearmHoldS 동안 멈추면 축을 푼다. 다시 움직이는 방향으로 축을 새로 고르므로
       * 주먹을 쥐었다 펴지 않고도 돌리다 기울이기로 넘어갈 수 있다. 다시 걸릴 때의 slop 도 이 값이다.
       */
      rearmSlopPx: 12,
      rearmHoldS: 0.25,
      maxTiltDeg: 70,
      latCosFloorDeg: 60,
      /**
       * 원근 트랙볼의 배율 상한. 손바닥 아래 지표면이 손을 따라오도록 화면 x 를 회전각으로 바꾸면 가장자리로 갈수록
       * 같은 px 에 더 많이 도는데, 그 배율이 중심 대비 이 값을 넘지 않게 눌러 가장자리·지구 밖에서 폭주하지 않는다.
       * 배율 1 에서 중심→가장자리(280 px) 한 번에 약 56° (선형이면 43°)
       */
      yawGainMax: 1.75,
      velocityWindowS: 0.1,
      minVelocitySpanS: 0.04,
      /** 놓는 순간 이보다 느리면 관성 없이 그 자리에 선다 (천천히 맞추다 놓은 손이 흘러가지 않게). 0.6 rad/s ≈ 34°/s */
      flingDeadRadS: 0.6,
      /**
       * 이 속도부터는 잰 속도 그대로 관성이 붙는다. flingDeadRadS 와 사이에서는 속도에 비례해 줄인 관성이 붙어
       * 조금만 흐른다 — 문턱에서 뚝 서거나 갑자기 날아가지 않게. 1.2 rad/s ≈ 70°/s
       */
      minFlingRadS: 1.2,
      /** 관성 최대 속도. 1 초에 한 바퀴 */
      maxFlingRadS: 2 * Math.PI,
      /**
       * 관성 감쇠 시간상수. minFlingRadS 이하에서는 flingTauS, maxFlingRadS 에서는 flingTauMaxS, 사이는 비례 —
       * 살짝 넘기면 금방 서고(약 1 s 안), 세게 쓸수록 오래 흐른다(최대 속도에서 약 190°, 1.75 s)
       */
      flingTauS: 0.22,
      flingTauMaxS: 1.0,
      stopRadS: 0.02,
      /**
       * 놓기 직전 되돌리는 시간. 손이 모양을 바꾸기 시작한 시각(sinceS)과 tS − releaseUndoS 중 이른 쪽으로
       * 기울기·배율을 되돌린다 (돌리기는 sinceS 뒤 쓸던 방향과 거꾸로 간 만큼만)
       */
      releaseUndoS: 0.15,
      /** 끌기·핀치 기록을 들고 있는 시간. 놓기 시점이 이보다 오래전이면 기록의 처음으로 되돌린다 */
      histS: 0.5,
      zoomGain: 1,
      minPinchRatio: 0.15,
      settleRate: 8,
      flyS: 0.8,
      selectOffsetX: -0.1,
      fitFill: 0.35,
      initial: { latDeg: 30, lonDeg: 127.5 },
    },
    pick: {
      dwellS: 0.8,
      minPickPx: 20,
      smallDeg: 1.5,
      historyS: 0.5,
      /** 나라 위에서 손끝이 바다·우주로 빠져도 이 시간(초) 안에 돌아오면 같은 나라로 친다 (머무르기·호버·찌르기 기록) */
      graceS: 0.25,
      /** 바다라도 이 거리(px) 안에 나라 해안이 있으면 그 나라로 친다. 0 이면 끔 */
      coastPx: 20,
    },
  },
  /** 핸드 러너(022). 게임 규칙과 러너 전용 손짓(shoo)의 튜닝 시작값 */
  runner: {
    /** 레인 한 칸을 미끄러지는 시간. 판정용 레인은 쳐내기 확정 즉시 바뀐다 */
    laneSlideS: 0.15,
    /** 이 거리 안의 줄만 그리고, 여는 뒤집기의 대상이 된다 */
    viewDistanceM: 60,
    /** 맨 끝 레인에서 바깥으로 쓸었을 때 튕기는 모션: 레인 폭 대비 크기, 걸리는 시간 */
    bump: { amount: 0.22, durationS: 0.18 },
    challenge: { durationS: 30, stageS: 7.5, speed: { from: 9, to: 18 }, gapS: { from: 2.0, to: 1.2 } },
    endless: { stageS: 15, speed: { from: 8, perS: 0.1, max: 22 }, gapS: { from: 2.0, to: 1.1, floorAtS: 120 } },
    /** 30초 챌린지의 충돌: 감점, 감속 시간·배율, 무적 시간. 무한 러닝은 충돌 즉시 끝난다 */
    crash: { penalty: 500, slowS: 0.8, slowFactor: 0.5, invulnS: 1.0 },
    /** 배율 = 1 + multStep × ⌊콤보 ÷ comboStep⌋, 상한 multMax */
    score: { perEvade: 200, perMeter: 10, comboStep: 5, multStep: 0.5, multMax: 4 },
    /** 코스 공정성: 보이는 최소 시간, 방향 전환을 요구할 수 있는 최소 간격, 뒤집기 필수 줄 앞의 최소 간격, 2칸 이동을 허용하는 간격 배수 */
    fair: { minVisibleS: 1.8, reverseGapS: 1.2, flipGapS: 2.0, doubleMoveGapFactor: 2 },
    /** 카운트다운, 손이 안 보여 멈추기까지, 다시 보인 뒤 이어 가기까지, 한 프레임에 진행시키는 최대 시간 */
    clock: { countdownS: 3, lostS: 0.5, resumeS: 1.0, maxDtS: 0.1 },
    /**
     * 손짓(shoo.ts): 손날을 세워 옆으로 쳐내면 한 칸, 아래로 내려치면 장벽이 열린다. 웹캠으로 맞춰 가는 시작값.
     * 쳐내기는 손끝 방향이 기우는 각도(rad)·속도(rad/s), 내려치기는 손 길이(손목~가운데 손가락 뿌리) 단위의 거리·속도.
     * 가벼운 손짓(손목만 15° 남짓 까딱, 손 길이 절반쯤 툭 내려치기)도 잡히도록 낮게 둔 값이다.
     * 잘 안 잡히면 minPeakSpeed·minAngle·minTravel 을 내리고, 헛잡히면 올린다
     */
    shoo: {
      flick: { startSpeed: 1.2, minPeakSpeed: 2, minAngle: 0.22, endRatio: 0.4, maxDurationS: 0.5, homeTolerance: 0.1 },
      chop: { startSpeed: 1.5, minPeakSpeed: 2.5, minTravel: 0.45, verticalRatio: 1.5, endRatio: 0.4, maxDurationS: 0.5 },
      chopGuardS: 0.15,
      smoothing: 0.6,
      maxGapS: 0.15,
      minLengthRatio: 0.6,
    },
  },
  /** 허공 박물관(017). 손 읽기는 지구본과 같은 값에서 시작해 따로 맞춘다 */
  museum: {
    /**
     * 집게 조작. config.gallery 의 값을 복사한 값 (참조하지 않음 — 미술관을 고쳐도 박물관은 그대로).
     * 짧게 집었다 놓기 = 고르기, 집어 끌기 = 돌리기·둘러보기, 두 손 집어 벌리기·오므리기 = 확대·물러나기.
     */
    gesture: {
      pinch: { close: 0.35, open: 0.55, frames: 2, releaseFrames: 3, graceMs: 300 } satisfies PinchOptions,
      filter: { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 } satisfies OneEuroParams,
      /**
       * 탭: 이 시간(ms) 안에 놓고, 손바닥 크기 × tapSlop 보다 덜 움직여야 한다.
       * 미술관(350)보다 길다 — 3D 장면이 무거워 손 인식이 15~20 fps 로 떨어지면 잡기 확정 → 놓기 확정(3 프레임)만으로
       * 보통의 집었다 놓기가 0.5 s 를 넘는다. 2 s 를 쥐고 있는 것은 여전히 탭이 아니다
       */
      tapMaxMs: 700,
      tapSlop: 0.25,
      panGain: 1,
      zoomGain: 1,
      /** 놓기 직전 이 시간(ms) 동안의 움직임으로 관성 속도를 잰다 */
      velocityWindowMs: 100,
      /** px/s. 이보다 느리면 관성 없음 */
      minFlingSpeed: 60,
      /** 두 손 줌 기준 거리 최소값(px) */
      minZoomDistPx: 80,
      /**
       * 두 손으로 오므려 이 배율 아래에서 놓으면 물러난다. 감상은 1× 에서 더 오므린 배율(원하는 배율)로,
       * 전시실·입구는 오므린 비율로 잰다
       */
      backBelow: 0.85,
    },
    /** 감상 화면: 트랙볼 회전·관성·배율. 거리 단위는 화면 높이 (px / viewport.height) */
    view: {
      fovDeg: 40,
      /** 1배에서 유물(가장 긴 변)이 화면 높이의 이만큼 */
      fill: 0.6,
      /** 유물을 화면 가운데에서 이만큼(화면 너비 비율) 왼쪽에 — 오른쪽은 정보 카드 */
      offsetX: -0.12,
      /** 화면 높이 1 만큼 움직이면 이만큼(rad) 돈다 (배율로 나눔) */
      radPerUnit: 4.0,
      /** 이만큼 움직여야 돌리기 시작 */
      dragSlop: 0.01,
      /** 줄 당기기 데드존 — 이보다 작은 떨림은 무시 */
      deadzone: 0.004,
      velocityWindowS: 0.1,
      minVelocitySpanS: 0.04,
      /** 놓는 순간 이보다 느리면 관성 없이 선다 */
      minFlingRadS: 1.2,
      maxFlingRadS: Math.PI,
      /** 관성 감쇠 시간상수. 최대 속도에서도 약 1 s 안에 선다 */
      flingTauS: 0.2,
      stopRadS: 0.02,
      /** 놓기 직전 이 시간(초)의 움직임은 되돌린다 (손을 거두며 생긴 회전) */
      releaseUndoS: 0.15,
      minZoom: 1,
      maxZoom: 4,
      zoomGain: 1,
      minPinchRatio: 0.15,
      /** 핀치 비율 떨림 데드밴드 (비율로 4%) */
      pinchDeadband: 0.04,
    },
    /** 돔 홀 둘러보기: 집어서 좌우로 끌기 */
    look: {
      /** 화면 높이 1 만큼 끌면 이만큼(rad) 돈다 */
      radPerUnit: 1.1,
      /** 놓은 뒤 미끄러지는 속도가 줄어드는 시간 상수(초) */
      frictionS: 0.325,
      /** rad/s. 이보다 빠르게 돌고 있으면 "움직이는 중" (잡으면 멈춤만, 탭 아님) */
      movingRadS: 0.05,
    },
    /** 장면 흐름 */
    flow: {
      /** 장면 전환(카메라 비행) 시간. 이 동안 손짓을 무시한다 */
      transitionS: 1.0,
      /** 물러난 뒤 이 시간(초) 동안은 다시 물러나지 않는다 */
      backCooldownS: 0.5,
    },
    /** 전시실 배치 (m) */
    layout: {
      domeRadius: 9,
      eyeY: 1.6,
      /** 진열대 윗면 높이 */
      pedestalY: 1.0,
      /** 진열대 위 유물의 가장 긴 변 */
      displaySize: 0.8,
      hallFovDeg: 65,
      corridorSections: 3,
      sectionLength: 8,
      corridorHalfWidth: 2.5,
    },
    /** 짧게 집었다 놓아 고르기 */
    pick: {
      /** 대상 반지름이 이보다 작아도 이만큼(px)은 맞는 것으로 */
      minPickPx: 24,
      /**
       * 집는 지점이 대상 밖이면, 잡기 직전 이 시간(s) 안에 커서가 올라가 있던 대상을 고른다.
       * 엄지·검지 사이 점은 손가락을 모으는 동안 손끝이 움직인 거리의 절반쯤 밀린다
       */
      hoverMemoryS: 0.3,
    },
  },
};
