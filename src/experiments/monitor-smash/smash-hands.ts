import { cursorAnchor } from "../../lib/gesture/features";
import { videoToScreen } from "../../lib/gesture/mapping";
import {
  PunchTracker,
  type PunchEvent,
  type PunchHandInput,
  type PunchOptions,
  type PunchRejection,
} from "../../lib/gesture/punch";
import { HANDS, type Hand } from "../../lib/gesture/two-hand";
import type { Size, Vec2 } from "../../lib/gesture/types";

/**
 * 모니터 부수기 전용 펀치 판정. 기본 판정(001·002 측정기)보다 너그럽다.
 *
 * 측정기는 "진짜 펀치만" 재는 것이 목적이지만, 이 게임은 마구 휘두르는 손을 놓치지 않는 것이 더 중요하다.
 * - 주먹을 묻지 않는다: 빠르게 휘두르면 모션 블러로 주먹 인식이 자주 풀린다.
 * - 폭발성(가속도)·최소 속도를 낮춘다: 카메라가 15~20fps 로 떨어지면 가속 구간이 1~2 프레임뿐이라 가속도가 낮게 나온다.
 * - 속도 평활화를 줄인다: 짧은 스윙의 최고 속도가 깎이지 않게.
 * - 쿨다운을 줄인다: 연타 사이 간격이 0.3초 안팎이다.
 * - 막 화면에 들어온 손의 최소 속도를 낮추고, 12fps 까지 떨어진 카메라도 끊김으로 보지 않는다.
 * - 거두기는 거의 정반대(코사인 -0.8 이하)이고 펀치 직후 0.35초 안일 때만 거른다. 좌우로 휘두르는 것은 대부분 센다.
 * 겨누려고 손을 옮기는 동작(1 m/s 안팎)과 천천히 들어 올리는 동작은 여전히 거른다.
 */
export const SMASH_PUNCH_OPTIONS: Partial<PunchOptions> = {
  requireFist: false,
  startSpeed: 0.8,
  minPeakSpeed: 1.2,
  minAccel: 5,
  entryMinPeakSpeed: 1.6,
  cooldownS: 0.06,
  smoothing: 0.85,
  maxGapS: 0.25,
  retractCos: -0.8,
  retractWindowS: 0.35,
};

export interface SmashHandInput extends PunchHandInput {
  /** 인식 신뢰도 0~1 (같은 손이 둘일 때 고르는 기준) */
  score: number;
}

export interface SmashHandState {
  visible: boolean;
  /** 주먹 모양인지 (커서 표시용. 판정에는 쓰지 않는다) */
  fist: boolean;
  /** 화면에 보이는 손바닥 중심 (뷰포트 픽셀). 손이 없으면 마지막 위치 */
  screen: Vec2;
  /** 가장 최근에 펀치로 치지 않은 스윙 (디버그 표시용) */
  lastRejection: PunchRejection | null;
}

export interface SmashPunch {
  hand: Hand;
  punch: PunchEvent;
}

const emptyState = (): SmashHandState => ({ visible: false, fist: false, screen: { x: 0, y: 0 }, lastRejection: null });

/** 왼손·오른손에 게임용 PunchTracker 를 하나씩 붙여 따로 잰다 */
export class SmashHands {
  private readonly trackers: Record<Hand, PunchTracker> = {
    Left: new PunchTracker({ punch: SMASH_PUNCH_OPTIONS }),
    Right: new PunchTracker({ punch: SMASH_PUNCH_OPTIONS }),
  };
  readonly state: Record<Hand, SmashHandState> = { Left: emptyState(), Right: emptyState() };

  /**
   * @param hands 이번 인식 프레임에 잡힌 손 전부
   * @param viewport 화면 좌표로 바꿀 뷰포트 크기
   * @param tS 프레임 시각(초)
   * @returns 이번 프레임에 확정된 펀치
   */
  update(hands: readonly SmashHandInput[], video: Size, viewport: Size, tS: number): SmashPunch[] {
    // MediaPipe 가 두 손을 같은 손으로 내놓으면 점수가 높은 손만 쓴다
    const picked: Record<Hand, SmashHandInput | null> = { Left: null, Right: null };
    for (const h of hands) {
      const cur = picked[h.handedness];
      if (!cur || h.score > cur.score) picked[h.handedness] = h;
    }

    const punches: SmashPunch[] = [];
    for (const hand of HANDS) {
      const input = picked[hand];
      const s = this.state[hand];
      if (input) s.screen = videoToScreen(cursorAnchor(input.landmarks, "palmCenter"), video, viewport);
      const p = this.trackers[hand].update(input, video, s.screen, tS);
      s.visible = input !== null;
      s.fist = p.fist;
      s.lastRejection = p.lastRejection;
      if (p.punch) punches.push({ hand, punch: p.punch });
    }
    return punches;
  }

  reset(): void {
    for (const hand of HANDS) {
      this.trackers[hand].reset();
      this.state[hand] = emptyState();
    }
  }
}
