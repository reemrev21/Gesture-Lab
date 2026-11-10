import type { Vec2, Vec3 } from "./types";

/**
 * 쓸기 판정 (쓸기와 뒤집기 006).
 *
 * 편 손이 빠르게 옆으로 움직인 한 번을 "스트로크" 로 잘라 내고, 넘기려는 동작인지 이유와 함께 가린다.
 * 흐름은 PunchDetector(punch.ts) 를 본떴다: 속도가 startSpeed 를 넘으면 시작, 최고 속도의 endRatio 아래로
 * 떨어지거나 방향이 꺾이거나 너무 길어지면 끝. 속도는 화면 평면(x·y)만 쓴다.
 *
 * 판정 순서: 되돌림 → 느림 → 완만 → 비스듬 → 짧음 → 넘김. 넘김만 쿨다운과 "직전 넘김" 을 갱신한다.
 */

export interface SwipeOptions {
  /** 스윙 시작에 필요한 |facing| (손을 돌리는 중에는 손바닥 폭이 줄어 속도가 부풀기 때문) */
  minFacing: number;
  /** 이 속도(m/s)를 넘으면 스윙 시작 */
  startSpeed: number;
  /** 속도가 최고 속도의 이 비율 아래로 떨어지면 끝 */
  endRatio: number;
  /** 최고 속도가 이보다 낮으면 "느림" */
  minPeakSpeed: number;
  /** 시작 직전부터 최고 속도까지의 가속(m/s²)이 이보다 낮으면 "완만" */
  minAccel: number;
  /** 가로 이동이 세로 이동의 이 배수보다 작으면 "비스듬" */
  horizontalRatio: number;
  /** 가로 이동(m)이 이보다 짧으면 "짧음" */
  minDistance: number;
  /** 스윙이 이 시간(초)을 넘으면 끊는다 */
  maxDurationS: number;
  /** 넘김이 끝나고 이 시간(초) 안에 반대 방향으로 시작한 스트로크는 "되돌림" */
  returnWindowS: number;
  /** 넘김 뒤 이 시간(초) 동안은 새 스윙을 시작하지 않는다 */
  cooldownS: number;
  /** 속도 크기 상한 (추적 튐 방지) */
  maxSpeed: number;
  /** 속도 EMA 계수 (1 = 평활화 없음) */
  smoothing: number;
  /** 샘플 간격이 이보다 길면 이전 샘플을 버리고, 스윙 중이면 끝낸다 */
  maxGapS: number;
}

export const DEFAULT_SWIPE_OPTIONS: SwipeOptions = {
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
};

export type StrokeVerdict = "swipe" | "return" | "slow" | "gradual" | "diagonal" | "short";

export interface SwipeSample {
  /** 프레임 촬영 시각(초) */
  t: number;
  /** 영상 기준 손 속도 m/s (HandVelocityEstimator). z 는 쓰지 않는다 */
  velocity: Vec3;
  /** 화면(거울)에 보이는 손바닥 중심, 뷰포트 픽셀. 방향은 이 경로로 정한다 */
  screen: Vec2;
  open: boolean;
  /** 평활화한 손바닥 facing */
  facing: number;
  /** 다른 동작(돌리기)이 이 손을 쓰고 있다 */
  blocked: boolean;
}

export interface Stroke {
  verdict: StrokeVerdict;
  /** 화면에서 본 방향 */
  dir: "left" | "right";
  peakSpeed: number;
  /** m/s² */
  accel: number;
  /** 가로 이동 m */
  distance: number;
  durationS: number;
  facingAtPeak: number;
  /** 끝난 시각(초) */
  t: number;
}

interface Swing {
  startT: number;
  base: { speed: number; t: number };
  peak: number;
  peakT: number;
  peakV: Vec2;
  facingAtPeak: number;
  dx: number;
  dy: number;
  screen0: Vec2;
  screen1: Vec2;
}

export class SwipeDetector {
  private readonly opts: SwipeOptions;
  private v: Vec2 | null = null;
  private prev: { t: number; speed: number } | null = null;
  private swing: Swing | null = null;
  private cooldownUntil = -Infinity;
  private lastSwipe: { dir: Stroke["dir"]; t: number } | null = null;

