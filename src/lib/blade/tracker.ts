import { OneEuroFilter2D } from "@/lib/gesture/one-euro";
import type { Curls } from "@/lib/gesture/point";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { assignSlots, type HandInput } from "./hands";
import { BLADE } from "./options";
import { PoseTracker, type PoseName } from "./pose";
import { SwingTracker, type Segment } from "./swing";

export interface TrailPoint {
  x: number;
  y: number;
  /** 받은 시각 (performance.now ms). 그리기에서 나이를 잰다 */
  wallMs: number;
  /** 이 점이 칼날(베는 스윙)이었는지 */
  live: boolean;
  /** 손날 자세였는지 */
  blade: boolean;
}

/** 손 하나의 이번 인식 프레임 판정 */
export interface HandBlade {
  hand: Hand;
  visible: boolean;
  /** 검지 끝, 필터 전 */
  raw: Vec2;
  /** 커서 자리. update 직후는 가벼운 One Euro 필터 결과, predictHand 를 거치면 스윙 중 예측 자리 */
  point: Vec2;
  pose: PoseName;
  /** 칼날 자세(가리키기·유예) */
  cutting: boolean;
  bladeOn: boolean;
  fistOn: boolean;
  pointScore: number;
  curls: Curls | null;
  speed: number;
  swinging: boolean;
  started: boolean;
  strokeId: number;
  segment: Segment | null;
  move: Segment | null;
  jumped: boolean;
  /** 검지 끝 속도 (px/초). 스윙 예측에 쓴다 */
  velocity: Vec2;
  /** 이 인식 결과를 받은 시각 (performance.now ms) */
  wallMs: number;
  trail: TrailPoint[];
}

function emptyHand(hand: Hand): HandBlade {
  return {
    hand,
    visible: false,
    raw: { x: 0, y: 0 },
    point: { x: 0, y: 0 },
    pose: "none",
    cutting: false,
    bladeOn: false,
    fistOn: false,
    pointScore: 0,
    curls: null,
    speed: 0,
    swinging: false,
    started: false,
    strokeId: 0,
    segment: null,
    move: null,
    jumped: false,
    velocity: { x: 0, y: 0 },
    wallMs: 0,
    trail: [],
  };
}

/** 양손 칼날. 인식 프레임마다 update 를 한 번 부른다 */
export class BladeTracker {
  readonly hands: Record<Hand, HandBlade> = { Left: emptyHand("Left"), Right: emptyHand("Right") };
  duplicate = false;
  private soloSlot: Hand | null = null;
  private readonly poses = { Left: new PoseTracker(), Right: new PoseTracker() };
  private readonly swings = { Left: new SwingTracker(), Right: new SwingTracker() };
  private readonly filters = { Left: new OneEuroFilter2D(BLADE.cursorFilter), Right: new OneEuroFilter2D(BLADE.cursorFilter) };

  /**
   * @param tS 촬영 시각(초) — 속도·자세
   * @param wallMs performance.now() — 필터·궤적
   * @param shortSide 뷰포트 짧은 변(px)
   */
  update(inputs: readonly HandInput[], tS: number, wallMs: number, shortSide: number): Record<Hand, HandBlade> {
    const { picked, duplicate } = assignSlots(inputs, this.soloSlot);
    this.duplicate = duplicate;
    for (const hand of HANDS) this.updateHand(hand, picked[hand], tS, wallMs, shortSide);
    const present = HANDS.filter((hand) => picked[hand] !== null);
    this.soloSlot = present.length === 1 ? present[0] : null;
    return this.hands;
  }

  private updateHand(hand: Hand, input: HandInput | null, tS: number, wallMs: number, shortSide: number): void {
    const h = this.hands[hand];
    const pose = this.poses[hand].update(input ? input.curls : null, tS);
    const swing = this.swings[hand].update(input ? input.tip : null, tS, shortSide);

    h.visible = input !== null;
    if (input) {
      h.raw = input.tip;
      h.point = this.filters[hand].filter(input.tip, wallMs);
    } else {
      this.filters[hand].reset();
    }
    h.pose = pose.pose;
    h.cutting = pose.cutting;
    h.bladeOn = pose.bladeOn;
    h.fistOn = pose.fistOn;
    h.pointScore = pose.pointScore;
    h.curls = input ? input.curls : null;
    h.speed = swing.speed;
    h.swinging = swing.swinging;
    h.started = swing.started;
    h.strokeId = swing.strokeId;
    h.segment = swing.segment;
    h.move = swing.move;
    h.jumped = swing.jumped;
    h.velocity = swing.velocity;
    h.wallMs = wallMs;

    // 궤적: 끊긴 곳(손 없음·점프)에서는 새로 시작한다
    if (!input || swing.jumped) h.trail = [];
    if (input) {
      h.trail.push({ x: input.tip.x, y: input.tip.y, wallMs, live: swing.swinging && (pose.cutting || pose.bladeOn), blade: pose.bladeOn });
    }
    const cutoff = wallMs - BLADE.trailS * 1000 * 2;
    while (h.trail.length > 0 && h.trail[0].wallMs < cutoff) h.trail.shift();
  }
}

/**
 * 그리는 순간(nowMs)의 손. 스윙 중이면 마지막 속도로 "받은 뒤 지난 시간 + leadMs" 만큼 앞을 내다봐
 * 커서를 그 자리에 두고 베는 선분 끝도 거기까지 늘린다. 인식 사이(초당 30번)에 칼이 멈춰 보이지 않고,
 * 화면에 그어진 칼날과 실제로 베는 선이 같다. 스윙이 아니면 원래 손을 그대로 돌려준다.
 */
export function predictHand(h: HandBlade, nowMs: number, shortSide: number): HandBlade {
  if (!h.visible || !h.swinging || !h.segment) return h;
  const o = BLADE.predict;
  const leadS = Math.min(Math.max(nowMs - h.wallMs, 0) + o.leadMs, o.maxMs) / 1000;
  let dx = h.velocity.x * leadS;
  let dy = h.velocity.y * leadS;
  const len = Math.hypot(dx, dy);
  const maxLen = o.maxFrac * shortSide;
  if (len > maxLen) {
    dx *= maxLen / len;
    dy *= maxLen / len;
  }
  const tip = { x: h.raw.x + dx, y: h.raw.y + dy };
  return { ...h, point: tip, segment: { a: h.segment.a, b: tip } };
}

/** 화면 커서를 목표 자리로 시간 상수 tauS 만큼 부드럽게 다가가게 한다. prev 가 없거나 tauS ≤ 0 이면 목표 그대로 */
export function easePoint(prev: Vec2 | null, target: Vec2, dtS: number, tauS: number): Vec2 {
  if (!prev || tauS <= 0) return target;
  const k = 1 - Math.exp(-Math.max(0, dtS) / tauS);
  return { x: prev.x + (target.x - prev.x) * k, y: prev.y + (target.y - prev.y) * k };
}
