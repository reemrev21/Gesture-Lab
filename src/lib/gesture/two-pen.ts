import { OneEuroFilter2D, type OneEuroParams } from "./one-euro";
import { PointDetector, type Curls, type PointOptions } from "./point";
import { PokeDetector, type PokeEvent, type PokeOptions, type PokePhase, type PokeRejectReason } from "./poke";
import { HANDS, type Hand } from "./two-hand";
import type { Vec2 } from "./types";

/**
 * 허공 그림판(008) 손별 펜: 왼손·오른손에 필터·가리키기·찌르기 판정기를 하나씩 붙여 따로 잰다.
 *
 * 자리 배정은 양손 측정기(TwoHandPunchTracker)와 같다.
 * MediaPipe 가 두 손을 같은 손으로 내놓으면 점수가 높은 손만 그 자리에 넣고 duplicate 로 알린다.
 */

/** 한 손의 펜 상태. 검지 끝·가리키기·찌르기 */
export interface PenState {
  /** 이 자리에 손이 있는지 */
  visible: boolean;
  /** 검지 끝, 뷰포트 픽셀, One Euro 필터 후. 손이 사라져도 마지막 값을 유지 */
  point: Vec2;
  /** 검지 끝, 필터 전 */
  rawPoint: Vec2;
  pointing: boolean;
  /** 이번 프레임 가리키기 점수 0~1 */
  pointScore: number;
  /** 찌르기 누적 횟수. 읽는 쪽은 지난 값과 비교해 "방금 찔렀다"를 안다 */
  pokes: number;
  lastPoke: PokeEvent | null;
  pokePhase: PokePhase;
  /** 찌르는 중 진행도 0~1 */
  pokeProgress: number;
  /** 가장 최근에 찌르기로 치지 않은 이유 (튜닝용) */
  lastPokeReject: PokeRejectReason | null;
  /** 평활화된 카메라~손 거리(m), 손이 없으면 0 */
  depth: number;
}

export function emptyPen(): PenState {
  return {
    visible: false,
    point: { x: 0, y: 0 },
    rawPoint: { x: 0, y: 0 },
    pointing: false,
    pointScore: 0,
    pokes: 0,
    lastPoke: null,
    pokePhase: "idle",
    pokeProgress: 0,
    lastPokeReject: null,
    depth: 0,
  };
}

export interface TwoPenFrame {
  Left: PenState;
  Right: PenState;
  /** 두 손이 같은 손으로 잡혔는지 */
  duplicate: boolean;
}

export function emptyTwoPen(): TwoPenFrame {
  return { Left: emptyPen(), Right: emptyPen(), duplicate: false };
}

export interface PenHandInput {
  handedness: Hand;
  /** 인식 신뢰도 0~1 (같은 손이 둘일 때 고르는 기준) */
  score: number;
  /** 검지 끝, 뷰포트 px, 필터 전 */
  tip: Vec2;
  curls: Curls;
  /** 손바닥 폭으로 추정한 거리(m). 폭이 0 이면 0 */
  depth: number;
  palmWidthPx: number;
}

export interface TwoPenOptions {
  filter: OneEuroParams;
  point: PointOptions;
  poke: PokeOptions;
}

/**
 * 자리 배정.
 * 혼자 보이던 손이 이미 차지한 자리(soloSlot)가 있고 이번에도 손이 하나뿐이면, 라벨이 뒤집혀도 그 자리에 둔다
 * (한 프레임짜리 좌우 오인식으로 가리키기·획이 끊기지 않도록). 그 밖에는 라벨대로 손마다 점수가 가장 높은 입력을 고르고,
 * 같은 손이 둘 이상이면 duplicate. 두 손이 보이면 언제나 라벨대로 간다. 허공 미술관도 같은 배정을 쓴다.
 */
export function assignSlots<T extends { handedness: Hand; score: number }>(
  hands: readonly T[],
  soloSlot: Hand | null,
): { picked: Record<Hand, T | null>; duplicate: boolean } {
  const picked: Record<Hand, T | null> = { Left: null, Right: null };
  if (hands.length === 1 && soloSlot !== null) {
    picked[soloSlot] = hands[0];
    return { picked, duplicate: false };
  }
  let duplicate = false;
  for (const h of hands) {
    const cur = picked[h.handedness];
    if (cur) duplicate = true;
    if (!cur || h.score > cur.score) picked[h.handedness] = h;
  }
  return { picked, duplicate };
}

export class TwoPenTracker {
  private readonly filters: Record<Hand, OneEuroFilter2D>;
  private readonly points: Record<Hand, PointDetector>;
  private readonly pokes: Record<Hand, PokeDetector>;
  /** 지난 프레임에 혼자 보이던 손의 자리. 손이 없거나 두 자리가 다 찼으면 null */
  private soloSlot: Hand | null = null;

  constructor(opts: TwoPenOptions) {
    this.filters = { Left: new OneEuroFilter2D(opts.filter), Right: new OneEuroFilter2D(opts.filter) };
    this.points = { Left: new PointDetector(opts.point), Right: new PointDetector(opts.point) };
    this.pokes = { Left: new PokeDetector(opts.poke), Right: new PokeDetector(opts.poke) };
  }

  /**
   * 손별 PenState 를 제자리에서 갱신한다.
   * @param hands 이번 프레임에 잡힌 손 전부
   * @param tS 프레임 촬영 시각(초). 가리키기·찌르기 판정용
   * @param timestampMs 필터용 타임스탬프(ms)
   */
  update(hands: readonly PenHandInput[], pens: TwoPenFrame, tS: number, timestampMs: number): void {
    const { picked, duplicate } = assignSlots(hands, this.soloSlot);
    pens.duplicate = duplicate;
    for (const hand of HANDS) this.updateHand(hand, picked[hand], pens[hand], tS, timestampMs);
    const present = HANDS.filter((hand) => picked[hand] !== null);
    this.soloSlot = present.length === 1 ? present[0] : null;
  }

  private updateHand(hand: Hand, input: PenHandInput | null, pen: PenState, tS: number, timestampMs: number): void {
    if (input) {
      pen.visible = true;
      pen.rawPoint = input.tip;
      pen.point = this.filters[hand].filter(input.tip, timestampMs);
    } else {
      // 위치는 마지막 값을 남기고, 다시 나타날 때 미끄러져 오지 않도록 필터만 초기화
      pen.visible = false;
      this.filters[hand].reset();
    }

    const pt = this.points[hand].update(input ? input.curls : null, tS);
    pen.pointing = pt.pointing;
    pen.pointScore = pt.score;

    // 찌르기는 펀치처럼 필터 전 좌표를 쓴다. 손바닥 폭을 못 재면 손이 없는 것으로 본다
    const pk = this.pokes[hand].update(
      input && input.palmWidthPx > 0
        ? { pointing: pt.pointing, tip: input.tip, depth: input.depth, palmWidthPx: input.palmWidthPx }
        : null,
      tS,
    );
    pen.depth = pk.depth;
    pen.pokePhase = pk.phase;
    pen.pokeProgress = pk.progress;
    if (pk.rejected) pen.lastPokeReject = pk.rejected;
    if (pk.poke) {
      pen.pokes += 1;
      pen.lastPoke = pk.poke;
    }
  }

  reset(): void {
    this.soloSlot = null;
    for (const hand of HANDS) {
      this.filters[hand].reset();
      this.points[hand].reset();
      this.pokes[hand].reset();
    }
  }
}