  constructor(opts: Partial<SwipeOptions> = {}) {
    this.opts = { ...DEFAULT_SWIPE_OPTIONS, ...opts };
  }

  push(s: SwipeSample): Stroke | null {
    const o = this.opts;
    let ended: Stroke | null = null;

    if (this.prev && (s.t - this.prev.t > o.maxGapS || s.t < this.prev.t)) {
      if (this.swing) ended = this.finish(this.prev.t);
      this.v = null;
      this.prev = null;
    }

    const raw = clampMagnitude({ x: s.velocity.x, y: s.velocity.y }, o.maxSpeed);
    const v = this.v === null ? raw : { x: this.v.x + (raw.x - this.v.x) * o.smoothing, y: this.v.y + (raw.y - this.v.y) * o.smoothing };
    this.v = v;
    const speed = Math.hypot(v.x, v.y);
    const dt = this.prev ? s.t - this.prev.t : 1 / 30;
    const prev = this.prev;
    this.prev = { t: s.t, speed };

    if (!this.swing) {
      if (
        ended === null &&
        s.open &&
        !s.blocked &&
        Math.abs(s.facing) >= o.minFacing &&
        s.t >= this.cooldownUntil &&
        speed >= o.startSpeed
      ) {
        this.swing = {
          startT: s.t,
          base: prev ?? { speed: 0, t: s.t - 1 / 30 },
          peak: speed,
          peakT: s.t,
          peakV: v,
          facingAtPeak: s.facing,
          dx: v.x * dt,
          dy: v.y * dt,
          screen0: s.screen,
          screen1: s.screen,
        };
      }
      return ended;
    }

    const w = this.swing;
    w.dx += v.x * dt;
    w.dy += v.y * dt;
    w.screen1 = s.screen;
    if (speed > w.peak) {
      w.peak = speed;
      w.peakT = s.t;
      w.peakV = v;
      w.facingAtPeak = s.facing;
    }
    const reversed = v.x * w.peakV.x + v.y * w.peakV.y <= 0;
    if (speed < w.peak * o.endRatio || reversed || s.t - w.startT > o.maxDurationS) {
      return this.finish(s.t);
    }
    return null;
  }

  /** 손을 놓쳤다. 스윙 중이었으면 지금까지로 판정한다 */
  lost(t: number): Stroke | null {
    const out = this.swing ? this.finish(t) : null;
    this.v = null;
    this.prev = null;
    return out;
  }

  get state(): "idle" | "swing" {
    return this.swing ? "swing" : "idle";
  }

  /** 평활화한 현재 속도 m/s */
  get speed(): number {
    return this.v ? Math.hypot(this.v.x, this.v.y) : 0;
  }

  reset(): void {
    this.v = null;
    this.prev = null;
    this.swing = null;
    this.cooldownUntil = -Infinity;
    this.lastSwipe = null;
  }

  private finish(t: number): Stroke {
    const o = this.opts;
    const w = this.swing!;
    this.swing = null;
    const dir: Stroke["dir"] = w.screen1.x - w.screen0.x < 0 ? "left" : "right";
    const accel = (w.peak - w.base.speed) / Math.max(w.peakT - w.base.t, 1e-3);
    const distance = Math.abs(w.dx);

    let verdict: StrokeVerdict;
    if (this.lastSwipe && w.startT - this.lastSwipe.t <= o.returnWindowS && dir !== this.lastSwipe.dir) {
      verdict = "return";
    } else if (w.peak < o.minPeakSpeed) {
      verdict = "slow";
    } else if (accel < o.minAccel) {
      verdict = "gradual";
    } else if (Math.abs(w.dx) < o.horizontalRatio * Math.abs(w.dy)) {
      verdict = "diagonal";
    } else if (distance < o.minDistance) {
      verdict = "short";
    } else {
      verdict = "swipe";
      this.cooldownUntil = t + o.cooldownS;
      this.lastSwipe = { dir, t };
    }

    return {
      verdict,
      dir,
      peakSpeed: w.peak,
      accel,
      distance,
      durationS: t - w.startT,
      facingAtPeak: w.facingAtPeak,
      t,
    };
  }
}

function clampMagnitude(v: Vec2, max: number): Vec2 {
  const m = Math.hypot(v.x, v.y);
  return m > max ? { x: (v.x / m) * max, y: (v.y / m) * max } : v;
}
