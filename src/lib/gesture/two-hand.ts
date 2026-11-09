import { cursorAnchor, pinchRatio2D } from "./features";
import { PunchTracker, type PunchEvent, type PunchHandInput } from "./punch";
import type { Size, Vec2 } from "./types";

/**
 * 양손 펀치 측정: 왼손·오른손에 PunchTracker 를 하나씩 붙여 따로 잰다.
 *
 * MediaPipe 가 두 손을 같은 손(예: 둘 다 Right)으로 내놓는 경우가 있다.
 * 그때는 점수가 높은 손만 그 자리에 넣고 duplicate 로 알린다. 남은 손은 측정하지 않는다.
 */

export type Hand = "Left" | "Right";
export const HANDS: readonly Hand[] = ["Left", "Right"];

export interface TwoHandInput extends PunchHandInput {
  /** 인식 신뢰도 0~1 (같은 손이 둘일 때 고르는 기준) */
  score: number;
  /** 화면에 보이는 손바닥 중심 (뷰포트 픽셀) */
  screen: Vec2;
}

export interface HandMeasure {
  visible: boolean;
  fist: boolean;
  fistScore: number;
  /** 현재 속도 m/s */
  speed: number;
  swinging: boolean;
  /** 화면에 보이는 손바닥 중심 (뷰포트 픽셀). 손이 없으면 마지막 위치 */
  screen: Vec2;
  /** 손바닥 중심의 영상 정규화 좌표 (0~1, 거울 반전 전). 손이 없으면 마지막 위치. 두 손 거리 계산용 */
  norm: Vec2;
  /** 영상에 보이는 엄지 끝·검지 끝 거리 / 손바닥 크기 (features.pinchRatio2D). 손이 없으면 null */
  pinchRatio: number | null;
}

export interface TwoHandFrame {
  Left: HandMeasure;
  Right: HandMeasure;
  /** 두 손이 같은 손으로 인식됐는지 */
  duplicate: boolean;
  /** 이번 프레임에 확정된 펀치 */
  punches: { hand: Hand; punch: PunchEvent }[];
}

export function emptyHandMeasure(): HandMeasure {
  return {
    visible: false,
    fist: false,
    fistScore: 0,
    speed: 0,
    swinging: false,
    screen: { x: 0, y: 0 },
    norm: { x: 0, y: 0 },
    pinchRatio: null,
  };
}

export class TwoHandPunchTracker {
  private readonly trackers: Record<Hand, PunchTracker> = { Left: new PunchTracker(), Right: new PunchTracker() };
  private readonly lastScreen: Record<Hand, Vec2> = { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } };
  private readonly lastNorm: Record<Hand, Vec2> = { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } };

  /**
   * @param hands 이번 프레임에 잡힌 손 전부
   * @param tS 프레임 촬영 시각(초)
   */
  update(hands: TwoHandInput[], video: Size, tS: number): TwoHandFrame {
    const picked: Record<Hand, TwoHandInput | null> = { Left: null, Right: null };
    let duplicate = false;
    for (const h of hands) {
      const cur = picked[h.handedness];
      if (cur) duplicate = true;
      if (!cur || h.score > cur.score) picked[h.handedness] = h;
    }

    const punches: TwoHandFrame["punches"] = [];
    const measure = (hand: Hand): HandMeasure => {
      const input = picked[hand];
      if (input) {
        this.lastScreen[hand] = input.screen;
        this.lastNorm[hand] = cursorAnchor(input.landmarks, "palmCenter");
      }
      const p = this.trackers[hand].update(input, video, this.lastScreen[hand], tS);
      if (p.punch) punches.push({ hand, punch: p.punch });
      return {
        visible: input !== null,
        fist: p.fist,
        fistScore: p.fistScore,
        speed: p.speed,
        swinging: p.swinging,
        screen: this.lastScreen[hand],
        norm: this.lastNorm[hand],
        pinchRatio: input ? pinchRatio2D(input.landmarks, video) : null,
      };
    };

    return { Left: measure("Left"), Right: measure("Right"), duplicate, punches };
  }

  reset(): void {
    for (const hand of HANDS) this.trackers[hand].reset();
  }
}
