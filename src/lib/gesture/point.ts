import type { FingerName } from "./fist";

/**
 * 가리키기 판정: 검지만 펴고 중지·약지·새끼는 접은 자세. 엄지는 보지 않는다.
 *
 * 입력은 analyzeFist(...).curls (손가락별 접힘 0~1).
 * 점수 = min(1 - 검지, 중지, 약지, 새끼) 라서 가장 어긋난 손가락이 점수를 정한다.
 * 점수 평활화는 하지 않고, 히스테리시스 + 유지 시간으로만 ON/OFF 를 정한다.
 */

export type Curls = Record<FingerName, number>;

export interface PointOptions {
  /** 점수가 이 값 이상이면 켜짐 후보 */
  enter: number;
  /** 점수가 이 값 이하면 꺼짐 후보 (enter 와의 간격이 히스테리시스) */
  exit: number;
  /** 켜짐 조건이 이 시간(초) 동안 이어져야 켜진다 */
  enterHoldS: number;
  /** 꺼짐 조건이 이 시간(초) 동안 이어져야 꺼진다 */
  exitHoldS: number;
  /** 프레임 간격이 이보다 길면 이전 상태를 버린다 */
  maxGapS: number;
}

export const DEFAULT_POINT_OPTIONS: PointOptions = {
  enter: 0.6,
  exit: 0.4,
  enterHoldS: 0.05,
  exitHoldS: 0.08,
  maxGapS: 0.25,
};

/** min(1 - index, middle, ring, pinky). 엄지는 보지 않는다 */
export function pointScore(curls: Curls): number {
  return Math.min(1 - curls.index, curls.middle, curls.ring, curls.pinky);
}

export interface PointUpdate {
  pointing: boolean;
  /** 이번 프레임에 켜졌다 */
  started: boolean;
  /** 이번 프레임에 꺼졌다 */
  ended: boolean;
  /** 이번 프레임 점수 (손이 없으면 0) */
  score: number;
}

/**
 * 가리키기 ON/OFF.
 *
 * OFF → ON: 점수 ≥ enter 인 상태가 enterHoldS 동안 이어질 때
 * ON → OFF: 점수 ≤ exit 인 상태가 exitHoldS 동안 이어질 때. 손이 없으면 즉시.
 * 두 값 사이에서는 지금 상태를 유지한다.
 */
export class PointDetector {
  private readonly opts: PointOptions;
  private on = false;
  private pendingSince: number | null = null;
  private lastT: number | null = null;
  private lastScore = 0;

  constructor(opts: Partial<PointOptions> = {}) {
    this.opts = { ...DEFAULT_POINT_OPTIONS, ...opts };
  }

  /**
   * @param curls analyzeFist(...).curls, 손이 없으면 null (즉시 OFF)
   * @param tS 프레임 촬영 시각(초)
   */
  update(curls: Curls | null, tS: number): PointUpdate {
    const o = this.opts;
    if (this.lastT !== null && (tS - this.lastT > o.maxGapS || tS < this.lastT)) this.reset();
    this.lastT = tS;

    if (!curls) {
      const ended = this.on;
      this.on = false;
      this.pendingSince = null;
      this.lastScore = 0;
      return { pointing: false, started: false, ended, score: 0 };
    }

    const score = pointScore(curls);
    this.lastScore = score;

    const wantsToggle = this.on ? score <= o.exit : score >= o.enter;
    if (!wantsToggle) {
      this.pendingSince = null;
      return { pointing: this.on, started: false, ended: false, score };
    }

    this.pendingSince ??= tS;
    if (tS - this.pendingSince >= (this.on ? o.exitHoldS : o.enterHoldS)) {
      this.on = !this.on;
      this.pendingSince = null;
      return { pointing: this.on, started: this.on, ended: !this.on, score };
    }
    return { pointing: this.on, started: false, ended: false, score };
  }

  get pointing(): boolean {
    return this.on;
  }

  /** 마지막 점수, 없으면 0 */
  get score(): number {
    return this.lastScore;
  }

  reset(): void {
    this.on = false;
    this.pendingSince = null;
    this.lastT = null;
    this.lastScore = 0;
  }
}
