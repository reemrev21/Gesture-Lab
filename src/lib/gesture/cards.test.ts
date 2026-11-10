import { describe, expect, it } from "vitest";
import { CardsTracker, emptyCardsFrame, type CardHandInput, type CardsFrame, type CardsOptions } from "./cards";
import { DEFAULT_OPEN_PALM_OPTIONS } from "./open-palm";
import { DEFAULT_PALM_TURN_OPTIONS } from "./palm-turn";
import { DEFAULT_PINCH_OPTIONS } from "./pinch";
import { DEFAULT_SWIPE_OPTIONS } from "./swipe";
import { openHand } from "./test-hands";
import type { Hand } from "./two-hand";
import type { Vec3 } from "./types";

const DT = 1 / 30;
const VIDEO = { width: 640, height: 480 };
const VIEW = { width: 1000, height: 750 };

const OPTS: CardsOptions = {
  open: DEFAULT_OPEN_PALM_OPTIONS,
  swipe: DEFAULT_SWIPE_OPTIONS,
  turn: DEFAULT_PALM_TURN_OPTIONS,
  pinchFlip: { minFacing: 0.5 },
  maxRecords: 200,
  pinch: DEFAULT_PINCH_OPTIONS,
};

function rotateY(points: Vec3[], deg: number): Vec3[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return points.map((p) => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }));
}

interface Pose {
  deg?: number;
  /** 영상 정규화 x (반전 전) */
  cx?: number;
  pinchRatio?: number;
  score?: number;
  label?: Hand;
}

/** 손 하나. world 는 openHand 를 돌린 것, landmarks 는 그것을 영상에 그대로 투영한 것 */
function input(hand: Hand, p: Pose = {}): CardHandInput {
  const { deg = 0, cx = hand === "Right" ? 0.3 : 0.7, pinchRatio = 0.8, score = 0.9, label = hand } = p;
  const world = rotateY(openHand(), deg);
  const landmarks = world.map((w) => ({ x: cx + w.x, y: 0.6 - w.y }));
  return {
    handedness: label,
    score,
    landmarks,
    world,
    screen: { x: (1 - cx) * VIEW.width, y: 0.55 * VIEW.height },
    pinchRatio,
  };
}

class Rig {
  t = 0;
  readonly tracker: CardsTracker;
  frame: CardsFrame;
  constructor(opts: Partial<CardsOptions> = {}) {
    this.tracker = new CardsTracker({ ...OPTS, ...opts });
    this.frame = this.step([]);
    this.t = 0;
  }
  step(hands: CardHandInput[]): CardsFrame {
    this.frame = this.tracker.update(hands, VIDEO, this.t, this.t * 1000);
    this.t += DT;
    return this.frame;
  }
  run(n: number, make: (i: number) => CardHandInput[]): CardsFrame[] {
    return Array.from({ length: n }, (_, i) => ({ ...this.step(make(i)) }));
  }
}

/** 영상 오른쪽으로 빠르게 미는 손 (거울 화면에서는 왼쪽). 프레임당 이동량(정규화) */
const FAST_MOVES = [0, 0, 0.05, 0.075, 0.075, 0.06, 0.012, 0, 0];

function swipeWith(rig: Rig, hand: Hand, start = 0.3, sign = 1): void {
  let cx = start;
  rig.run(4, () => [input(hand, { cx })]);
  for (const m of FAST_MOVES) {
    cx += m * sign;
    rig.step([input(hand, { cx })]);
  }
  rig.run(6, () => [input(hand, { cx })]);
}

const range = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let d = from; step > 0 ? d <= to : d >= to; d += step) out.push(d);
  return out;
};

