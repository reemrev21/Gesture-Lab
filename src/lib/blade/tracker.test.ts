import { describe, expect, it } from "vitest";
import type { Curls } from "@/lib/gesture/point";
import { assignSlots, type HandInput } from "./hands";
import { BLADE } from "./options";
import { BladeTracker, easePoint, predictHand } from "./tracker";

const POINT: Curls = { index: 0, middle: 1, ring: 1, pinky: 1 };
const input = (handedness: "Left" | "Right", x: number, score = 0.9): HandInput => ({
  handedness,
  score,
  tip: { x, y: 300 },
  curls: POINT,
});

describe("assignSlots (two-pen 과 같은 규칙)", () => {
  it("한 손만 보이면 직전 자리를 이어 간다", () => {
    const { picked } = assignSlots([input("Left", 0)], "Right");
    expect(picked.Right?.tip.x).toBe(0);
    expect(picked.Left).toBeNull();
  });

  it("같은 라벨이 둘이면 점수 높은 쪽 + duplicate", () => {
    const r = assignSlots([input("Right", 1, 0.5), input("Right", 2, 0.8)], null);
    expect(r.duplicate).toBe(true);
    expect(r.picked.Right?.tip.x).toBe(2);
  });
});

describe("BladeTracker", () => {
  it("검지를 편 손이 빠르게 그으면 그 손에 베는 선분이 생긴다", () => {
    const t = new BladeTracker();
    const SHORT = 720;
    let tS = 0;
    let last = t.update([input("Right", 100)], tS, 0, SHORT);
    for (let i = 1; i <= 4; i++) last = t.update([input("Right", 100 + i * 2)], (tS += 1 / 30), tS * 1000, SHORT);
    expect(last.Right.cutting).toBe(true);
    expect(last.Right.segment).toBeNull();
    // 한 프레임에 짧은 변의 0.1 (= 속도 3)
    last = t.update([input("Right", 108 + 72)], (tS += 1 / 30), tS * 1000, SHORT);
    expect(last.Right).toMatchObject({ swinging: true, started: true, cutting: true });
    expect(last.Right.segment).not.toBeNull();
    expect(last.Left.visible).toBe(false);
  });
});

describe("반응 속도", () => {
  const SHORT = 720;
  /** 오른손을 x=108 에 멈춰 두다가 한 프레임에 72px(속도 3) 긋는다 */
  function swingOnce() {
    const t = new BladeTracker();
    let tS = 0;
    for (let i = 0; i <= 4; i++) t.update([input("Right", 108)], (tS = i / 30), tS * 1000, SHORT);
    tS += 1 / 30;
    const r = t.update([input("Right", 180)], tS, tS * 1000, SHORT).Right;
    return { r, wallMs: tS * 1000 };
  }

  it("커서 필터가 그림펜보다 가벼워 휘두른 첫 프레임에 30px 안으로 따라온다 (그림펜 필터면 약 41px)", () => {
    const { r } = swingOnce();
    expect(r.swinging).toBe(true);
    expect(r.raw.x - r.point.x).toBeLessThan(30);
    expect(r.velocity.x).toBeCloseTo(72 * 30, 5);
  });

  it("스윙 중이면 받은 뒤 지난 시간 + leadMs 만큼 앞을 그리고, 베는 선분 끝도 거기까지 늘린다", () => {
    const { r, wallMs } = swingOnce();
    const p = predictHand(r, wallMs + 2, SHORT);
    const ahead = (2160 * (2 + BLADE.predict.leadMs)) / 1000;
    expect(p.point.x).toBeCloseTo(180 + ahead, 5);
    expect(p.point.y).toBe(300);
    expect(p.segment).toEqual({ a: { x: 108, y: 300 }, b: p.point });
    // 원래 손은 그대로
    expect(r.segment?.b.x).toBe(180);
  });

  it("예측은 maxMs 와 짧은 변의 maxFrac 를 넘지 않는다", () => {
    const { r, wallMs } = swingOnce();
    const late = predictHand(r, wallMs + 1000, SHORT);
    expect(late.point.x - 180).toBeCloseTo(Math.min((2160 * BLADE.predict.maxMs) / 1000, BLADE.predict.maxFrac * SHORT), 5);
    const fast = predictHand({ ...r, velocity: { x: 20000, y: 0 } }, wallMs + 20, SHORT);
    expect(fast.point.x - 180).toBeCloseTo(BLADE.predict.maxFrac * SHORT, 5);
  });

  it("스윙이 아니면 원래 손을 그대로 돌려준다", () => {
    const t = new BladeTracker();
    const r = t.update([input("Right", 100)], 0, 0, SHORT).Right;
    expect(predictHand(r, 30, SHORT)).toBe(r);
  });
});

describe("easePoint", () => {
  it("시간 상수만큼 지나면 남은 거리의 1/e 만 남는다", () => {
    const p = easePoint({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.03, 0.03);
    expect(p.x).toBeCloseTo(100 * (1 - Math.exp(-1)), 5);
  });

  it("처음(prev 없음)이거나 tau 가 0 이면 목표 그대로", () => {
    expect(easePoint(null, { x: 5, y: 6 }, 0.016, 0.03)).toEqual({ x: 5, y: 6 });
    expect(easePoint({ x: 0, y: 0 }, { x: 5, y: 6 }, 0.016, 0)).toEqual({ x: 5, y: 6 });
  });
});
