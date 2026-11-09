import { OneEuroFilter, type OneEuroParams } from "./one-euro";
import { DEFAULT_PINCH_OPTIONS, PinchTracker, type PinchOptions } from "./pinch";
import { HANDS, type Hand } from "./two-hand";
import type { Size, Vec2 } from "./types";

/**
 * 두 손 확대 (007): 두 손 모두 집게면 "잡음"이고, 잡은 채로 벌리거나 모으면 배율이 바뀐다.
 * 놓으면 그 배율에서 멈추고, 다시 잡을 때마다 기준을 새로 잡아 화면이 튀지 않는다.
 *
 * 연구의 본론은 두 손이 가까워질 때 인식이 흔들리는 거리다. 한 손을 놓치거나(끊김),
 * 두 손이 같은 손으로 분류되거나(같은 손), 잡는 중 집게가 잠깐 풀렸다 돌아오는(깜빡임)
 * 순간의 두 손 거리를 기록해서, 어느 거리 안쪽을 못 믿는지 띠로 본다.
 *
 * 거리 단위: 두 손바닥 중심(영상 정규화 좌표)의 거리를 영상 폭으로 나눈 값. 0 = 붙음, 1 = 영상 폭.
 * 창 크기와 무관해서 다른 실험의 안전 거리로 그대로 쓸 수 있다.
 */

export type ZoomRecordKind = "drop" | "duplicate" | "flicker";

export interface ZoomRecord {
  kind: ZoomRecordKind;
  /** 흔들린 순간의 두 손 거리 (영상 폭 단위) */
  distance: number;
  /** 기록 시각 (ms, 인식 시계) */
  t: number;
}

export interface ZoomHandInput {
  visible: boolean;
  /** 손바닥 중심의 영상 정규화 좌표. 안 보이면 null */
  norm: Vec2 | null;
  /** 집게 비율. 안 보이면 null */
  pinchRatio: number | null;
}

export interface ZoomInput {
  Left: ZoomHandInput;
  Right: ZoomHandInput;
  /** 두 손이 같은 손으로 분류됐는지 */
  duplicate: boolean;
}

export interface ZoomHandState {
  pinched: boolean;
  ratio: number | null;
}

/** total 은 상한과 무관하게 누적된 전체 기록 수. 화면이 "새 기록이 생겼다"를 아는 기준 */
export interface ZoomCounts {
  drop: number;
  duplicate: number;
  flicker: number;
  total: number;
}

export interface ZoomFrame {
  scale: number;
  grabbing: boolean;
  /** 두 손 거리 (필터 후). 한 손이라도 안 보이면 null */
  distance: number | null;
  byHand: Record<Hand, ZoomHandState>;
  records: readonly ZoomRecord[];
  counts: ZoomCounts;
}

export interface ZoomOptions {
  min: number;
  max: number;
  /** 잡는 순간 기준 거리의 하한. 붙은 채로 잡아도 나누기가 폭주하지 않게 */
  dMin: number;
  /** 놓았다가 이 안에 다시 잡으면 깜빡임 */
  flickerMs: number;
  /** 사라진 손의 마지막 위치가 영상 가장자리 이 폭 안이면 "나감"으로 보고 끊김으로 세지 않는다 */
  edgeMargin: number;
  maxRecords: number;
  distanceFilter: OneEuroParams;
  pinch: PinchOptions;
}

export const DEFAULT_ZOOM_OPTIONS: ZoomOptions = {
  min: 1,
  max: 4,
  dMin: 0.05,
  flickerMs: 300,
  edgeMargin: 0.1,
  maxRecords: 200,
  // beta 는 커서 필터의 픽셀 단위 값(0.007)을 영상 폭 단위로 환산한 것(×1280 ≈ 9). 움직일 때만 컷오프를 올린다
  distanceFilter: { minCutoff: 1.0, beta: 9, dCutoff: 1.0 },
  pinch: DEFAULT_PINCH_OPTIONS,
};

export function emptyZoomFrame(): ZoomFrame {
  return {
    scale: 1,
    grabbing: false,
    distance: null,
    byHand: { Left: { pinched: false, ratio: null }, Right: { pinched: false, ratio: null } },
    records: [],
    counts: { drop: 0, duplicate: 0, flicker: 0, total: 0 },
  };
}

/** 두 정규화 좌표의 거리를 영상 폭 단위로. 세로는 종횡비로 보정한다 */
export function handDistance(a: Vec2, b: Vec2, video: Size): number {
  const dx = (a.x - b.x) * video.width;
  const dy = (a.y - b.y) * video.height;
  return Math.sqrt(dx * dx + dy * dy) / video.width;
}

/** 기록 거리의 [lo, hi] 백분위 (선형 보간). 3개 미만이면 null */
export function percentileBand(distances: readonly number[], lo = 0.1, hi = 0.9): [number, number] | null {
  if (distances.length < 3) return null;
  const sorted = [...distances].sort((a, b) => a - b);
  const pick = (p: number) => {
    const idx = p * (sorted.length - 1);
    const i = Math.floor(idx);
    const f = idx - i;
    return i + 1 < sorted.length ? sorted[i] + (sorted[i + 1] - sorted[i]) * f : sorted[i];
  };
  return [pick(lo), pick(hi)];
}

interface Prev {
  visible: Record<Hand, boolean>;
  duplicate: boolean;
  /** 필터 후 거리 (배율·삼각형용) */
  distance: number | null;
  /** 필터 전 거리. 기록은 이 값을 써서 필터 지연만큼 멀리 찍히지 않게 한다 */
  raw: number | null;
  grabbing: boolean;
}

