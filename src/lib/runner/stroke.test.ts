import { describe, expect, it } from "vitest";
import { StrokeDetector, type ScalarStroke, type StrokeOptions } from "./stroke";

const OPTS: StrokeOptions = { startSpeed: 2, endRatio: 0.4, maxDurationS: 0.5, smoothing: 1, maxGapS: 0.15 };
const DT = 1 / 30;

/** 값 목록을 30fps 로 넣고 끝난 스트로크를 모은다 */
function feed(d: StrokeDetector, values: number[], aux: number[] = [], t0 = 0): ScalarStroke[] {
  const out: ScalarStroke[] = [];
  values.forEach((v, i) => {
    const s = d.push(t0 + i * DT, v, aux[i] ?? 0);
    if (s) out.push(s);
  });
  return out;
}

describe("StrokeDetector", () => {
  it("가만히 있으면 스트로크가 없다", () => {
    expect(feed(new StrokeDetector(OPTS), [0, 0, 0, 0, 0, 0])).toEqual([]);
  });

  it("빠르게 올랐다 멈추면 한 번: 방향 +1, 시작 직전 값 → 끝 값, 최고 속도", () => {
    const [s, ...rest] = feed(new StrokeDetector(OPTS), [0, 0, 0.2, 0.4, 0.6, 0.6, 0.6]);
    expect(rest).toEqual([]);
    expect(s.dir).toBe(1);
    expect(s.from).toBeCloseTo(0);
    expect(s.to).toBeCloseTo(0.6);
    expect(s.peak).toBeCloseTo(6);
  });

  it("내려가면 방향 −1", () => {
    const [s] = feed(new StrokeDetector(OPTS), [0, 0, -0.2, -0.4, -0.4, -0.4]);
    expect(s.dir).toBe(-1);
    expect(s.to).toBeCloseTo(-0.4);
  });

  it("startSpeed 보다 느리면 시작하지 않는다", () => {
    expect(feed(new StrokeDetector(OPTS), [0, 0.05, 0.1, 0.15, 0.2, 0.2, 0.2])).toEqual([]);
  });

  it("방향이 꺾이면 그 자리에서 끊고, 되돌아가는 쪽은 다음 스트로크가 된다", () => {
    const strokes = feed(new StrokeDetector(OPTS), [0, 0, 0.3, 0.6, 0.3, 0, 0, 0]);
    expect(strokes.map((s) => s.dir)).toEqual([1, -1]);
    expect(strokes[0].to).toBeCloseTo(0.6);
    expect(strokes[1].from).toBeCloseTo(0.6);
    expect(strokes[1].to).toBeCloseTo(0);
  });

  it("평활화된 속도의 꼬리(실제로는 이미 멈춤)로 스트로크를 새로 시작하지 않는다", () => {
    const d = new StrokeDetector({ ...OPTS, startSpeed: 1.5, endRatio: 0.5, smoothing: 0.6 });
    const strokes = feed(d, [0, 0, 0.15, 0.3, 0.45, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6]);
    expect(strokes.map((s) => s.dir)).toEqual([1]);
    expect(d.active).toBe(false);
  });

  it("보조 값의 시작·끝도 함께 돌려준다", () => {
    const [s] = feed(new StrokeDetector(OPTS), [0, 0, 0.2, 0.4, 0.4, 0.4], [5, 5, 5.1, 5.2, 5.2, 5.2]);
    expect(s.auxFrom).toBeCloseTo(5);
    expect(s.auxTo).toBeCloseTo(5.2);
  });

  it("샘플이 maxGapS 넘게 끊기면 진행 중이던 스트로크를 버린다", () => {
    const d = new StrokeDetector(OPTS);
    expect(feed(d, [0, 0, 0.2, 0.4])).toEqual([]);
    expect(d.active).toBe(true);
    expect(d.push(1, 0.4, 0)).toBeNull();
    expect(d.active).toBe(false);
    expect(feed(d, [0.4, 0.4, 0.4], [], 1 + DT)).toEqual([]);
  });

  it("reset 은 진행 중인 스트로크를 버린다", () => {
    const d = new StrokeDetector(OPTS);
    feed(d, [0, 0, 0.2, 0.4]);
    d.reset();
    expect(d.active).toBe(false);
    expect(feed(d, [0.4, 0.4, 0.4], [], 1)).toEqual([]);
  });
});
