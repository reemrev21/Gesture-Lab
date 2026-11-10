import { universe } from "./config";

/** 시뮬레이션 텍스처 한 변. 입자 수 20,736 / 50,176 / 99,856 */
export const TIERS = [144, 224, 316] as const;

/**
 * 기기 성능에 맞춰 입자 수 단계를 고른다.
 * 처음 probeS 동안 프레임 시간을 재서 한 번 올리거나 내리고, 그 뒤로는 내리기만 한다 (오르내림 반복 방지).
 * stallMs 넘는 프레임(탭 전환 등)은 세지 않는다.
 */
export class QualityGovernor {
  tier: number;
  private probe: number[] | null = [];
  private probedS = 0;
  private ema = 0;
  private slowS = 0;

  constructor(
    startTier: number = universe.quality.startTier,
    private readonly o: typeof universe.quality = universe.quality,
  ) {
    this.tier = Math.min(TIERS.length - 1, Math.max(0, Math.round(startTier)));
  }

  /** 프레임 시간(초)을 하나 넣는다. 단계가 바뀌면 새 단계, 아니면 null */
  sample(dtS: number): number | null {
    const ms = dtS * 1000;
    if (!(ms > 0) || ms > this.o.stallMs) return null;

    if (this.probe) {
      this.probe.push(ms);
      this.probedS += dtS;
      if (this.probedS < this.o.probeS) return null;
      const sorted = this.probe.sort((a, b) => a - b);
      const median = sorted[sorted.length >> 1];
      this.probe = null;
      this.ema = median;
      if (median < this.o.upBelowMs) return this.move(1);
      if (median > this.o.downAboveMs) return this.move(-1);
      return null;
    }

    this.ema += (ms - this.ema) * 0.1;
    if (this.ema > this.o.downAboveMs) {
      this.slowS += dtS;
      if (this.slowS >= this.o.downHoldS) {
        this.slowS = 0;
        return this.move(-1);
      }
    } else {
      this.slowS = 0;
    }
    return null;
  }

  private move(by: number): number | null {
    const next = Math.min(TIERS.length - 1, Math.max(0, this.tier + by));
    if (next === this.tier) return null;
    this.tier = next;
    this.ema = (this.o.upBelowMs + this.o.downAboveMs) / 2;
    return next;
  }
}
