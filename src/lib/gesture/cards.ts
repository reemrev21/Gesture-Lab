import { analyzeFist } from "./fist";
import { OpenPalmDetector, type OpenPalmOptions } from "./open-palm";
import { PalmTurnDetector, palmFacing, type PalmTurnOptions, type TurnOutcome, type TurnUpdate } from "./palm-turn";
import { PinchTracker, type PinchOptions } from "./pinch";
import { HandVelocityEstimator } from "./punch";
import { SwipeDetector, type Stroke, type StrokeVerdict, type SwipeOptions } from "./swipe";
import { HANDS, type Hand } from "./two-hand";
import type { Size, Vec2, Vec3 } from "./types";

/**
 * 쓸기와 뒤집기(006) 두 손 추적기.
 *
 * 손마다 편 손 · 손바닥 돌리기 · 쓸기 · 집게 판정기를 하나씩 붙이고, 서로 막는 규칙(설계 5.6)을 건다.
 * - 쓸기 중인 손은 돌리기를 시작하지 못하고, 돌리는 손은 쓸기를 시작하지 못한다.
 * - 덱은 한 손만 돌린다. 먼저 돌리기 시작한 손이 끝날 때까지 다른 손은 장전도 못 한다.
 * - 돌리는 중이거나 손바닥이 기운 채 쥔 집게는 놓아도 뒤집지 않는다.
 *
 * 덱 상태(몇 번째 카드, 앞뒤)는 모른다. 넘김·뒤집기를 누적 카운터로 알리고 판정 기록을 남길 뿐이다.
 */

export interface CardHandInput {
  handedness: Hand;
  /** 인식 신뢰도 0~1 (같은 손이 둘일 때 고르는 기준) */
  score: number;
  /** 정규화 랜드마크 (반전 안 된 원본) */
  landmarks: Vec2[];
  world: Vec3[];
  /** 화면에 보이는 손바닥 중심, 뷰포트 px */
  screen: Vec2;
  /** features.pinchRatio2D */
  pinchRatio: number;
}

export interface CardsOptions {
  open: OpenPalmOptions;
  swipe: SwipeOptions;
  turn: PalmTurnOptions;
  /** 놓는 순간(또는 쥐고 있는 동안) |facing| 이 이보다 작으면 집게 뒤집기를 무시 */
  pinchFlip: { minFacing: number };
  /** records 상한. 넘으면 오래된 것부터 버린다 */
  maxRecords: number;
  pinch: PinchOptions;
}

export type StrokeRecord = Stroke & { kind: "stroke"; hand: Hand };
export type TurnRecord = TurnOutcome & { kind: "turn"; hand: Hand };
export interface PinchRecord {
  kind: "pinch";
  hand: Hand;
  verdict: "flip" | "turning" | "tilted";
  facing: number;
  t: number;
}
export type CardRecord = StrokeRecord | TurnRecord | PinchRecord;

export type CardHandPhase = "idle" | "armed" | "swing" | "turning";

export interface CardHandState {
  visible: boolean;
  /** 손바닥 중심 px. 손이 사라져도 마지막 값 */
  screen: Vec2;
  open: boolean;
  openScore: number;
  /** 평활화한 손바닥 방향 −1~1 */
  facing: number;
  /** 장전한 쪽에서 잰 기울기 0~180° */
  angleDeg: number;
  /** 평활화한 가로·세로 속도 m/s */
  speed: number;
  phase: CardHandPhase;
  pinched: boolean;
}

export type CountKey =
  | "swipeLeft"
  | "swipeRight"
  | "flipPalm"
  | "flipPinch"
  | Exclude<StrokeVerdict, "swipe">
  | "turnAbort"
  | "turnTimeout"
  | "pinchIgnored";

export const COUNT_KEYS: readonly CountKey[] = [
  "swipeLeft",
  "swipeRight",
  "flipPalm",
  "flipPinch",
  "return",
  "slow",
  "gradual",
  "diagonal",
  "short",
  "turnAbort",
  "turnTimeout",
  "pinchIgnored",
];

export interface CardFlip {
  method: "palm" | "pinch";
  dir: 1 | -1;
  hand: Hand;
  t: number;
}

