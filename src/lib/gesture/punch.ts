import { FistDetector, type FistAnalysis, type FistOptions } from "./fist";
import type { Size, Vec2, Vec3 } from "./types";

export { FistDetector, analyzeFist, type FistAnalysis, type FistOptions } from "./fist";

/**
 * 펀치 인식: 주먹 판정(./fist) → 속도 추정 → 펀치 상태 머신 → "파워처럼 보이는" 수치.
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

const WRIST = 0;
const INDEX_MCP = 5;
const PINKY_MCP = 17;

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
  /** 모션 블러로 추적이 끊겨 보정 계수를 곱해 확정했는지 (화면 밖으로 나가 끊긴 경우는 보정하지 않으므로 false) */
  lostTracking: boolean;
}

export interface PunchOptions {
  /** 이 속도(m/s)를 넘으면 스윙 시작 */
  startSpeed: number;
  /** 속도가 최고 속도의 이 비율 아래로 떨어지면 스윙 종료 (= 맞은 순간으로 간주) */
  endRatio: number;
  /** 이보다 느린 스윙은 펀치로 치지 않는다 */
  minPeakSpeed: number;
  /**
   * 폭발성: 스윙 직전 속도 → 최고 속도까지의 평균 가속도(m/s²)가 이보다 작으면 펀치가 아니다.
   * 펀치는 0.1초 안팎에 급가속(30 m/s² 이상)하고, 손을 들어 올리거나 옮기는 동작은 완만하다(10 m/s² 안팎).
   */
  minAccel: number;
  /**
   * 막 들어온 손: 손이 (다시) 잡힌 뒤 이 시간(초) 안에 시작한 스윙은 화면 밖에서 이미 가속을 마쳤을 수 있다
   * (머리 위에서 내려찍기 등). 못 본 구간은 묻지 않고 폭발성 검사를 건너뛰되, 대신 최소 속도를 더 높게 요구한다.
   */
  entryWindowS: number;
  /** 막 들어온 손의 최소 속도 (minPeakSpeed 대신 적용) */
  entryMinPeakSpeed: number;
  /**
   * 거두기: 펀치가 끝나고 이 시간(초) 안에 시작된 스윙이 직전 펀치와 반대 방향이면 팔을 거두는 동작으로 본다.
   */
  retractWindowS: number;
  /** 방향 코사인이 이 값 이하면 반대 방향 (-1 = 정반대) */
  retractCos: number;
  /**
   * 손이 (다시) 잡힌 뒤 이 시간(초) 동안은 스윙을 시작하지 않는다.
   * 첫 프레임의 랜드마크는 손이 반쯤 걸쳐 있어 불안정하므로, 거기서 나온 첫 속도 샘플 하나만 건너뛴다 (한 프레임 미만).
   */
  warmupS: number;
  maxDurationS: number;
  /** 펀치로 인정한 뒤 이 시간(초) 동안 새 스윙을 시작하지 않는다. 무시한 스윙 뒤에는 걸지 않는다 */
  cooldownS: number;
  /**
   * 속도 상한 = 점수 천장. 사람 주먹이 기록된 최고 속도(엘리트 선수 약 13~15 m/s)에 맞춘다.
   * 이 위의 값은 펀치가 아니라 추적 튐(손 바뀜, 랜드마크 점프)이므로 더 올려 봐야 가짜 점수만 커진다.
   */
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
  minPeakSpeed: 2.0,
  minAccel: 15,
  entryWindowS: 0.1,
  entryMinPeakSpeed: 2.5,
  retractWindowS: 0.6,
  retractCos: -0.5,
  warmupS: 0.02,
  maxDurationS: 0.6,
  cooldownS: 0.15,
  maxSpeed: 15,
  smoothing: 0.6,
  maxGapS: 0.15,
  lostBonus: 1.1,
  requireFist: true,
};

export type PunchState = "idle" | "swing";

/** 펀치로 치지 않은 스윙과 그 이유 (튜닝용) */
export interface PunchRejection {
  reason: "slow" | "gradual" | "retract";
  peakSpeed: number;
  /** 평균 가속도 m/s² */
  accel: number;
  t: number;
  /** 막 들어온 손의 스윙이었는지 (entryWindowS 기준이 적용됨) */
  entry: boolean;
}

/**
 * idle ──(주먹 + 속도 ≥ startSpeed, 잡힌 뒤 첫 샘플·쿨다운 아님)──▶ swing
 * swing ──(속도 < 최고 × endRatio | 방향이 반대로 돌아섬 | 최대 시간 초과 | 추적 끊김)──▶ idle + 판정
 *
 * 판정: 거두기(retract) · 느림(slow) · 완만함(gradual) 이면 무시, 아니면 PunchEvent (이때만 쿨다운).
 * 막 들어온 손(entryWindowS)은 완만함을 묻지 않는 대신 느림 기준이 더 높다(entryMinPeakSpeed).
 */
