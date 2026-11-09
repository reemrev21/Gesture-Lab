import { describe, expect, it } from "vitest";
import { DrawGate, isJump, lineWidthFor, trimTail, type StrokePoint } from "./strokes";

const pts = (n: number): StrokePoint[] =>
  Array.from({ length: n }, (_, i) => ({ x: i, y: i * 2, tS: i / 30 }));

describe("trimTail", () => {
  it("마지막 60ms 의 점을 버린다", () => {
    const out = trimTail(pts(10), 0.06);
    expect(out).toHaveLength(8);
    expect(out[7]).toEqual({ x: 7, y: 14 });
  });
  it("짧은 선은 첫 점 하나로 남는다", () => {
    expect(trimTail(pts(2), 0.06)).toEqual([{ x: 0, y: 0 }]);
  });
  it("빈 입력은 빈 배열", () => {
    expect(trimTail([], 0.06)).toEqual([]);
  });
  it("경계의 점(tS 가 정확히 마지막 − dropS)은 남긴다", () => {
    // 0.25 는 이진수로 정확해서 부동소수점 운에 기대지 않는다
    const three: StrokePoint[] = [
      { x: 0, y: 0, tS: 0 },
      { x: 1, y: 1, tS: 0.25 },
      { x: 2, y: 2, tS: 0.5 },
    ];
    expect(trimTail(three, 0.25)).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]);
  });
  it("남는 점은 tS 없이 x·y 만", () => {
    for (const p of trimTail(pts(10), 0.06)) expect("tS" in p).toBe(false);
    for (const p of trimTail(pts(2), 0.06)) expect("tS" in p).toBe(false);
  });
});

describe("lineWidthFor", () => {
  it("1280×720 → 6", () => expect(lineWidthFor({ width: 1280, height: 720 })).toBe(6));
  it("1920×1080 → 9", () => expect(lineWidthFor({ width: 1920, height: 1080 })).toBe(9));
  it("400×300 → 3 (하한)", () => expect(lineWidthFor({ width: 400, height: 300 })).toBe(3));
  it("4000×3000 → 12 (상한)", () => expect(lineWidthFor({ width: 4000, height: 3000 })).toBe(12));
});

describe("DrawGate", () => {
  const on = { visible: true, pointing: true, inStrip: false };
  it("가리키면 그린다", () => {
    const g = new DrawGate();
    const r = g.update(on);
    expect(r.drawing).toBe(true);
    expect(r.strokeStarted).toBe(true);
    expect(g.update(on).strokeStarted).toBe(false);
  });
  it("띠에 들어가면 멈추고 잠긴다", () => {
    const g = new DrawGate();
    g.update(on);
    const r = g.update({ ...on, inStrip: true });
    expect(r).toMatchObject({ drawing: false, locked: true, strokeEnded: true });
  });
  it("띠에서 나와도 가리키는 동안은 잠겨 있다", () => {
    const g = new DrawGate();
    g.update(on);
    g.update({ ...on, inStrip: true });
    const r = g.update(on);
    expect(r.drawing).toBe(false);
    expect(r.locked).toBe(true);
  });
  it("띠 밖에서 가리키기를 풀면 잠금이 풀린다", () => {
    const g = new DrawGate();
    g.update(on);
    g.update({ ...on, inStrip: true });
    expect(g.update({ ...on, pointing: false }).locked).toBe(false);
    expect(g.update(on).drawing).toBe(true);
  });
  it("손이 사라지면 잠금이 풀린다", () => {
    for (const inStrip of [false, true]) {
      const g = new DrawGate();
      g.update({ ...on, inStrip: true });
      expect(g.locked).toBe(true);
      expect(g.update({ visible: false, pointing: false, inStrip }).locked).toBe(false);
    }
  });
  it("띠 안에서 가리키기를 풀어도 아직 잠겨 있다", () => {
    const g = new DrawGate();
    g.update({ ...on, inStrip: true });
    expect(g.update({ visible: true, pointing: false, inStrip: true }).locked).toBe(true);
  });
  it("주먹을 쥐면 선이 끝난다", () => {
    const g = new DrawGate();
    g.update(on);
    const r = g.update({ ...on, pointing: false });
    expect(r.strokeEnded).toBe(true);
    expect(r.drawing).toBe(false);
  });
  it("reset 은 처음 상태로 돌린다", () => {
    const g = new DrawGate();
    g.update({ ...on, inStrip: true });
    g.reset();
    expect(g.drawing).toBe(false);
    expect(g.locked).toBe(false);
  });
});

describe("isJump", () => {
  const o = { x: 0, y: 0 };
  it("짧은 변 720, frac 0.4 → 288 은 거짓(경계 포함 안 함), 289 는 참", () => {
    expect(isJump(o, { x: 288, y: 0 }, 720, 0.4)).toBe(false);
    expect(isJump(o, { x: 289, y: 0 }, 720, 0.4)).toBe(true);
  });
  it("대각선 거리로 판정한다", () => {
    expect(isJump(o, { x: 200, y: 220 }, 720, 0.4)).toBe(true); // ≈ 297
    expect(isJump(o, { x: 200, y: 200 }, 720, 0.4)).toBe(false); // ≈ 283
  });
  it("frac 0 이면 어떤 이동도 참, 같은 점은 거짓", () => {
    expect(isJump(o, { x: 1, y: 0 }, 720, 0)).toBe(true);
    expect(isJump({ x: 5, y: 5 }, { x: 5, y: 5 }, 720, 0)).toBe(false);
  });
});