export interface CardsFrame {
  Left: CardHandState;
  Right: CardHandState;
  duplicate: boolean;
  /** 지금 카드를 돌리는 손과 카드가 따라갈 각도(부호 포함 °) */
  turn: { hand: Hand | null; angle: number };
  /** 인정된 넘김 누적 횟수 */
  swipes: number;
  lastSwipe: (Stroke & { hand: Hand }) | null;
  /** 뒤집기 누적 횟수 */
  flips: number;
  lastFlip: CardFlip | null;
  records: CardRecord[];
  /** 누적 기록 수. records 상한 뒤에도 늘어난다 */
  seq: number;
  counts: Record<CountKey, number>;
}

function emptyHand(): CardHandState {
  return {
    visible: false,
    screen: { x: 0, y: 0 },
    open: false,
    openScore: 0,
    facing: 0,
    angleDeg: 0,
    speed: 0,
    phase: "idle",
    pinched: false,
  };
}

function emptyCounts(): Record<CountKey, number> {
  return Object.fromEntries(COUNT_KEYS.map((k) => [k, 0])) as Record<CountKey, number>;
}

export function emptyCardsFrame(): CardsFrame {
  return {
    Left: emptyHand(),
    Right: emptyHand(),
    duplicate: false,
    turn: { hand: null, angle: 0 },
    swipes: 0,
    lastSwipe: null,
    flips: 0,
    lastFlip: null,
    records: [],
    seq: 0,
    counts: emptyCounts(),
  };
}

/**
 * 자리 배정. two-pen.ts 의 assignSlots 와 같은 규칙이다 (나중에 합칠 것).
 * 혼자 보이던 손은 라벨이 뒤집혀도 그 자리에 두고, 그 밖에는 라벨별로 점수가 가장 높은 손을 고른다.
 */