export class ZoomTracker {
  private readonly options: ZoomOptions;
  private readonly pinch: Record<Hand, PinchTracker>;
  private readonly filter: OneEuroFilter;
  private readonly lastNorm: Record<Hand, Vec2> = { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } };
  private records: ZoomRecord[] = [];
  private counts: ZoomCounts = { drop: 0, duplicate: 0, flicker: 0, total: 0 };
  private scale: number;
  private s0 = 1;
  private d0 = 1;
  /** 잡는 중 놓인 손. 같은 손이 flickerMs 안에 다시 잡으면 깜빡임 */
  private pending: { hand: Hand; t: number; distance: number } | null = null;
  private prev: Prev = { visible: { Left: false, Right: false }, duplicate: false, distance: null, raw: null, grabbing: false };

  constructor(options: Partial<ZoomOptions> = {}) {
    this.options = { ...DEFAULT_ZOOM_OPTIONS, ...options };
    this.pinch = { Left: new PinchTracker(this.options.pinch), Right: new PinchTracker(this.options.pinch) };
    this.filter = new OneEuroFilter(this.options.distanceFilter);
    this.scale = this.options.min;
  }

  update(input: ZoomInput, video: Size, tMs: number): ZoomFrame {
    const o = this.options;
    const { prev } = this;

    // 1. 손별 집게
    const pinch = {
      Left: this.pinch.Left.update(input.Left.visible ? input.Left.pinchRatio : null, tMs),
      Right: this.pinch.Right.update(input.Right.visible ? input.Right.pinchRatio : null, tMs),
    };
    for (const hand of HANDS) {
      const n = input[hand].norm;
      if (input[hand].visible && n) this.lastNorm[hand] = n;
    }

    // 2. 거리
    const bothVisible = input.Left.visible && input.Right.visible && video.width > 0;
    let distance: number | null = null;
    let raw: number | null = null;
    if (bothVisible && input.Left.norm && input.Right.norm) {
      raw = handDistance(input.Left.norm, input.Right.norm, video);
      distance = this.filter.filter(raw, tMs);
    } else {
      this.filter.reset();
    }

    // 3. 기록 — 거리는 직전 프레임의 것. 직전 거리가 없으면 기록할 것도 없다
    let duplicateNow = false;
    if (input.duplicate && !prev.duplicate && prev.raw !== null) {
      this.push({ kind: "duplicate", distance: prev.raw, t: tMs });
      duplicateNow = true;
    }
    const lost = HANDS.filter((hand) => prev.visible[hand] && !input[hand].visible);
    if (
      prev.visible.Left &&
      prev.visible.Right &&
      lost.length === 1 &&
      !duplicateNow &&
      prev.raw !== null &&
      !this.atEdge(this.lastNorm[lost[0]])
    ) {
      this.push({ kind: "drop", distance: prev.raw, t: tMs });
    }
    if (this.pending && tMs - this.pending.t > o.flickerMs) this.pending = null;
    if (prev.grabbing) {
      for (const hand of HANDS) {
        if (pinch[hand].released === "released") {
          const d = raw ?? prev.raw;
          if (d !== null) this.pending = { hand, t: tMs, distance: d };
        }
      }
    }
    if (this.pending && pinch[this.pending.hand].grabbed) {
      this.push({ kind: "flicker", distance: this.pending.distance, t: tMs });
      this.pending = null;
    }

    // 4. 잡음과 배율
    const grabbing = bothVisible && distance !== null && pinch.Left.held && pinch.Right.held && !input.duplicate;
    if (grabbing && distance !== null) {
      if (!prev.grabbing) {
        this.d0 = Math.max(distance, o.dMin);
        this.s0 = this.scale;
      }
      const s = Math.min(o.max, Math.max(o.min, (this.s0 * distance) / this.d0));
      if (s === o.min || s === o.max) {
        this.s0 = s;
        this.d0 = Math.max(distance, o.dMin);
      }
      this.scale = s;
    }

    this.prev = {
      visible: { Left: input.Left.visible, Right: input.Right.visible },
      duplicate: input.duplicate,
      distance,
      raw,
      grabbing,
    };

    // 5. 출력
    return {
      scale: this.scale,
      grabbing,
      distance,
      byHand: {
        Left: { pinched: pinch.Left.held, ratio: input.Left.visible ? input.Left.pinchRatio : null },
        Right: { pinched: pinch.Right.held, ratio: input.Right.visible ? input.Right.pinchRatio : null },
      },
      records: this.records,
      counts: { ...this.counts },
    };
  }

  reset(): void {
    this.records = [];
    this.counts = { drop: 0, duplicate: 0, flicker: 0, total: 0 };
    this.scale = this.options.min;
    this.s0 = this.options.min;
    this.d0 = 1;
    this.pending = null;
    this.prev = { visible: { Left: false, Right: false }, duplicate: false, distance: null, raw: null, grabbing: false };
    this.filter.reset();
    for (const hand of HANDS) this.pinch[hand].reset();
  }

  private push(record: ZoomRecord): void {
    this.records.push(record);
    if (this.records.length > this.options.maxRecords) this.records.shift();
    this.counts[record.kind] += 1;
    this.counts.total += 1;
  }

  private atEdge(p: Vec2): boolean {
    const m = this.options.edgeMargin;
    return p.x < m || p.x > 1 - m || p.y < m || p.y > 1 - m;
  }
}
