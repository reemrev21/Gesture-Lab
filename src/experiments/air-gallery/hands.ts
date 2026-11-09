import type { HandSample } from "@/lib/frame";
import { LM, pinchRatio2D } from "@/lib/gesture/features";
import { videoToScreen } from "@/lib/gesture/mapping";
import { OneEuroFilter2D, type OneEuroParams } from "@/lib/gesture/one-euro";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { assignSlots } from "@/lib/gesture/two-pen";
import type { Size, Vec2 } from "@/lib/gesture/types";

/** 한 손의 이번 프레임 읽기 (화면 픽셀) */
export interface HandReading {
  visible: boolean;
  /** 엄지·검지 끝 거리 / 손바닥 크기. 손이 안 보이면 null */
  ratio: number | null;
  /** 엄지·검지 끝 중점, 거울 화면 픽셀, 손별 필터 후. 손이 사라지면 마지막 값 */
  point: Vec2;
  /** 화면 픽셀로 잰 손바닥 크기 (pinchRatio2D 와 같은 정의). 손이 사라지면 마지막 값 */
  palmPx: number;
}

export type HandReadings = Record<Hand, HandReading>;

/** 엄지·검지 끝 중점 (거울 화면 픽셀, 필터 전) */
function pinchPoint(h: HandSample, video: Size, viewport: Size): Vec2 {
  const thumb = videoToScreen(h.landmarks[LM.THUMB_TIP], video, viewport);
  const index = videoToScreen(h.landmarks[LM.INDEX_TIP], video, viewport);
  return { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
}

function emptyReading(): HandReading {
  return { visible: false, ratio: null, point: { x: 0, y: 0 }, palmPx: 100 };
}

/** frame.hands → 손별 집게 지점·비율·손바닥 크기. 혼자 보이는 손은 라벨이 바뀌어도 자리를 지킨다 */
export class GalleryHands {
  private filters: Record<Hand, OneEuroFilter2D>;
  private filterParams: OneEuroParams;
  private soloSlot: Hand | null = null;
  private readings: HandReadings = { Left: emptyReading(), Right: emptyReading() };

  constructor(filter: OneEuroParams) {
    this.filterParams = { ...filter };
    this.filters = { Left: new OneEuroFilter2D(filter), Right: new OneEuroFilter2D(filter) };
  }

  /** 필터 값을 바꾼다. 값이 그대로면 아무것도 하지 않는다 (지금 부드럽게 따라가던 상태를 지킨다) */
  setFilter(filter: OneEuroParams): void {
    const f = this.filterParams;
    if (f.minCutoff === filter.minCutoff && f.beta === filter.beta && f.dCutoff === filter.dCutoff) return;
    this.filterParams = { ...filter };
    this.filters = { Left: new OneEuroFilter2D(filter), Right: new OneEuroFilter2D(filter) };
  }

  update(hands: readonly HandSample[], video: Size, viewport: Size, tMs: number): HandReadings {
    const { picked, duplicate } = assignSlots(hands, this.soloSlot);
    if (duplicate) {
      // 같은 라벨이 둘이면 점수 순위가 프레임마다 뒤집혀 자리가 두 손 사이를 오갈 수 있다. 지난 지점에 가까운 손을 고른다
      for (const slot of HANDS) {
        const prev = this.readings[slot];
        const same = hands.filter((h) => h.handedness === slot);
        if (same.length < 2 || !prev.visible) continue;
        const d = (h: HandSample) => {
          const p = pinchPoint(h, video, viewport);
          return Math.hypot(p.x - prev.point.x, p.y - prev.point.y);
        };
        picked[slot] = same.reduce((a, b) => (d(b) < d(a) ? b : a));
      }
    }
    const next = {} as HandReadings;
    for (const slot of HANDS) {
      const h = picked[slot];
      const prev = this.readings[slot];
      if (!h) {
        this.filters[slot].reset();
        next[slot] = { visible: false, ratio: null, point: prev.point, palmPx: prev.palmPx };
        continue;
      }
      const lms = h.landmarks;
      const toScreen = (i: number) => videoToScreen(lms[i], video, viewport);
      const raw = pinchPoint(h, video, viewport);
      const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
      const palmPx = Math.max(
        dist(toScreen(LM.WRIST), toScreen(LM.MIDDLE_MCP)),
        dist(toScreen(LM.INDEX_MCP), toScreen(LM.PINKY_MCP)),
      );
      next[slot] = {
        visible: true,
        ratio: pinchRatio2D(lms, video),
        point: this.filters[slot].filter(raw, tMs),
        palmPx: palmPx > 0 ? palmPx : prev.palmPx,
      };
    }
    const seen = HANDS.filter((s) => next[s].visible);
    this.soloSlot = seen.length === 1 ? seen[0] : null;
    this.readings = next;
    return next;
  }

  reset(): void {
    this.soloSlot = null;
    for (const s of HANDS) this.filters[s].reset();
    this.readings = { Left: emptyReading(), Right: emptyReading() };
  }
}
