import { describe, expect, it } from "vitest";
import { analyzeFist } from "@/lib/gesture/fist";
import { fistHand, openHand, pointHand } from "@/lib/gesture/test-hands";
import type { Curls } from "@/lib/gesture/point";
import { HoldToggle, PoseTracker } from "./pose";

const POINT: Curls = { index: 0, middle: 1, ring: 1, pinky: 1 };
const OPEN: Curls = { index: 0, middle: 0, ring: 0, pinky: 0 };
const FIST: Curls = { index: 1, middle: 1, ring: 1, pinky: 1 };
/** 빠른 스윙 중 모션 블러로 가리키기 점수가 무너진 프레임 */
const BLUR: Curls = { index: 0.7, middle: 0.3, ring: 0.3, pinky: 0.3 };
const DT = 1 / 30;

/** 같은 자세를 n 프레임 넣고 마지막 결과를 돌려준다 */
function feed(t: PoseTracker, curls: Curls | null, n: number, start: { tS: number }) {
  let last = t.update(curls, start.tS);
  for (let i = 1; i < n; i++) last = t.update(curls, (start.tS += DT));
  start.tS += DT;
  return last;
}

describe("HoldToggle", () => {
  it("켜짐 조건이 holdS 이어져야 켜지고, 꺼짐 조건이 holdS 이어져야 꺼진다", () => {
    const h = new HoldToggle(0.1);
    expect(h.update(true, false, 0)).toBe(false);
    expect(h.update(true, false, 0.05)).toBe(false);
    expect(h.update(true, false, 0.1)).toBe(true);
    expect(h.update(false, true, 0.15)).toBe(true);
    expect(h.update(false, false, 0.2)).toBe(true); // 사이 값이면 유지, 대기 초기화
    expect(h.update(false, true, 0.25)).toBe(true);
    expect(h.update(false, true, 0.35)).toBe(false);
  });
});

describe("PoseTracker", () => {
  it("실제 손 모양: 검지만 편 손은 가리키기, 편 손은 손날, 쥔 손은 주먹", () => {
    const pose = (world: ReturnType<typeof openHand>) => {
      const t = new PoseTracker();
      return feed(t, analyzeFist(world).curls, 6, { tS: 0 }).pose;
    };
    expect(pose(pointHand())).toBe("point");
    expect(pose(openHand())).toBe("blade");
    expect(pose(fistHand())).toBe("fist");
  });

  it("가리키기 중 1~2 프레임 흔들려도 계속 벤다", () => {
    const t = new PoseTracker();
    const clock = { tS: 0 };
    expect(feed(t, POINT, 4, clock).cutting).toBe(true);
    expect(feed(t, BLUR, 2, clock).cutting).toBe(true);
    expect(feed(t, POINT, 1, clock).cutting).toBe(true);
  });

  it("가리키기가 꺼지고 유예 0.25초가 지나면 칼날이 아니다", () => {
    const t = new PoseTracker();
    const clock = { tS: 0 };
    feed(t, POINT, 4, clock);
    // 가리키기는 exitHoldS(0.08) 뒤 꺼진다. 그 뒤 0.25초까지는 유예
    expect(feed(t, BLUR, 6, clock).cutting).toBe(true);
    expect(feed(t, BLUR, 6, clock).cutting).toBe(false);
  });

  it("유예 중 주먹이 0.1초 유지돼 확정되면 바로 끊긴다", () => {
    const t = new PoseTracker();
    const clock = { tS: 0 };
    feed(t, POINT, 4, clock);
    const r = feed(t, FIST, 5, clock);
    expect(r.fistOn).toBe(true);
    expect(r.cutting).toBe(false);
    expect(r.pose).toBe("fist");
  });

  it("유예 중 손날이 확정되면 칼날이 아니다 (일섬 판정으로 넘어간다)", () => {
    const t = new PoseTracker();
    const clock = { tS: 0 };
    feed(t, POINT, 4, clock);
    const r = feed(t, OPEN, 5, clock);
    expect(r.bladeOn).toBe(true);
    expect(r.cutting).toBe(false);
    expect(r.pose).toBe("blade");
  });

  it("손이 없으면 즉시 아무것도 아니다", () => {
    const t = new PoseTracker();
    const clock = { tS: 0 };
    feed(t, POINT, 4, clock);
    expect(feed(t, null, 1, clock)).toMatchObject({ pose: "none", cutting: false });
  });
});
