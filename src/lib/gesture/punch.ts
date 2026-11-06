import type { Size, Vec2, Vec3 } from "./types";

/**
 * 펀치 인식: 주먹 판정 → 속도 추정 → 펀치 상태 머신 → "파워처럼 보이는" 수치.
 *
 * 주의: 웹캠 한 대로는 실제 타격력을 측정할 수 없다. 여기서 나오는 N(뉴턴) 값은
 * 주먹 속도를 그럴듯한 물리 공식에 넣은 연출용 추정치다.
 * - 좌우·위아래 스윙 속도: 손바닥 폭을 자로 써서 m/s 로 환산 (오차 ±20~30% 예상)
 * - 카메라 방향(정권) 속도: 손이 커 보이는 속도로 추정 (부정확)
 */

/* ------------------------------------------------------------------ */
/* 상수 · 파워 공식                                                     */
/* ------------------------------------------------------------------ */

/** 성인 손바닥 폭(검지 MCP ~ 새끼 MCP) 평균. 사람마다 다르므로 캘리브레이션하면 정확해진다. */
export const PALM_WIDTH_M = 0.08;
/** 일반 노트북 웹캠 수평 화각 (약 63°) */
export const DEFAULT_HFOV_RAD = (63 * Math.PI) / 180;

/** 주먹에 실리는 팔의 유효 질량 (연출용 가정값) */
export const EFFECTIVE_MASS_KG = 2.5;
/** 충돌 시간 (연출용 가정값) */
export const IMPACT_TIME_S = 0.008;

/** F = m·v / Δt. 5 m/s → 약 1,560 N (일반인 펀치력 통계와 비슷한 범위) */
export function powerFromSpeed(speedMs: number): number {
  return Math.round((EFFECTIVE_MASS_KG * speedMs) / IMPACT_TIME_S);
}

export function speedToKmh(speedMs: number): number {
  return speedMs * 3.6;
}

export type PunchRank = "WEAK" | "GOOD" | "GREAT" | "CRITICAL";

/** 등급 경계 (N). 실제 플레이로 튜닝할 것. */
export const RANK_THRESHOLDS_N = { GOOD: 700, GREAT: 1300, CRITICAL: 1900 } as const;

export function rankFor(powerN: number): PunchRank {
  if (powerN >= RANK_THRESHOLDS_N.CRITICAL) return "CRITICAL";
  if (powerN >= RANK_THRESHOLDS_N.GREAT) return "GREAT";
  if (powerN >= RANK_THRESHOLDS_N.GOOD) return "GOOD";
  return "WEAK";
}

/* ------------------------------------------------------------------ */
/* 주먹 판정                                                            */
/* ------------------------------------------------------------------ */

const WRIST = 0;
const INDEX_MCP = 5;
const PINKY_MCP = 17;
/** [PIP, TIP] — 검지, 중지, 약지, 새끼 (엄지는 쥐는 방식이 사람마다 달라서 제외) */
const FINGERS: ReadonlyArray<readonly [number, number]> = [
  [6, 8],
  [10, 12],
  [14, 16],
  [18, 20],
];

function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * 접힌 손가락 수 (0~4).
 * 손가락이 접히면 끝마디(TIP)가 둘째 마디(PIP)보다 손목에 가까워진다.
 * worldLandmarks(3D, 미터)를 쓰므로 손 회전이나 카메라 거리에 덜 민감하다.
 */
export function curledFingerCount(world: Vec3[]): number {
  const wrist = world[WRIST];
  let n = 0;
  for (const [pip, tip] of FINGERS) {
    if (dist3(world[tip], wrist) < dist3(world[pip], wrist)) n++;
  }
  return n;
}

/**
 * 히스테리시스 주먹 판정: 3개 이상 접히면 켜지고, 1개 이하가 되어야 꺼진다.
 * 휘두르는 도중 모션 블러로 손가락 하나가 잘못 잡혀도 주먹 상태가 유지된다.
 */
export class FistDetector {
  private on = false;

  constructor(
    private readonly enterAt = 3,
    private readonly exitAt = 1,
  ) {}

  update(world: Vec3[]): boolean {
    const curled = curledFingerCount(world);
    if (!this.on && curled >= this.enterAt) this.on = true;
    else if (this.on && curled <= this.exitAt) this.on = false;
    return this.on;
  }

  get isFist(): boolean {
    return this.on;
  }

  reset(): void {
    this.on = false;
  }
}

/* ------------------------------------------------------------------ */
/* 속도 추정                                                            */
/* ------------------------------------------------------------------ */