function assignSlots(
  hands: readonly CardHandInput[],
  soloSlot: Hand | null,
): { picked: Record<Hand, CardHandInput | null>; duplicate: boolean } {
  const picked: Record<Hand, CardHandInput | null> = { Left: null, Right: null };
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

interface HandRig {
  open: OpenPalmDetector;
  turn: PalmTurnDetector;
  swipe: SwipeDetector;
  velocity: HandVelocityEstimator;
  pinch: PinchTracker;
  /** 이번 집게가 처음 걸린 무시 이유 */
  pinchTaint: "turning" | "tilted" | null;
  pinchHeld: boolean;
  lastTurn: TurnUpdate | null;
}

export class CardsTracker {
  private readonly opts: CardsOptions;
  private readonly rigs: Record<Hand, HandRig>;
  private readonly frame: CardsFrame = emptyCardsFrame();
  private soloSlot: Hand | null = null;

  constructor(opts: CardsOptions) {
    this.opts = opts;
    const rig = (): HandRig => ({
      open: new OpenPalmDetector(opts.open),
      turn: new PalmTurnDetector(opts.turn),
      swipe: new SwipeDetector(opts.swipe),
      velocity: new HandVelocityEstimator(),
      pinch: new PinchTracker(opts.pinch),
      pinchTaint: null,
      pinchHeld: false,
      lastTurn: null,
    });
    this.rigs = { Left: rig(), Right: rig() };
  }

  /**
   * 이번 프레임으로 판정을 갱신하고, 늘 같은 CardsFrame 객체를 고쳐 돌려준다.
   * @param tS 프레임 촬영 시각(초). 속도·판정용
   * @param tMs 단조 증가 시각(ms). 집게 유예 시간용
   */
  update(hands: readonly CardHandInput[], video: Size, tS: number, tMs: number): CardsFrame {
    const { picked, duplicate } = assignSlots(hands, this.soloSlot);
    const f = this.frame;
    f.duplicate = duplicate;
    for (const hand of HANDS) this.updateHand(hand, picked[hand], video, tS, tMs);
    const present = HANDS.filter((hand) => picked[hand] !== null);
    this.soloSlot = present.length === 1 ? present[0] : null;

    const owner = HANDS.find((hand) => this.rigs[hand].turn.phase === "turning") ?? null;
    f.turn = { hand: owner, angle: owner ? (this.rigs[owner].lastTurn?.angle ?? 0) : 0 };
    return f;
  }

  reset(): void {
    for (const hand of HANDS) {
      const r = this.rigs[hand];
      r.open.reset();
      r.turn.reset();
      r.swipe.reset();
      r.velocity.reset();
      r.pinch.reset();
      r.pinchTaint = null;
      r.pinchHeld = false;
      r.lastTurn = null;
    }
    this.soloSlot = null;
    Object.assign(this.frame, emptyCardsFrame());
  }

  private updateHand(hand: Hand, input: CardHandInput | null, video: Size, tS: number, tMs: number): void {
    const r = this.rigs[hand];
    const s = this.frame[hand];
    const other = this.rigs[hand === "Left" ? "Right" : "Left"];

    if (!input) {
      const stroke = r.swipe.lost(tS);
      if (stroke) this.recordStroke(hand, stroke);
      r.lastTurn = r.turn.update(null, tS);
      r.open.reset();
      r.velocity.reset();
      r.pinch.reset();
      r.pinchTaint = null;
      r.pinchHeld = false;
      s.visible = false;
      s.open = false;
      s.openScore = 0;
      s.speed = 0;
      s.pinched = false;
      s.facing = r.lastTurn.facing;
      s.angleDeg = r.lastTurn.tiltDeg;
      s.phase = r.lastTurn.phase;
      return;
    }

    s.visible = true;
    s.screen = input.screen;

    const open = r.open.update(analyzeFist(input.world).curls, tS);
    const pf = palmFacing(input.world, hand);
    const turnBlocked = r.swipe.state === "swing" || other.turn.phase === "turning";
    const turn = r.turn.update(pf ? { facing: pf.facing, lateral: pf.lateral, open: open.open, blocked: turnBlocked } : null, tS);
    r.lastTurn = turn;
    if (turn.flip) this.recordFlip({ method: "palm", dir: turn.flip.dir, hand, t: tS });
    if (turn.outcome) this.recordTurn(hand, turn.outcome);

    const velocity = r.velocity.update(input.landmarks, video, tS);
    if (velocity) {
      const stroke = r.swipe.push({
        t: tS,
        velocity,
        screen: input.screen,
        open: open.open,
        facing: turn.facing,
        blocked: turn.phase === "turning",
      });
      if (stroke) this.recordStroke(hand, stroke);
    }

    this.updatePinch(hand, r, input.pinchRatio, tS, tMs);

    s.open = open.open;
    s.openScore = open.score;
    s.facing = turn.facing;
    s.angleDeg = turn.tiltDeg;
    s.speed = r.swipe.speed;
    s.phase = r.swipe.state === "swing" ? "swing" : turn.phase;
    s.pinched = r.pinchHeld;
  }

  private updatePinch(hand: Hand, r: HandRig, ratio: number, tS: number, tMs: number): void {
    const p = r.pinch.update(ratio, tMs);
    r.pinchHeld = p.held;
    const taint = (): "turning" | "tilted" | null => {
      if (r.turn.phase === "turning") return "turning";
      if (Math.abs(r.turn.facing) < this.opts.pinchFlip.minFacing) return "tilted";
      return null;
    };
    if (p.grabbed) r.pinchTaint = null;
    if (p.held) r.pinchTaint ??= taint();
    if (p.released === "released") {
      const reason = r.pinchTaint ?? taint();
      this.push({ kind: "pinch", hand, verdict: reason ?? "flip", facing: r.turn.facing, t: tS });
      if (!reason) this.recordFlip({ method: "pinch", dir: 1, hand, t: tS });
    }
    if (p.released) r.pinchTaint = null;
  }

  private recordStroke(hand: Hand, stroke: Stroke): void {
    this.push({ ...stroke, kind: "stroke", hand });
    if (stroke.verdict === "swipe") {
      this.frame.swipes += 1;
      this.frame.lastSwipe = { ...stroke, hand };
    }
  }

  private recordTurn(hand: Hand, outcome: TurnOutcome): void {
    this.push({ ...outcome, kind: "turn", hand });
  }

  private recordFlip(flip: CardFlip): void {
    this.frame.flips += 1;
    this.frame.lastFlip = flip;
  }

  private push(rec: CardRecord): void {
    const f = this.frame;
    f.counts[countKey(rec)] += 1;
    f.seq += 1;
    f.records.push(rec);
    if (f.records.length > this.opts.maxRecords) f.records.splice(0, f.records.length - this.opts.maxRecords);
  }
}

function countKey(rec: CardRecord): CountKey {
  switch (rec.kind) {
    case "stroke":
      if (rec.verdict === "swipe") return rec.dir === "left" ? "swipeLeft" : "swipeRight";
      return rec.verdict;
    case "turn":
      return rec.verdict === "flip" ? "flipPalm" : rec.verdict === "abort" ? "turnAbort" : "turnTimeout";
    case "pinch":
      return rec.verdict === "flip" ? "flipPinch" : "pinchIgnored";
  }
}