export class PunchDetector {
  private readonly opts: PunchOptions;
  private _state: PunchState = "idle";
  private v: Vec3 | null = null;
  private _speed = 0;
  private lastT = Number.NEGATIVE_INFINITY;
  private cooldownUntil = Number.NEGATIVE_INFINITY;
  /** 손이 (다시) 잡히기 시작한 시각 */
  private trackStart = Number.NEGATIVE_INFINITY;
  /** 직전 샘플의 속도·시각 (스윙 직전 속도 = 가속도 기준점) */
  private prev: { speed: number; t: number } | null = null;

  private base: { speed: number; t: number } = { speed: 0, t: 0 };
  private peak = 0;
  private peakT = 0;
  private peakV: Vec3 = { x: 0, y: 0, z: 0 };
  private startT = 0;
  private path: Vec2[] = [];

  /** 직전 펀치의 방향(최고 속도 순간의 속도 벡터)과 끝난 시각 */
  private lastPunch: { v: Vec3; t: number } | null = null;
  private _lastRejection: PunchRejection | null = null;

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

  /** 가장 최근에 무시된 스윙 */
  get lastRejection(): PunchRejection | null {
    return this._lastRejection;
  }

  push(s: PunchSample): PunchEvent | null {
    const o = this.opts;

    // 샘플 간격이 너무 길면 이전 속도는 의미 없음. 스윙 중이었다면 끊김으로 마무리.
    if (s.t - this.lastT > o.maxGapS) {
      const ev = this._state === "swing" ? this.finish(this.lastT, true) : null;
      this.v = null;
      this.prev = null;
      this.trackStart = s.t;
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
    const prev = this.prev;
    this.prev = { speed: this._speed, t: s.t };

    if (this._state === "idle") {
      const canStart =
        s.t >= this.cooldownUntil && s.t - this.trackStart >= o.warmupS && (!o.requireFist || s.fist);
      if (canStart && this._speed >= o.startSpeed) {
        this._state = "swing";
        // 가속도 기준점: 스윙 직전 프레임. 없으면 정지 상태에서 한 프레임 전으로 가정.
        this.base = prev ?? { speed: 0, t: s.t - 1 / 30 };
        this.peak = this._speed;
        this.peakT = s.t;
        this.peakV = { ...this.v };
        this.startT = s.t;
        this.path = [s.screen];
      }
      return null;
    }

    this.path.push(s.screen);
    if (this._speed > this.peak) {
      this.peak = this._speed;
      this.peakT = s.t;
      this.peakV = { ...this.v };
    }

    // 방향이 최고 속도 때와 반대로 돌아섰으면(내적 ≤ 0) 속도가 덜 떨어졌어도 끝낸다.
    // 거두기 도중 시작한 스윙이 끊기지 않고 다음 뻗기까지 한 스윙으로 합쳐지는 것을 막는다 (마구잡이 연타)
    const reversed = this.v.x * this.peakV.x + this.v.y * this.peakV.y + this.v.z * this.peakV.z <= 0;
    if (reversed || this._speed < this.peak * o.endRatio || s.t - this.startT > o.maxDurationS) {
      return this.finish(s.t, false);
    }
    return null;
  }

  /**
   * 손을 놓쳤을 때 호출. 스윙 중이었다면 지금까지의 최고 속도로 펀치를 확정한다.
   * @param exitedFrame 손이 화면 밖으로 나가서 사라졌는지. 블러로 놓친 게 아니므로 보정 계수를 곱하지 않는다.
   */
  lost(t: number, exitedFrame = false): PunchEvent | null {
    this.v = null;
    this.prev = null;
    this._speed = 0;
    this.lastT = Number.NEGATIVE_INFINITY;
    if (this._state !== "swing") return null;
    return this.finish(t, !exitedFrame);
  }

  reset(): void {
    this._state = "idle";
    this.v = null;
    this.prev = null;
    this._speed = 0;
    this.lastT = Number.NEGATIVE_INFINITY;
    this.cooldownUntil = Number.NEGATIVE_INFINITY;
    this.trackStart = Number.NEGATIVE_INFINITY;
    this.lastPunch = null;
    this.path = [];
  }

  private accelSoFar(): number {
    return (this.peak - this.base.speed) / Math.max(this.peakT - this.base.t, 1e-3);
  }

  private endSwing(): void {
    this._state = "idle";
    this.path = [];
  }

  private reject(reason: PunchRejection["reason"], t: number, peakSpeed: number, accel: number, entry: boolean): null {
    this._lastRejection = { reason, peakSpeed, accel, t, entry };
    return null;
  }

  private isRetraction(): boolean {
    const last = this.lastPunch;
    if (!last || this.startT - last.t > this.opts.retractWindowS) return false;
    const a = last.v;
    const b = this.peakV;
    const la = Math.hypot(a.x, a.y, a.z);
    const lb = Math.hypot(b.x, b.y, b.z);
    if (la === 0 || lb === 0) return false;
    return (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb) <= this.opts.retractCos;
  }

  private finish(t: number, lostTracking: boolean): PunchEvent | null {
    const o = this.opts;
    const path = this.path;
    const accel = this.accelSoFar();
    const retract = this.isRetraction();
    const entry = this.startT - this.trackStart <= o.entryWindowS;
    this.endSwing();

    const peakSpeed = Math.min(this.peak * (lostTracking ? o.lostBonus : 1), o.maxSpeed);
    if (retract) return this.reject("retract", t, peakSpeed, accel, entry);
    if (peakSpeed < (entry ? o.entryMinPeakSpeed : o.minPeakSpeed)) return this.reject("slow", t, peakSpeed, accel, entry);
    if (!entry && accel < o.minAccel) return this.reject("gradual", t, peakSpeed, accel, entry);

    this.lastPunch = { v: this.peakV, t };
    // 쿨다운은 펀치로 인정한 뒤에만 건다. 무시한 스윙(거두기 등) 뒤에도 걸면 연타에서 다음 펀치의 가속 구간을 가려
    // 최고 속도 뒤에야 스윙이 시작되고, 가속도가 음수로 나와 '완만함'으로 무시되는 일이 계속 이어진다
    this.cooldownUntil = t + o.cooldownS;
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
  /** 평활화된 주먹 점수 0~1 */
  fistScore: number;
  /** 이번 프레임의 주먹 분석 (튜닝용), 손이 없으면 null */
  fistAnalysis: FistAnalysis | null;
  /** 현재 속도 m/s */
  speed: number;
  swinging: boolean;
  /** 이번 프레임에 확정된 펀치 */
  punch: PunchEvent | null;
  /** 가장 최근에 펀치로 치지 않은 스윙 (튜닝용) */
  lastRejection: PunchRejection | null;
}

/**
 * 파이프라인에서 쓰기 위한 묶음.
 * 추적하는 손이 바뀌면(왼손↔오른손) 위치가 순간이동한 것처럼 보여 가짜 펀치가 생기므로 초기화한다.
 */
export class PunchTracker {
  readonly fist: FistDetector;
  readonly velocity: HandVelocityEstimator;
  readonly detector: PunchDetector;
  private handedness: "Left" | "Right" | null = null;
  /** 마지막으로 본 손 (사라질 때 화면 밖으로 나갔는지 판단용) */
  private lastSeen: { landmarks: Vec2[]; velocity: Vec3 | null } | null = null;

  constructor(
    opts: { fist?: Partial<FistOptions>; velocity?: Partial<VelocityOptions>; punch?: Partial<PunchOptions> } = {},
  ) {
    this.fist = new FistDetector(opts.fist);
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
      const exited = this.lastSeen?.velocity ? isLeavingFrame(this.lastSeen.landmarks, this.lastSeen.velocity) : false;
      this.handedness = null;
      this.lastSeen = null;
      this.fist.reset();
      this.velocity.reset();
      const punch = this.detector.lost(tS, exited);
      return {
        fist: false,
        fistScore: 0,
        fistAnalysis: null,
        speed: 0,
        swinging: false,
        punch,
        lastRejection: this.detector.lastRejection,
      };
    }

    if (this.handedness !== null && this.handedness !== hand.handedness) {
      this.fist.reset();
      this.velocity.reset();
      this.detector.reset();
      this.lastSeen = null;
    }
    this.handedness = hand.handedness;

    const fist = this.fist.update(hand.world, tS);
    const velocity = this.velocity.update(hand.landmarks, video, tS);
    const punch = velocity ? this.detector.push({ t: tS, velocity, screen, fist }) : null;
    this.lastSeen = { landmarks: hand.landmarks, velocity };

    return {
      fist,
      fistScore: this.fist.score,
      fistAnalysis: this.fist.analysis,
      speed: this.detector.speed,
      swinging: this.detector.state === "swing",
      punch,
      lastRejection: this.detector.lastRejection,
    };
  }

  reset(): void {
    this.handedness = null;
    this.lastSeen = null;
    this.fist.reset();
    this.velocity.reset();
    this.detector.reset();
  }
}

/** 손 랜드마크가 화면 가장자리에서 이 거리(정규화) 안에 있으면 가장자리에 걸린 것으로 본다 */
const EDGE_MARGIN = 0.03;

/**
 * 손이 화면 밖으로 나가는 중인지.
 * 랜드마크가 가장자리에 걸려 있고, 속도의 절반 이상이 그 가장자리 쪽을 향하면 나가는 것으로 본다.
 * (정권처럼 카메라 쪽으로 다가오다 손이 커져서 가장자리에 닿는 경우는 z 성분이 커서 제외된다)
 */
export function isLeavingFrame(landmarks: Vec2[], velocity: Vec3): boolean {
  if (landmarks.length === 0) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of landmarks) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  let toward = 0;
  if (minX < EDGE_MARGIN) toward = Math.max(toward, -velocity.x);
  if (maxX > 1 - EDGE_MARGIN) toward = Math.max(toward, velocity.x);
  if (minY < EDGE_MARGIN) toward = Math.max(toward, -velocity.y);
  if (maxY > 1 - EDGE_MARGIN) toward = Math.max(toward, velocity.y);
  const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
  return speed > 0 && toward > 0.5 * speed;
}