/** 손바닥 중심(손목, 검지 MCP, 새끼 MCP 평균)의 비디오 픽셀 좌표. 주먹을 쥐어도 안정적이다. */
export function palmCenterPx(lms: Vec2[], video: Size): Vec2 {
  const a = lms[WRIST];
  const b = lms[INDEX_MCP];
  const c = lms[PINKY_MCP];
  return {
    x: ((a.x + b.x + c.x) / 3) * video.width,
    y: ((a.y + b.y + c.y) / 3) * video.height,
  };
}

/** 손바닥 폭(검지 MCP ~ 새끼 MCP) 비디오 픽셀 길이. 주먹을 쥐어도 거의 변하지 않는다. */
export function palmWidthPx(lms: Vec2[], video: Size): number {
  const b = lms[INDEX_MCP];
  const c = lms[PINKY_MCP];
  return Math.hypot((b.x - c.x) * video.width, (b.y - c.y) * video.height);
}

/** 핀홀 카메라 초점거리(px) */
export function focalLengthPx(videoWidth: number, hfovRad = DEFAULT_HFOV_RAD): number {
  return videoWidth / 2 / Math.tan(hfovRad / 2);
}

/** 카메라~손 거리(m) 추정: z = 실제 크기 × 초점거리 / 화면 크기 */
export function depthFromPalmWidth(widthPx: number, focalPx: number, palmWidthM = PALM_WIDTH_M): number {
  return (palmWidthM * focalPx) / widthPx;
}

export interface VelocityOptions {
  palmWidthM: number;
  hfovRad: number;
  /** 깊이 속도 반영 비율. 손바닥 폭의 픽셀 떨림이 깊이 노이즈로 커지므로 1보다 작게 둔다. */
  depthWeight: number;
  /** 손바닥 폭 EMA 계수 (0~1, 클수록 최신값 반영) */
  palmSmoothing: number;
  /** 이 시간보다 프레임 간격이 길면 속도를 계산하지 않는다 (프레임 드랍, 추적 끊김) */
  maxGapS: number;
}

export const DEFAULT_VELOCITY_OPTIONS: VelocityOptions = {
  palmWidthM: PALM_WIDTH_M,
  hfovRad: DEFAULT_HFOV_RAD,
  depthWeight: 0.7,
  palmSmoothing: 0.5,
  maxGapS: 0.15,
};

/**
 * 손바닥 중심의 3D 속도(m/s)를 추정한다.
 * x, y: 픽셀 이동량 × (손바닥 실제 폭 / 손바닥 픽셀 폭)
 * z: 손바닥 폭 변화로 추정한 거리 변화 (음수 = 카메라 쪽으로 다가옴)
 *
 * 좌표를 미터로 바꾼 뒤 미분하지 않고 "픽셀 이동량"에 축척을 곱한다.
 * 축척이 프레임마다 조금씩 흔들려도 화면 위치가 원점에서 멀수록 노이즈가 커지는 문제가 없다.
 */
export class HandVelocityEstimator {
  private readonly opts: VelocityOptions;
  private palmPx: number | null = null;
  private prev: { t: number; center: Vec2; depth: number } | null = null;

  constructor(opts: Partial<VelocityOptions> = {}) {
    this.opts = { ...DEFAULT_VELOCITY_OPTIONS, ...opts };
  }

  /**
   * @param lms 정규화 랜드마크 (MediaPipe landmarks, 반전 안 된 원본 기준)
   * @param tS 프레임 촬영 시각(초). 처리 시각이 아니라 비디오 프레임 시각을 써야 속도가 정확하다.
   * @returns m/s 속도, 이전 프레임이 없거나 간격이 너무 길면 null
   */
  update(lms: Vec2[], video: Size, tS: number): Vec3 | null {
    const { palmWidthM, hfovRad, depthWeight, palmSmoothing, maxGapS } = this.opts;

    const rawWidth = palmWidthPx(lms, video);
    if (rawWidth <= 0) return null;
    this.palmPx = this.palmPx === null ? rawWidth : this.palmPx + (rawWidth - this.palmPx) * palmSmoothing;

    const center = palmCenterPx(lms, video);
    const depth = depthFromPalmWidth(this.palmPx, focalLengthPx(video.width, hfovRad), palmWidthM);
    const prev = this.prev;
    this.prev = { t: tS, center, depth };

    if (!prev) return null;
    const dt = tS - prev.t;
    if (dt <= 0 || dt > maxGapS) return null;

    const mPerPx = palmWidthM / this.palmPx;
    return {
      x: ((center.x - prev.center.x) * mPerPx) / dt,
      y: ((center.y - prev.center.y) * mPerPx) / dt,
      z: ((depth - prev.depth) / dt) * depthWeight,
    };
  }

