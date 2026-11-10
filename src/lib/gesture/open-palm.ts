import type { Curls } from "./point";

/**
 * 편 손 판정: 검지·중지·약지·새끼를 모두 편 자세. 엄지는 보지 않는다.
 *
 * 입력은 analyzeFist(...).curls (손가락별 접힘 0~1).
 * 점수 = 1 − (가장 많이 접힌 손가락의 접힘) 이라서 손가락 하나만 접혀도 점수가 떨어진다.
 * 가리키기(point.ts)와 같은 방식으로 히스테리시스 + 유지 시간만 쓴다.
 */

export interface OpenPalmOptions {
  /** 점수가 이 값 이상이면 켜짐 후보 */
  enter: number;
  /** 점수가 이 값 이하면 꺼짐 후보 */
  exit: number;
  /** 켜짐 조건이 이 시간(초) 동안 이어져야 켜진다 */
  enterHoldS: number;
  /** 꺼짐 조건이 이 시간(초) 동안 이어져야 꺼진다 */
  exitHoldS: number;
  /** 프레임 간격이 이보다 길면 이전 상태를 버린다 */
  maxGapS: number;
}

export const DEFAULT_OPEN_PALM_OPTIONS: OpenPalmOptions = {
  enter: 0.6,
  exit: 0.4,
  enterHoldS: 0.05,
  exitHoldS: 0.08,
  maxGapS: 0.25,
};

/** 1 − max(index, middle, ring, pinky) */
export function openScore(curls: Curls): number {
  return 1 - Math.max(curls.index, curls.middle, curls.ring, curls.pinky);
}

export interface OpenPalmUpdate {
  open: boolean;
  /** 이번 프레임에 켜졌다 */
  started: boolean;
  /** 이번 프레임에 꺼졌다 */
  ended: boolean;
  /** 이번 프레임 점수 (손이 없으면 0) */
  score: number;
}

export class OpenPalmDetector {
  private readonly opts: OpenPalmOptions;
  private on = false;
  private pendingSince: number | null = null;
  private lastT: number | null = null;
  private lastScore = 0;

  constructor(opts: Partial<OpenPalmOptions> = {}) {
    this.opts = { ...DEFAULT_OPEN_PALM_OPTIONS, ...opts };
  }

  /**
   * @param curls analyzeFist(...).curls, 손이 없으면 null (즉시 OFF)
   * @param tS 프레임 촬영 시각(초)
   */
  update(curls: Curls | null, tS: number): OpenPalmUpdate {
    const o = this.opts;
    if (this.lastT !== null && (tS - this.lastT > o.maxGapS || tS < this.lastT)) this.reset();
    this.lastT = tS;

    if (!curls) {
      const ended = this.on;
      this.on = false;
      this.pendingSince = null;
      this.lastScore = 0;
      return { open: false, started: false, ended, score: 0 };
    }

    const score = openScore(curls);
    this.lastScore = score;

    const wantsToggle = this.on ? score <= o.exit : score >= o.enter;
    if (!wantsToggle) {
      this.pendingSince = null;
      return { open: this.on, started: false, ended: false, score };
    }

    this.pendingSince ??= tS;
    if (tS - this.pendingSince >= (this.on ? o.exitHoldS : o.enterHoldS)) {
      this.on = !this.on;
      this.pendingSince = null;
      return { open: this.on, started: this.on, ended: !this.on, score };
    }
    return { open: this.on, started: false, ended: false, score };
  }

  get open(): boolean {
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
