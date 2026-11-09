import { OneEuroFilter2D, type OneEuroParams } from "./one-euro";
import type { Hand } from "./two-hand";
import type { Vec2 } from "./types";

/**
 * 손별 집기 지점: 왼손·오른손마다 엄지·검지 끝 중점(필터 후)과 집게 비율을 따로 기록한다.
 * 주 사용 손 하나만 보는 frame.pinch 와 달리 두 손이 각자 물건을 집는 게임(명화 퍼즐)이 쓴다.
 *
 * 손 자리 배정은 TwoHandPunchTracker 와 같다. 같은 손이 둘이면 점수가 높은 손만 쓰고 duplicate 로 알린다.
 */

export interface PinchHandInput {
  handedness: Hand;
  /** 인식 신뢰도 0~1 (같은 손이 둘일 때 고르는 기준) */
  score: number;
  /** 엄지·검지 끝 중점, 뷰포트 픽셀, 필터 전 */
  point: Vec2;
  /** features.pinchRatio2D */
  ratio: number;
}

export interface PinchHandFrame {
  visible: boolean;
  /** 필터 후 뷰포트 픽셀. 손이 사라져도 마지막 값 */
  point: Vec2;
  /** 손이 없으면 null */
  ratio: number | null;
}

export interface TwoPinchFrame {
  Left: PinchHandFrame;
  Right: PinchHandFrame;
  /** 두 손이 같은 손으로 인식됐는지 */
  duplicate: boolean;
}

const emptyHand = (): PinchHandFrame => ({ visible: false, point: { x: 0, y: 0 }, ratio: null });

export function emptyTwoPinch(): TwoPinchFrame {
  return { Left: emptyHand(), Right: emptyHand(), duplicate: false };
}

export class TwoPinchPoints {
  private readonly filters: Record<Hand, OneEuroFilter2D>;

  constructor(filter: OneEuroParams) {
    this.filters = { Left: new OneEuroFilter2D(filter), Right: new OneEuroFilter2D(filter) };
  }

  update(hands: PinchHandInput[], out: TwoPinchFrame, timestampMs: number): void {
    const picked: Record<Hand, PinchHandInput | null> = { Left: null, Right: null };
    let duplicate = false;
    for (const h of hands) {
      const cur = picked[h.handedness];
      if (cur) duplicate = true;
      if (!cur || h.score > cur.score) picked[h.handedness] = h;
    }
    out.duplicate = duplicate;

    for (const side of ["Left", "Right"] as const) {
      const input = picked[side];
      const slot = out[side];
      if (input) {
        slot.visible = true;
        slot.point = this.filters[side].filter(input.point, timestampMs);
        slot.ratio = input.ratio;
      } else {
        slot.visible = false;
        slot.ratio = null;
        // 다시 나타났을 때 이전 위치에서 미끄러져 오지 않도록
        this.filters[side].reset();
      }
    }
  }
}
