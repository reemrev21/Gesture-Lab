import { describe, expect, it } from "vitest";
import { analyzeFist } from "./fist";
import { PointDetector, pointScore, type Curls, type PointUpdate } from "./point";
import { CURLED, buildHand, fistHand, openHand, pointHand } from "./test-hands";

const DT = 1 / 30;

const ON: Curls = { index: 0, middle: 1, ring: 1, pinky: 1 };
const OFF: Curls = { index: 1, middle: 1, ring: 1, pinky: 1 };
const MID: Curls = { index: 0.5, middle: 1, ring: 1, pinky: 1 };

/** 같은 입력을 n 프레임 넣고 마지막 결과와 끝 시각 */
function feed(d: PointDetector, curls: Curls | null, n: number, t0: number): { u: PointUpdate; t: number } {
  let u!: PointUpdate;
  let t = t0;
  for (let i = 0; i < n; i++) {
    u = d.update(curls, t);
    t += DT;
  }
  return { u, t };
}

describe("pointScore", () => {
  it("검지만 편 손은 0.6 이상", () => {
    expect(pointScore(analyzeFist(pointHand()).curls)).toBeGreaterThanOrEqual(0.6);
  });

  it("엄지를 세워도 가리키기", () => {
    expect(pointScore(analyzeFist(pointHand("up")).curls)).toBeGreaterThanOrEqual(0.6);
  });

  it("주먹은 0.4 이하", () => {
    expect(pointScore(analyzeFist(fistHand()).curls)).toBeLessThanOrEqual(0.4);
  });

  it("편 손은 0.4 이하", () => {
    expect(pointScore(analyzeFist(openHand()).curls)).toBeLessThanOrEqual(0.4);
  });

  it("검지·중지를 편 손(브이)은 0.4 이하", () => {
    const v = buildHand({ ring: CURLED, pinky: CURLED }, "side");
    expect(pointScore(analyzeFist(v).curls)).toBeLessThanOrEqual(0.4);
  });

  it("넷 중 가장 어긋난 손가락이 점수를 정한다", () => {
    expect(pointScore({ index: 0.1, middle: 0.9, ring: 0.8, pinky: 0.7 })).toBeCloseTo(0.7, 6);
  });
});

describe("PointDetector", () => {
  it("enterHoldS 동안 이어져야 켜진다", () => {
    const d = new PointDetector();
    expect(d.update(ON, 0).pointing).toBe(false);
    expect(d.update(ON, DT).pointing).toBe(false);
    const u = d.update(ON, 2 * DT);
    expect(u.pointing).toBe(true);
    expect(u.started).toBe(true);
  });

  it("한 프레임 뒤 끊기면 처음부터", () => {
    const d = new PointDetector();
    d.update(ON, 0);
    d.update(OFF, DT);
    expect(d.update(ON, 2 * DT).pointing).toBe(false);
  });

  it("켜진 뒤 exitHoldS 동안 이어져야 꺼진다", () => {
    const d = new PointDetector();
    let { t } = feed(d, ON, 3, 0);
    expect(d.pointing).toBe(true);
    let u: PointUpdate;
    ({ u, t } = feed(d, OFF, 3, t)); // 첫 OFF 부터 0.067초 < exitHoldS
    expect(u.pointing).toBe(true);
    ({ u } = feed(d, OFF, 1, t)); // 네 번째 프레임에서 0.1초
    expect(u.pointing).toBe(false);
    expect(u.ended).toBe(true);
  });

  it("사이값은 상태를 유지한다", () => {
    const on = new PointDetector();
    let { t } = feed(on, ON, 3, 0);
    expect(feed(on, MID, 5, t).u.pointing).toBe(true);

    const off = new PointDetector();
    ({ t } = feed(off, OFF, 3, 0));
    expect(feed(off, MID, 5, t).u.pointing).toBe(false);
  });

  it("손이 없으면 즉시 꺼진다", () => {
    const d = new PointDetector();
    const { t } = feed(d, ON, 3, 0);
    const u = d.update(null, t);
    expect(u.pointing).toBe(false);
    expect(u.ended).toBe(true);
    expect(d.score).toBe(0);
  });

  it("프레임 간격이 maxGapS 를 넘기면 처음부터", () => {
    const d = new PointDetector();
    const { t } = feed(d, ON, 3, 0);
    expect(d.pointing).toBe(true);
    expect(d.update(ON, t + 0.5).pointing).toBe(false);
  });

  it("update 의 score 는 이번 프레임 점수", () => {
    const d = new PointDetector();
    expect(d.update(MID, 0).score).toBeCloseTo(0.5, 6);
  });
});
