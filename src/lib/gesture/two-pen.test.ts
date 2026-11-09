import { beforeEach, describe, expect, it } from "vitest";
import { config } from "../config";
import { analyzeFist } from "./fist";
import { fistHand, pointHand } from "./test-hands";
import type { Hand } from "./two-hand";
import { TwoPenTracker, assignSlots, emptyTwoPen, type PenHandInput, type TwoPenFrame } from "./two-pen";
import type { Curls } from "./point";

const DT = 1 / 30;
const POINT: Curls = analyzeFist(pointHand()).curls;
const FIST: Curls = analyzeFist(fistHand()).curls;
/** poke.test.ts 와 같은 찌르기 깊이 */
const POKE_DEPTHS = [0.6, 0.6, 0.58, 0.555, 0.55, 0.57, 0.58];

function hand(handedness: Hand, x: number, curls: Curls = POINT, score = 0.9, depth = 0.6): PenHandInput {
  return { handedness, score, tip: { x, y: 100 }, curls, depth, palmWidthPx: 120 };
}

describe("TwoPenTracker", () => {
  let pens: TwoPenFrame;
  let tracker: TwoPenTracker;

  beforeEach(() => {
    pens = emptyTwoPen();
    tracker = new TwoPenTracker({
      filter: config.penFilter,
      point: config.point,
      poke: { ...config.poke, depthSmoothing: 1 },
    });
  });

  /** frames[i] 를 (from + i) 번째 프레임으로 넣는다. 다음 프레임 번호를 돌려준다 */
  function feed(frames: PenHandInput[][], from = 0): number {
    frames.forEach((hands, i) => tracker.update(hands, pens, (from + i) * DT, (from + i) * 33));
    return from + frames.length;
  }

  const repeat = (hands: PenHandInput[], n: number): PenHandInput[][] => Array.from({ length: n }, () => hands);

  it("왼손·오른손이 각자 가리키기 상태를 갖는다", () => {
    feed(repeat([hand("Left", 100), hand("Right", 700, FIST)], 3));
    expect(pens.Left.pointing).toBe(true);
    expect(pens.Right.pointing).toBe(false);
    expect(pens.Left.visible).toBe(true);
    expect(pens.Right.visible).toBe(true);
    expect(pens.Left.point.x).toBeCloseTo(100);
    expect(pens.Right.point.x).toBeCloseTo(700);
    expect(pens.duplicate).toBe(false);
  });

  it("한 손만 있으면 다른 자리는 보이지 않는다", () => {
    feed(repeat([hand("Right", 700)], 3));
    expect(pens.Right.pointing).toBe(true);
    expect(pens.Left.visible).toBe(false);
    expect(pens.Left.pointing).toBe(false);
    expect(pens.Left.pointScore).toBe(0);
  });

  it("같은 손이 둘이면 점수 높은 손만 쓰고 duplicate", () => {
    const next = feed([[hand("Right", 100, POINT, 0.9), hand("Right", 700, POINT, 0.6)]]);
    expect(pens.duplicate).toBe(true);
    expect(pens.Right.rawPoint.x).toBe(100);
    expect(pens.Left.visible).toBe(false);
    // 한 손만 남으면 duplicate 가 다시 꺼진다
    feed([[hand("Right", 100)]], next);
    expect(pens.duplicate).toBe(false);
  });

  it("한 손만 보일 때 좌우 라벨이 한 프레임 뒤집혀도 같은 자리를 지킨다", () => {
    let next = feed(repeat([hand("Right", 100)], 3));
    expect(pens.Right.pointing).toBe(true);
    // 라벨만 Left 로 뒤집힌 한 프레임: 오른쪽 자리에 그대로 들어가 가리키기(획)가 끊기지 않는다
    next = feed([[hand("Left", 110)]], next);
    expect(pens.Right.visible).toBe(true);
    expect(pens.Left.visible).toBe(false);
    expect(pens.Right.pointing).toBe(true);
    expect(pens.duplicate).toBe(false);
    next = feed([[hand("Right", 120)]], next);
    expect(pens.Right.visible).toBe(true);
    expect(pens.Left.visible).toBe(false);
    // 손이 한 번 사라지면 자리 고정이 풀려 다음 손은 라벨대로 간다
    next = feed([[]], next);
    feed([[hand("Left", 100)]], next);
    expect(pens.Left.visible).toBe(true);
    expect(pens.Right.visible).toBe(false);
  });

  it("손이 사라지면 필터가 초기화된다", () => {
    let next = feed(repeat([hand("Left", 100)], 5));
    for (let i = 0; i < 2; i++) {
      next = feed([[]], next);
      expect(pens.Left.visible).toBe(false);
      expect(pens.Left.point.x).toBeCloseTo(100);
    }
    feed([[hand("Left", 700)]], next);
    expect(pens.Left.visible).toBe(true);
    expect(pens.Left.point.x).toBeCloseTo(700);
  });

  it("찌르기는 손마다 따로 센다", () => {
    // 가리키기가 켜지고(enterHoldS) 깊이 기준이 잡히도록 두 손 모두 먼저 0.6 에 머문다
    const next = feed(repeat([hand("Left", 100), hand("Right", 700)], 5));
    feed(
      POKE_DEPTHS.map((d) => [hand("Left", 100, POINT, 0.9, d), hand("Right", 700)]),
      next,
    );
    expect(pens.Left.pokes).toBe(1);
    expect(pens.Left.lastPoke?.tip.x).toBe(100);
    expect(pens.Right.pokes).toBe(0);
  });

  it("reset 은 두 손 판정을 처음으로 돌린다", () => {
    const next = feed(repeat([hand("Left", 100), hand("Right", 700)], 3));
    expect(pens.Left.pointing).toBe(true);
    expect(pens.Right.pointing).toBe(true);
    tracker.reset();
    // 판정기의 새 결과가 그대로 쓰이므로 enterHoldS 를 다시 채우기 전까지는 꺼져 있다
    feed([[hand("Left", 100), hand("Right", 700)]], next);
    expect(pens.Left.pointing).toBe(false);
    expect(pens.Right.pointing).toBe(false);
  });
});

describe("assignSlots (공개, 제네릭)", () => {
  type H = { handedness: Hand; score: number; tag: string };
  it("keeps extra fields and solo slot", () => {
    const a: H = { handedness: "Left", score: 0.9, tag: "a" };
    const r = assignSlots([a], "Right");
    expect(r.picked.Right?.tag).toBe("a");
    expect(r.picked.Left).toBeNull();
  });
  it("duplicate keeps higher score", () => {
    const a: H = { handedness: "Right", score: 0.6, tag: "a" };
    const b: H = { handedness: "Right", score: 0.9, tag: "b" };
    const r = assignSlots([a, b], null);
    expect(r.duplicate).toBe(true);
    expect(r.picked.Right?.tag).toBe("b");
    expect(r.picked.Left).toBeNull();
  });
});
