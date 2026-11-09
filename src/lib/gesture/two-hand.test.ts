import { describe, expect, it } from "vitest";
import { fistHand } from "./test-hands";
import { TwoHandPunchTracker, type Hand, type TwoHandInput } from "./two-hand";
import type { Vec2 } from "./types";

const DT = 1 / 30;
const VIDEO = { width: 1000, height: 1000 };
const FIST = fistHand();

/** 1000×1000 비디오에서 손바닥 폭 80px(= 1px 당 1mm), 중심 (cx, cy) px 인 정규화 랜드마크 */
function screenHand(cx: number, cy: number): Vec2[] {
  const pts: Vec2[] = Array.from({ length: 21 }, () => ({ x: cx / 1000, y: cy / 1000 }));
  pts[5] = { x: (cx - 40) / 1000, y: (cy - 20) / 1000 };
  pts[17] = { x: (cx + 40) / 1000, y: (cy - 20) / 1000 };
  pts[0] = { x: cx / 1000, y: (cy + 40) / 1000 };
  return pts;
}

function hand(handedness: Hand, x: number, score = 0.9): TwoHandInput {
  return { landmarks: screenHand(x, 500), world: FIST, handedness, score, screen: { x, y: 500 } };
}

/** 엄지 끝만 검지 끝에서 gapPx 만큼 떨어뜨린 손. 손바닥 폭 80px 이 기준이라 집게 비율은 gapPx / 80 */
function pinchHand(handedness: Hand, x: number, gapPx: number): TwoHandInput {
  const h = hand(handedness, x);
  h.landmarks[4] = { x: (x + gapPx) / 1000, y: 0.5 };
  return h;
}

/** 정지(주먹 인식 + 막 들어온 손 구간) 뒤 빠르게 옮기는 프레임당 이동량(px). 100px/프레임 = 3 m/s */
const PUNCH_STEPS = [...Array<number>(10).fill(0), 20, 80, 150, 200, 150, 40, 5, 0, 0];

describe("TwoHandPunchTracker", () => {
  it("왼손이 휘두르면 왼손 펀치만 나오고 가만히 있는 오른손은 재지 않는다", () => {
    const tracker = new TwoHandPunchTracker();
    let x = 100;
    const punches = PUNCH_STEPS.flatMap((dx, i) => {
      x += dx;
      return tracker.update([hand("Left", x), hand("Right", 800)], VIDEO, i * DT).punches;
    });
    expect(punches).toHaveLength(1);
    expect(punches[0].hand).toBe("Left");
  });

  it("양손이 번갈아 치면 손마다 따로 잰다", () => {
    const tracker = new TwoHandPunchTracker();
    let lx = 100;
    let rx = 600;
    const still = Array<number>(PUNCH_STEPS.length).fill(0);
    // 왼손이 먼저 치고, 이어서 오른손이 친다
    const leftSteps = [...PUNCH_STEPS, ...still];
    const rightSteps = [...still, ...PUNCH_STEPS];
    const punches = leftSteps.flatMap((ldx, i) => {
      lx += ldx;
      rx += rightSteps[i];
      return tracker.update([hand("Left", lx), hand("Right", rx)], VIDEO, i * DT).punches;
    });
    expect(punches.map((p) => p.hand)).toEqual(["Left", "Right"]);
  });

  it("손마다 보이는지·주먹인지·화면 위치를 따로 낸다", () => {
    const tracker = new TwoHandPunchTracker();
    let f = tracker.update([hand("Right", 700)], VIDEO, 0);
    for (let i = 1; i < 10; i++) f = tracker.update([hand("Right", 700)], VIDEO, i * DT);
    expect(f.Right.visible).toBe(true);
    expect(f.Right.fist).toBe(true);
    expect(f.Right.screen).toEqual({ x: 700, y: 500 });
    expect(f.Left.visible).toBe(false);
    expect(f.Left.fist).toBe(false);
    expect(f.duplicate).toBe(false);
  });

  it("두 손이 같은 손으로 잡히면 알리고, 점수가 높은 손만 잰다", () => {
    const tracker = new TwoHandPunchTracker();
    const f = tracker.update([hand("Right", 200, 0.7), hand("Right", 800, 0.95)], VIDEO, 0);
    expect(f.duplicate).toBe(true);
    expect(f.Right.screen).toEqual({ x: 800, y: 500 });
    expect(f.Left.visible).toBe(false);
  });

  it("손이 사라져도 마지막 화면 위치를 기억한다", () => {
    const tracker = new TwoHandPunchTracker();
    tracker.update([hand("Left", 300)], VIDEO, 0);
    const f = tracker.update([], VIDEO, DT);
    expect(f.Left.visible).toBe(false);
    expect(f.Left.screen).toEqual({ x: 300, y: 500 });
  });
});

describe("HandMeasure 의 norm·pinchRatio", () => {
  it("고른 손의 손바닥 중심(정규화)과 영상 기준 집게 비율을 낸다", () => {
    const f = new TwoHandPunchTracker().update([pinchHand("Right", 700, 20)], VIDEO, 0);
    expect(f.Right.norm.x).toBeCloseTo(0.7);
    expect(f.Right.norm.y).toBeCloseTo(0.5);
    expect(f.Right.pinchRatio).toBeCloseTo(20 / 80);
    expect(f.Left.pinchRatio).toBeNull();
  });

  it("같은 손이 둘이면 점수 높은 쪽의 값이다", () => {
    const f = new TwoHandPunchTracker().update([hand("Right", 300, 0.5), hand("Right", 700, 0.9)], VIDEO, 0);
    expect(f.duplicate).toBe(true);
    expect(f.Right.norm.x).toBeCloseTo(0.7);
  });

  it("손이 사라지면 norm 은 마지막 값, pinchRatio 는 null", () => {
    const t = new TwoHandPunchTracker();
    t.update([hand("Left", 200)], VIDEO, 0);
    const f = t.update([], VIDEO, DT);
    expect(f.Left.visible).toBe(false);
    expect(f.Left.norm.x).toBeCloseTo(0.2);
    expect(f.Left.pinchRatio).toBeNull();
  });
});