describe("CardsTracker", () => {
  it("assigns slots by label and flags duplicate", () => {
    const rig = new Rig();
    const f = rig.step([input("Right", { score: 0.6 }), input("Right", { score: 0.9, cx: 0.6 })]);
    expect(f.duplicate).toBe(true);
    expect(f.Right.visible).toBe(true);
    expect(f.Right.screen.x).toBeCloseTo(400);
    expect(f.Left.visible).toBe(false);
  });

  it("keeps a lone hand in its slot when the label flips", () => {
    const rig = new Rig();
    rig.step([input("Right")]);
    const f = rig.step([input("Right", { label: "Left" })]);
    expect(f.Right.visible).toBe(true);
    expect(f.Left.visible).toBe(false);
  });

  it("an open hand facing the camera is open and armed", () => {
    const rig = new Rig();
    rig.run(6, () => [input("Right")]);
    expect(rig.frame.Right.open).toBe(true);
    expect(rig.frame.Right.phase).toBe("armed");
    expect(rig.frame.Right.facing).toBeCloseTo(1);
  });

  it("a fast sideways open hand from either hand increments swipes", () => {
    for (const hand of ["Left", "Right"] as Hand[]) {
      const rig = new Rig();
      swipeWith(rig, hand);
      const f = rig.frame;
      expect(f.swipes).toBe(1);
      expect(f.lastSwipe).toMatchObject({ hand, verdict: "swipe", dir: "left" });
      expect(f.counts.swipeLeft).toBe(1);
      expect(f.records[0]).toMatchObject({ kind: "stroke", hand, verdict: "swipe" });
      expect(f.seq).toBe(1);
    }
  });

  it("swipe direction follows the screen", () => {
    const rig = new Rig();
    swipeWith(rig, "Right", 0.6, -1);
    expect(rig.frame.counts.swipeRight).toBe(1);
    expect(rig.frame.lastSwipe?.dir).toBe("right");
  });

  it("palm turn flips and exposes turn.hand and angle while turning", () => {
    const rig = new Rig();
    rig.run(6, () => [input("Right")]);
    const frames = range(0, 150, 10).map((deg) => ({ ...rig.step([input("Right", { deg })]) }));
    const turning = frames.filter((f) => f.turn.hand === "Right");
    expect(turning.length).toBeGreaterThan(0);
    expect(turning.some((f) => f.turn.angle > 0)).toBe(true);
    expect(rig.frame.flips).toBe(1);
    expect(rig.frame.lastFlip).toMatchObject({ method: "palm", dir: 1, hand: "Right" });
    expect(rig.frame.counts.flipPalm).toBe(1);
    expect(rig.frame.turn).toEqual({ hand: null, angle: 0 });
    expect(rig.frame.swipes).toBe(0);
  });

  it("second hand's turn is ignored while one hand is turning", () => {
    const rig = new Rig();
    rig.run(6, () => [input("Left"), input("Right")]);
    expect(rig.frame.Left.phase).toBe("armed");
    for (const deg of range(0, 60, 10)) rig.step([input("Left"), input("Right", { deg })]);
    expect(rig.frame.turn.hand).toBe("Right");
    const leftPhases: string[] = [];
    for (const deg of range(0, 150, 10)) {
      rig.step([input("Left", { deg }), input("Right", { deg: 60 })]);
      expect(rig.frame.turn.hand).toBe("Right");
      leftPhases.push(rig.frame.Left.phase);
    }
    expect(leftPhases).not.toContain("turning");
    expect(rig.frame.flips).toBe(0);
  });

  it("pinch release flips", () => {
    const rig = new Rig();
    rig.run(3, () => [input("Right", { pinchRatio: 0.1 })]);
    expect(rig.frame.Right.pinched).toBe(true);
    rig.run(3, () => [input("Right", { pinchRatio: 0.6 })]);
    expect(rig.frame.flips).toBe(1);
    expect(rig.frame.lastFlip).toMatchObject({ method: "pinch", dir: 1, hand: "Right" });
    expect(rig.frame.counts.flipPinch).toBe(1);
    expect(rig.frame.records.at(-1)).toMatchObject({ kind: "pinch", verdict: "flip" });
  });

  it("pinch grabbed while turning is ignored on release", () => {
    const rig = new Rig();
    rig.run(6, () => [input("Right")]);
    for (const deg of range(0, 60, 10)) rig.step([input("Right", { deg })]);
    expect(rig.frame.turn.hand).toBe("Right");
    for (const deg of range(60, 180, 10)) rig.step([input("Right", { deg, pinchRatio: 0.1 })]);
    rig.run(3, () => [input("Right", { deg: 180, pinchRatio: 0.6 })]);
    expect(rig.frame.flips).toBe(1);
    expect(rig.frame.lastFlip?.method).toBe("palm");
    expect(rig.frame.counts.pinchIgnored).toBe(1);
    expect(rig.frame.records.find((r) => r.kind === "pinch")).toMatchObject({ verdict: "turning" });
  });

  it("pinch released on a tilted palm is ignored as tilted", () => {
    const rig = new Rig();
    rig.run(3, () => [input("Right", { deg: 70, pinchRatio: 0.1 })]);
    rig.run(3, () => [input("Right", { deg: 70, pinchRatio: 0.6 })]);
    expect(rig.frame.flips).toBe(0);
    expect(rig.frame.records.at(-1)).toMatchObject({ kind: "pinch", verdict: "tilted" });
  });

  it("losing a hand resets it but keeps its last screen", () => {
    const rig = new Rig();
    rig.run(6, () => [input("Right", { cx: 0.2 })]);
    const f = rig.step([]);
    expect(f.Right.visible).toBe(false);
    expect(f.Right.screen.x).toBeCloseTo(800);
    expect(f.Right.phase).toBe("idle");
    expect(f.Right.open).toBe(false);
  });

  it("caps records at maxRecords while seq keeps counting", () => {
    const rig = new Rig({ maxRecords: 3 });
    for (let i = 0; i < 5; i++) {
      rig.run(3, () => [input("Right", { pinchRatio: 0.1 })]);
      rig.run(3, () => [input("Right", { pinchRatio: 0.6 })]);
    }
    expect(rig.frame.records).toHaveLength(3);
    expect(rig.frame.seq).toBe(5);
    expect(rig.frame.flips).toBe(5);
  });

  it("counts match records", () => {
    const rig = new Rig();
    swipeWith(rig, "Right");
    rig.run(3, () => [input("Right", { pinchRatio: 0.1, cx: 0.65 })]);
    rig.run(3, () => [input("Right", { pinchRatio: 0.6, cx: 0.65 })]);
    rig.run(3, () => [input("Right", { deg: 70, pinchRatio: 0.1, cx: 0.65 })]);
    rig.run(3, () => [input("Right", { deg: 70, pinchRatio: 0.6, cx: 0.65 })]);
    const total = Object.values(rig.frame.counts).reduce((a, b) => a + b, 0);
    expect(total).toBe(rig.frame.seq);
    expect(rig.frame.seq).toBeGreaterThanOrEqual(3);
  });

  it("reset clears the same frame object", () => {
    const rig = new Rig();
    swipeWith(rig, "Right");
    const f = rig.frame;
    expect(f.swipes).toBe(1);
    rig.tracker.reset();
    expect(f.swipes).toBe(0);
    expect(f.seq).toBe(0);
    expect(f.records).toHaveLength(0);
    expect(f.lastSwipe).toBeNull();
    expect(f).toEqual(emptyCardsFrame());
  });
});
