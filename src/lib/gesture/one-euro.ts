import type { Vec2 } from "./types";

/**
 * One Euro Filter (Casiez et al., CHI 2012)
 * - 천천히 움직일 때: cutoff 가 낮아져 떨림(jitter)을 강하게 제거
 * - 빠르게 움직일 때: cutoff 가 높아져 지연(lag)을 줄임
 *
 * 튜닝 순서: beta=0 으로 두고 손을 멈춘 상태에서 떨림이 사라질 때까지 minCutoff 를 낮춘다.
 * 그다음 빠르게 움직이며 지연이 거슬리지 않을 때까지 beta 를 올린다.
 * (기본값은 픽셀 단위 입력 기준)
 */
export interface OneEuroParams {
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

export const DEFAULT_ONE_EURO: OneEuroParams = {
  minCutoff: 1.0,
  beta: 0.007,
  dCutoff: 1.0,
};

function smoothingFactor(dtSec: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * dtSec;
  return r / (r + 1);
}

export class OneEuroFilter {
  private prev: number | null = null;
  private dPrev = 0;
  private tPrev = 0;

  constructor(private params: OneEuroParams = DEFAULT_ONE_EURO) {}

  /** @param tMs 타임스탬프(ms). 단조 증가해야 한다. */
  filter(value: number, tMs: number): number {
    if (this.prev === null) {
      this.prev = value;
      this.tPrev = tMs;
      this.dPrev = 0;
      return value;
    }

    const dt = (tMs - this.tPrev) / 1000;
    if (dt <= 0) return this.prev;

    const { minCutoff, beta, dCutoff } = this.params;
    const dx = (value - this.prev) / dt;
    const aD = smoothingFactor(dt, dCutoff);
    const dHat = aD * dx + (1 - aD) * this.dPrev;

    const cutoff = minCutoff + beta * Math.abs(dHat);
    const a = smoothingFactor(dt, cutoff);
    const hat = a * value + (1 - a) * this.prev;

    this.prev = hat;
    this.dPrev = dHat;
    this.tPrev = tMs;
    return hat;
  }

  reset(): void {
    this.prev = null;
    this.dPrev = 0;
  }
}

export class OneEuroFilter2D {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;

  constructor(params: OneEuroParams = DEFAULT_ONE_EURO) {
    this.fx = new OneEuroFilter(params);
    this.fy = new OneEuroFilter(params);
  }

  filter(p: Vec2, tMs: number): Vec2 {
    return { x: this.fx.filter(p.x, tMs), y: this.fy.filter(p.y, tMs) };
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}