  reset(): void {
    this.palmPx = null;
    this.prev = null;
  }
}

/* ------------------------------------------------------------------ */
/* 펀치 상태 머신                                                        */
/* ------------------------------------------------------------------ */

export interface PunchSample {
  /** 초 */
  t: number;
  /** m/s */
  velocity: Vec3;
  /** 화면(뷰포트) 픽셀 좌표 — 맞은 위치 판정용 */
  screen: Vec2;
  fist: boolean;
}

export interface PunchEvent {
  /** 최고 속도 m/s */
  peakSpeed: number;
  kmh: number;
  /** 추정 파워 N */
  power: number;
  rank: PunchRank;
  /** 스윙 동안 지나간 화면 좌표들 (충돌 판정용) */
  path: Vec2[];
  /** 화면 기준 스윙 방향 (단위 벡터) */
  direction: Vec2;
  durationS: number;
  /** 펀치가 끝난 시각(초) */
  t: number;
  /** 추적이 끊겨서(모션 블러 등) 끝났는지 */
  lostTracking: boolean;
}

export interface PunchOptions {
  /** 이 속도(m/s)를 넘으면 스윙 시작 */
  startSpeed: number;
  /** 속도가 최고 속도의 이 비율 아래로 떨어지면 스윙 종료 (= 맞은 순간으로 간주) */
  endRatio: number;
  /** 이보다 느린 스윙은 펀치로 치지 않는다 */
  minPeakSpeed: number;
  maxDurationS: number;
  cooldownS: number;
  /** 추적 튐(손 바뀜 등)으로 생기는 비현실적 속도 상한 */
  maxSpeed: number;
  /** 속도 EMA 계수 (0~1, 클수록 최신값 반영) */
  smoothing: number;
  /** 이 시간 이상 샘플이 없으면 끊긴 것으로 본다 */
  maxGapS: number;
  /**
   * 스윙 도중 추적이 끊기면 곱하는 보정 계수.
   * 빠를수록 모션 블러로 손을 놓치므로 "끊김 = 아주 빠름"으로 본다.
   */
  lostBonus: number;
  /** 스윙 시작 시 주먹이어야 하는지 */
  requireFist: boolean;
}

export const DEFAULT_PUNCH_OPTIONS: PunchOptions = {
  startSpeed: 1.0,
  endRatio: 0.4,
  minPeakSpeed: 1.6,
  maxDurationS: 0.6,
  cooldownS: 0.3,
  maxSpeed: 14,
  smoothing: 0.6,
  maxGapS: 0.15,
  lostBonus: 1.1,
  requireFist: true,
};

export type PunchState = "idle" | "swing";

/**
 * idle ──(주먹 + 속도 ≥ startSpeed, 쿨다운 끝)──▶ swing
 * swing ──(속도 < 최고 × endRatio | 최대 시간 초과 | 추적 끊김)──▶ idle + PunchEvent
 */
export class PunchDetector {
  private readonly opts: PunchOptions;
  private _state: PunchState = "idle";
  private v: Vec3 | null = null;
  private _speed = 0;
  private lastT = Number.NEGATIVE_INFINITY;
  private cooldownUntil = Number.NEGATIVE_INFINITY;
  private peak = 0;
  private startT = 0;
  private path: Vec2[] = [];

  constructor(opts: Partial<PunchOptions> = {}) {
    this.opts = { ...DEFAULT_PUNCH_OPTIONS, ...opts };
  }

  /** 현재 (평활화된) 속도 m/s */
  get speed(): number {
    return this._speed;
  }

  get state(): PunchState {
    return this._state;
  }

  push(s: PunchSample): PunchEvent | null {
    const o = this.opts;

    // 샘플 간격이 너무 길면 이전 속도는 의미 없음. 스윙 중이었다면 끊김으로 마무리.
    if (s.t - this.lastT > o.maxGapS) {
      const ev = this._state === "swing" ? this.finish(this.lastT, true) : null;
      this.v = null;
      this.lastT = s.t;
      if (ev) return ev;
    }
    this.lastT = s.t;

    const raw = clampMagnitude(s.velocity, o.maxSpeed);
    this.v = this.v
      ? {
          x: this.v.x + (raw.x - this.v.x) * o.smoothing,
          y: this.v.y + (raw.y - this.v.y) * o.smoothing,
          z: this.v.z + (raw.z - this.v.z) * o.smoothing,
        }
      : raw;
    this._speed = Math.hypot(this.v.x, this.v.y, this.v.z);

    if (this._state === "idle") {
      const ready = s.t >= this.cooldownUntil && (!o.requireFist || s.fist);
      if (ready && this._speed >= o.startSpeed) {
        this._state = "swing";
        this.peak = this._speed;
        this.startT = s.t;
        this.path = [s.screen];
      }
      return null;
    }

    this.path.push(s.screen);
    if (this._speed > this.peak) this.peak = this._speed;

    if (this._speed < this.peak * o.endRatio || s.t - this.startT > o.maxDurationS) {
      return this.finish(s.t, false);
    }
    return null;
  }

