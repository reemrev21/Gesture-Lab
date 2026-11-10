/**
 * 값 하나(각도, 높이 …)의 빠른 한 번 움직임을 "스트로크" 로 잘라 낸다.
 * 속도가 startSpeed 를 넘으면 시작, 최고 속도의 endRatio 아래로 떨어지거나 방향이 꺾이거나 너무 길어지면 끝.
 * 인정 여부는 가리지 않는다. 그건 쓰는 쪽(shoo.ts)이 한다.
 */

export interface StrokeOptions {
  /** 이 속도(값/초)를 넘으면 시작 */
  startSpeed: number;
  /** 속도가 최고 속도의 이 비율 아래로 떨어지면 끝 */
  endRatio: number;
  /** 이 시간(초)을 넘으면 끊는다 */
  maxDurationS: number;
  /** 속도 EMA 계수 (1 = 평활화 없음) */
  smoothing: number;
  /** 샘플 간격이 이보다 길면 이전 샘플과 진행 중인 스트로크를 버린다 */
  maxGapS: number;
}

export interface ScalarStroke {
  dir: -1 | 1;
  /** 최고 속도 (값/초, 양수) */
  peak: number;
  /** 시작 직전 값 → 끝 값 */
  from: number;
  to: number;
  /** 함께 넣은 보조 값의 시작 직전 → 끝 */
  auxFrom: number;
  auxTo: number;
  startT: number;
  t: number;
}

interface Sample {
  t: number;
  value: number;
  aux: number;
}

interface Swing {
  dir: -1 | 1;
  peak: number;
  from: number;
  auxFrom: number;
  startT: number;
}

export class StrokeDetector {
  private prev: Sample | null = null;
  private v: number | null = null;
  private swing: Swing | null = null;

  constructor(private readonly opts: StrokeOptions) {}

  get active(): boolean {
    return this.swing !== null;
  }

  /** 진행 중인 스트로크를 지금 값까지로 본 모습. 끝나기 전에 미리 판정하려는 쪽이 읽는다 */
  get progress(): ScalarStroke | null {
    const w = this.swing;
    const p = this.prev;
    if (!w || !p) return null;
    return { dir: w.dir, peak: w.peak, from: w.from, to: p.value, auxFrom: w.auxFrom, auxTo: p.aux, startT: w.startT, t: p.t };
  }

  push(t: number, value: number, aux = 0): ScalarStroke | null {
    const o = this.opts;
    const prev = this.prev;
    if (prev && (t - prev.t > o.maxGapS || t <= prev.t)) {
      this.reset();
      this.prev = { t, value, aux };
      return null;
    }
    this.prev = { t, value, aux };
    if (!prev) return null;

    const raw = (value - prev.value) / (t - prev.t);
    const v = this.v === null ? raw : this.v + (raw - this.v) * o.smoothing;
    this.v = v;

    let ended: ScalarStroke | null = null;
    const w = this.swing;
    if (w) {
      const along = v * w.dir;
      if (along > w.peak) w.peak = along;
      const tooLong = t - w.startT > o.maxDurationS;
      if (along < w.peak * o.endRatio || tooLong) {
        // 느려지거나 꺾여서 끝났으면 이번 샘플은 스트로크 밖이다
        const last = tooLong ? { value, aux } : prev;
        ended = { dir: w.dir, peak: w.peak, from: w.from, to: last.value, auxFrom: w.auxFrom, auxTo: last.aux, startT: w.startT, t };
        this.swing = null;
      }
    }
    // 평활화된 속도는 손이 멈춘 뒤에도 꼬리가 남는다. 이번 샘플이 실제로 그 방향으로 빠를 때만 시작한다
    if (!this.swing && Math.abs(v) >= o.startSpeed && raw * Math.sign(v) >= o.startSpeed) {
      this.swing = { dir: v < 0 ? -1 : 1, peak: Math.abs(v), from: prev.value, auxFrom: prev.aux, startT: t };
    }
    return ended;
  }

  reset(): void {
    this.prev = null;
    this.v = null;
    this.swing = null;
  }
}
