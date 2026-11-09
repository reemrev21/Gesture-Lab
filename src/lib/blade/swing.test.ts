import { describe, expect, it } from "vitest";
import { SwingTracker } from "./swing";

const SHORT = 1000;
const DT = 1 / 30;
/** 한 프레임에 짧은 변의 speed/30 만큼 오른쪽으로 */
const step = (speed: number) => (speed * SHORT) / 30;

describe("SwingTracker", () => {
  it("첫 점은 속도 0, 스윙 아님", () => {
    const s = new SwingTracker();
    expect(s.update({ x: 0, y: 0 }, 0, SHORT)).toMatchObject({ speed: 0, swinging: false, segment: null });
  });

  it("속도 1.2 이상이면 스윙이 시작되고 선분이 생긴다", () => {
    const s = new SwingTracker();
    s.update({ x: 0, y: 0 }, 0, SHORT);
    const r = s.update({ x: step(1.3), y: 0 }, DT, SHORT);
    expect(r.speed).toBeCloseTo(1.3);
    expect(r).toMatchObject({ swinging: true, started: true, strokeId: 1 });
    expect(r.segment).toEqual({ a: { x: 0, y: 0 }, b: { x: step(1.3), y: 0 } });
  });

  it("느린 이동(1.0)은 스윙이 아니고 선분이 없다", () => {
    const s = new SwingTracker();
    s.update({ x: 0, y: 0 }, 0, SHORT);
    expect(s.update({ x: step(1.0), y: 0 }, DT, SHORT)).toMatchObject({ swinging: false, segment: null });
  });

  it("스윙 중 0.6~1.2 로 느려져도 이어지고, 0.6 아래로 떨어지면 끝난다", () => {
    const s = new SwingTracker();
    let x = 0;
    s.update({ x, y: 0 }, 0, SHORT);
    s.update({ x: (x += step(1.5)), y: 0 }, DT, SHORT);
    const mid = s.update({ x: (x += step(0.8)), y: 0 }, 2 * DT, SHORT);
    expect(mid).toMatchObject({ swinging: true, started: false, strokeId: 1 });
    expect(mid.segment).not.toBeNull();
    expect(s.update({ x: (x += step(0.4)), y: 0 }, 3 * DT, SHORT)).toMatchObject({ swinging: false, segment: null });
    // 다시 빨라지면 새 스윙
    expect(s.update({ x: (x += step(2)), y: 0 }, 4 * DT, SHORT)).toMatchObject({ started: true, strokeId: 2 });
  });

  it("짧은 변의 40% 를 넘게 튀면 버린다 (다른 손으로 넘어감)", () => {
    const s = new SwingTracker();
    s.update({ x: 0, y: 0 }, 0, SHORT);
    expect(s.update({ x: 0.41 * SHORT, y: 0 }, DT, SHORT)).toMatchObject({ jumped: true, swinging: false, segment: null });
    // 튄 자리에서 다시 잰다
    expect(s.update({ x: 0.41 * SHORT + step(1.5), y: 0 }, 2 * DT, SHORT).swinging).toBe(true);
  });

  it("인식 간격이 0.25초를 넘으면 처음부터 잰다", () => {
    const s = new SwingTracker();
    s.update({ x: 0, y: 0 }, 0, SHORT);
    expect(s.update({ x: 200, y: 0 }, 0.3, SHORT)).toMatchObject({ speed: 0, swinging: false, segment: null });
  });

  it("손이 없으면 초기화", () => {
    const s = new SwingTracker();
    s.update({ x: 0, y: 0 }, 0, SHORT);
    s.update({ x: step(2), y: 0 }, DT, SHORT);
    expect(s.update(null, 2 * DT, SHORT).swinging).toBe(false);
    expect(s.update({ x: 500, y: 0 }, 3 * DT, SHORT).speed).toBe(0);
  });
});