  /** 손을 놓쳤을 때 호출. 스윙 중이었다면 지금까지의 최고 속도로 펀치를 확정한다. */
  lost(t: number): PunchEvent | null {
    this.v = null;
    this._speed = 0;
    return this._state === "swing" ? this.finish(t, true) : null;
  }

  reset(): void {
    this._state = "idle";
    this.v = null;
    this._speed = 0;
    this.lastT = Number.NEGATIVE_INFINITY;
    this.cooldownUntil = Number.NEGATIVE_INFINITY;
    this.path = [];
  }

  private finish(t: number, lostTracking: boolean): PunchEvent | null {
    const o = this.opts;
    this._state = "idle";
    this.cooldownUntil = t + o.cooldownS;

    const peakSpeed = Math.min(this.peak * (lostTracking ? o.lostBonus : 1), o.maxSpeed);
    const path = this.path;
    this.path = [];
    if (peakSpeed < o.minPeakSpeed) return null;

    const power = powerFromSpeed(peakSpeed);
    return {
      peakSpeed,
      kmh: speedToKmh(peakSpeed),
      power,
      rank: rankFor(power),
      path,
      direction: directionOf(path),
      durationS: Math.max(0, t - this.startT),
      t,
      lostTracking,
    };
  }
}

function clampMagnitude(v: Vec3, max: number): Vec3 {
  const m = Math.hypot(v.x, v.y, v.z);
  if (m <= max || m === 0) return v;
  const k = max / m;
  return { x: v.x * k, y: v.y * k, z: v.z * k };
}

function directionOf(path: Vec2[]): Vec2 {
  if (path.length < 2) return { x: 0, y: 0 };
  const a = path[0];
  const b = path[path.length - 1];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return len === 0 ? { x: 0, y: 0 } : { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
}

/* ------------------------------------------------------------------ */
/* 조합: 손 하나의 프레임을 넣으면 주먹·속도·펀치를 한 번에                     */
/* ------------------------------------------------------------------ */

export interface PunchHandInput {
  /** 정규화 랜드마크 */
  landmarks: Vec2[];
  /** worldLandmarks (미터) */
  world: Vec3[];
  handedness: "Left" | "Right";
}

export interface PunchFrame {
  fist: boolean;
  /** 현재 속도 m/s */
  speed: number;
  swinging: boolean;
  /** 이번 프레임에 확정된 펀치 */
  punch: PunchEvent | null;
}

/**
 * 파이프라인에서 쓰기 위한 묶음.
 * 추적하는 손이 바뀌면(왼손↔오른손) 위치가 순간이동한 것처럼 보여 가짜 펀치가 생기므로 초기화한다.
 */
export class PunchTracker {
  readonly fist = new FistDetector();
  readonly velocity: HandVelocityEstimator;
  readonly detector: PunchDetector;
  private handedness: "Left" | "Right" | null = null;

  constructor(opts: { velocity?: Partial<VelocityOptions>; punch?: Partial<PunchOptions> } = {}) {
    this.velocity = new HandVelocityEstimator(opts.velocity);
    this.detector = new PunchDetector(opts.punch);
  }

  /**
   * @param hand 추적 중인 손, 없으면 null
   * @param screen 커서 화면 좌표 (충돌 판정용)
   * @param tS 프레임 촬영 시각(초)
   */
  update(hand: PunchHandInput | null, video: Size, screen: Vec2, tS: number): PunchFrame {
    if (!hand) {
      this.handedness = null;
      this.fist.reset();
      this.velocity.reset();
      const punch = this.detector.lost(tS);
      return { fist: false, speed: 0, swinging: false, punch };
    }

    if (this.handedness !== null && this.handedness !== hand.handedness) {
      this.fist.reset();
      this.velocity.reset();
      this.detector.reset();
    }
    this.handedness = hand.handedness;

    const fist = this.fist.update(hand.world);
    const velocity = this.velocity.update(hand.landmarks, video, tS);
    const punch = velocity ? this.detector.push({ t: tS, velocity, screen, fist }) : null;

    return {
      fist,
      speed: this.detector.speed,
      swinging: this.detector.state === "swing",
      punch,
    };
  }

  reset(): void {
    this.handedness = null;
    this.fist.reset();
    this.velocity.reset();
    this.detector.reset();
  }
}
