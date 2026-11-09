import { describe, expect, it } from "vitest";
import { PinchTracker, type PinchReleaseReason, type PinchUpdate } from "./pinch";

const DT = 33; // 30fps

type Transition = { kind: "grabbed" } | { kind: "released"; reason: PinchReleaseReason };

/** 비율 열을 30fps 로 먹이고 마지막 결과와 전이 목록을 돌려준다 */
function feed(tracker: PinchTracker, ratios: (number | null)[], startMs = 0) {
  const transitions: Transition[] = [];
  let last: PinchUpdate = { held: false, grabbed: false, released: null };
  ratios.forEach((ratio, i) => {
    last = tracker.update(ratio, startMs + i * DT);
    if (last.grabbed) transitions.push({ kind: "grabbed" });
    if (last.released) transitions.push({ kind: "released", reason: last.released });
  });
  return { last, transitions };
}

const nulls = (n: number): null[] => Array.from({ length: n }, () => null);

describe("PinchTracker", () => {
  it("벌린 손은 잡지 않는다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.8, 0.8, 0.8]);
    expect(last.held).toBe(false);
    expect(transitions).toEqual([]);
  });

  it("닫힘 값 한 프레임으로는 잡지 않는다", () => {
    const { last } = feed(new PinchTracker(), [0.8, 0.2]);
    expect(last.held).toBe(false);
  });

  it("닫힘 값이 연속 2프레임이면 잡는다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.8, 0.2, 0.2]);
    expect(last.grabbed).toBe(true);
    expect(last.held).toBe(true);
    expect(transitions).toEqual([{ kind: "grabbed" }]);
  });

  it("연속 카운트는 끊기면 처음부터", () => {
    const { last } = feed(new PinchTracker(), [0.8, 0.2, 0.5, 0.2]);
    expect(last.held).toBe(false);
  });

  it("잡은 뒤 사이값(0.3)은 유지한다", () => {
    const { last } = feed(new PinchTracker(), [0.2, 0.2, 0.3, 0.3, 0.3]);
    expect(last.held).toBe(true);
    expect(last.released).toBeNull();
  });

  it("열림 값이 연속 2프레임이면 놓는다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.2, 0.2, 0.5, 0.5]);
    expect(last.released).toBe("released");
    expect(last.held).toBe(false);
    expect(transitions).toEqual([{ kind: "grabbed" }, { kind: "released", reason: "released" }]);
  });

  it("열림 값 한 프레임 뒤 다시 닫히면 유지", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.2, 0.2, 0.5, 0.2, 0.2]);
    expect(last.held).toBe(true);
    expect(transitions).toEqual([{ kind: "grabbed" }]);
  });

  it("손이 사라져도 graceMs 안에는 유지", () => {
    const { last } = feed(new PinchTracker(), [0.2, 0.2, ...nulls(6)]); // 6×33 = 198ms
    expect(last.held).toBe(true);
    expect(last.released).toBeNull();
  });

  it("graceMs 를 넘기면 lost 로 놓는다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.2, 0.2, ...nulls(10)]); // 10×33 = 330ms
    expect(last.held).toBe(false);
    expect(transitions).toEqual([{ kind: "grabbed" }, { kind: "released", reason: "lost" }]);
  });

  it("grace 안에 손이 돌아오면 계속 든다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.2, 0.2, ...nulls(5), 0.2, 0.2]);
    expect(last.held).toBe(true);
    expect(last.released).toBeNull();
    expect(transitions).toEqual([{ kind: "grabbed" }]);
  });

  it("벌린 상태에서 null 은 아무 일도 없다", () => {
    const { last, transitions } = feed(new PinchTracker(), [0.8, null, null]);
    expect(last.held).toBe(false);
    expect(transitions).toEqual([]);
  });

  it("reset 뒤에는 처음부터", () => {
    const tracker = new PinchTracker();
    feed(tracker, [0.2, 0.2]);
    tracker.reset();
    const { last } = feed(tracker, [0.2], 1000);
    expect(last.held).toBe(false);
  });

  it("releaseFrames 를 따로 주면 놓기만 그만큼 연속이어야 한다", () => {
    const tracker = new PinchTracker({ frames: 2, releaseFrames: 3 });
    const two = feed(tracker, [0.2, 0.2, 0.5, 0.5]);
    expect(two.last.held).toBe(true);
    expect(two.last.released).toBeNull();

    const three = feed(tracker, [0.5], 4 * DT);
    expect(three.last.held).toBe(false);
    expect(three.last.released).toBe("released");
  });

  it("releaseFrames 가 있어도 잡기는 frames 를 따른다", () => {
    const { last } = feed(new PinchTracker({ frames: 2, releaseFrames: 3 }), [0.8, 0.2, 0.2]);
    expect(last.grabbed).toBe(true);
  });

  it("releaseFrames 연속 카운트도 끊기면 처음부터", () => {
    const { last, transitions } = feed(new PinchTracker({ frames: 2, releaseFrames: 3 }), [0.2, 0.2, 0.5, 0.5, 0.2, 0.5, 0.5]);
    expect(last.held).toBe(true);
    expect(transitions).toEqual([{ kind: "grabbed" }]);
  });
});
