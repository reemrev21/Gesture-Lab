import { universe } from "./config";
import { clamp } from "./vec";

/**
 * 처음 본 손 크기를 기준으로 한 상대 깊이.
 * 손바닥이 커지면(카메라에 다가오면) 음수 — 화면 안쪽으로 들어간다.
 */
export class RelativeDepth {
  private samples: number[] = [];
  private baseline: number | null = null;
  private last = 0;

  update(palmWidthPx: number): number {
    const O = universe.depth;
    if (!Number.isFinite(palmWidthPx) || palmWidthPx <= 0) return this.last;
    if (this.baseline === null) {
      this.samples.push(palmWidthPx);
      if (this.samples.length >= O.baselineSamples) {
        const s = [...this.samples].sort((a, b) => a - b);
        const m = s.length >> 1;
        this.baseline = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
      }
      return this.last;
    }
    this.last = clamp(-O.gain * Math.log(palmWidthPx / this.baseline), O.min, O.max);
    return this.last;
  }

  reset(): void {
    this.samples = [];
    this.baseline = null;
    this.last = 0;
  }
}
