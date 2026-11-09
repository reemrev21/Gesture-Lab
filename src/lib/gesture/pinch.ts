/**
 * 집게(엄지+검지) 잡기/놓기 상태 머신.
 *
 * 입력은 `features.pinchRatio` (0.1~0.2 집음, 0.6+ 벌림) 또는 손이 없을 때 null.
 * - open → held: 비율이 `close` 아래로 `frames` 프레임 연속
 * - held → open: 비율이 `open` 위로 `releaseFrames`(없으면 `frames`) 프레임 연속 (히스테리시스)
 * - held 중 손이 사라지면 `graceMs` 동안 유지, 넘기면 `lost` 로 놓음
 */

export interface PinchOptions {
  /** 이 값 아래면 "닫힘" */
  close: number;
  /** 이 값 위면 "열림" */
  open: number;
  /** 잡기 전이에 필요한 연속 프레임 수 */
  frames: number;
  /**
   * 놓기 전이에 필요한 연속 프레임 수. 없으면 `frames` 와 같다.
   * 손이 빠르게 움직여 손끝 좌표가 한두 프레임 튀어도 놓지 않게 하려면 잡기보다 크게 준다.
   */
  releaseFrames?: number;
  /** 들고 있는데 손이 사라졌을 때 기다리는 시간(ms) */
  graceMs: number;
}

export const DEFAULT_PINCH_OPTIONS: PinchOptions = {
  close: 0.25,
  open: 0.4,
  frames: 2,
  graceMs: 300,
};

export type PinchReleaseReason = "released" | "lost";

export interface PinchUpdate {
  held: boolean;
  /** 이번 프레임에 open → held 전이가 일어남 */
  grabbed: boolean;
  /** 이번 프레임에 held → open 전이가 일어남 (이유) */
  released: PinchReleaseReason | null;
}

export class PinchTracker {
  private readonly options: PinchOptions;
  private held = false;
  private streak = 0;
  /** 손을 마지막으로 본 시각. grace 는 여기서부터 잰다 */
  private lastSeen = 0;

  constructor(options: Partial<PinchOptions> = {}) {
    this.options = { ...DEFAULT_PINCH_OPTIONS, ...options };
  }

  /** @param ratio features.pinchRatio 값, 손이 없으면 null. @param tMs 단조 증가 시각(ms) */
  update(ratio: number | null, tMs: number): PinchUpdate {
    const { close, open, frames, releaseFrames, graceMs } = this.options;

    if (ratio === null) {
      if (!this.held) {
        this.streak = 0;
        return { held: false, grabbed: false, released: null };
      }
      if (tMs - this.lastSeen >= graceMs) {
        this.held = false;
        this.streak = 0;
        return { held: false, grabbed: false, released: "lost" };
      }
      return { held: true, grabbed: false, released: null };
    }

    this.lastSeen = tMs;

    if (!this.held) {
      this.streak = ratio < close ? this.streak + 1 : 0;
      if (this.streak >= frames) {
        this.held = true;
        this.streak = 0;
        return { held: true, grabbed: true, released: null };
      }
      return { held: false, grabbed: false, released: null };
    }

    this.streak = ratio > open ? this.streak + 1 : 0;
    if (this.streak >= (releaseFrames ?? frames)) {
      this.held = false;
      this.streak = 0;
      return { held: false, grabbed: false, released: "released" };
    }
    return { held: true, grabbed: false, released: null };
  }

  reset(): void {
    this.held = false;
    this.streak = 0;
    this.lastSeen = 0;
  }
}
