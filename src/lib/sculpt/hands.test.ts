import { describe, expect, it } from "vitest";
import type { Vec2 } from "../gesture/types";
import { elevationFromRoll, handRoll, sculptMode, touchFrom, type TouchOptions } from "./hands";

const opts: TouchOptions = { inset: 0.1, minRadius: 0.05, maxLevel: 0.6 };

describe("touchFrom", () => {
  it("두 손 사이 간격의 절반에서 손바닥 여유를 뺀 값이 굵기, 평균 높이에서 바닥을 뺀 값이 높이", () => {
    expect(touchFrom({ x: -1, y: 0.5 }, { x: 1, y: 0.5 }, -1, opts)).toEqual({ y: 1.5, radius: 0.9 });
  });

  it("왼손·오른손이 바뀌어도 같다", () => {
    expect(touchFrom({ x: 1, y: 0.5 }, { x: -1, y: 0.5 }, -1, opts)).toEqual({ y: 1.5, radius: 0.9 });
  });

  it("두 손 높이가 너무 다르면 null", () => {
    expect(touchFrom({ x: -1, y: 1 }, { x: 1, y: 0 }, -1, opts)).toBeNull();
    expect(touchFrom({ x: -1, y: 0.3 }, { x: 1, y: 0 }, -1, opts)).not.toBeNull();
  });

  it("손이 겹치면 최소 굵기", () => {
    expect(touchFrom({ x: 0, y: 0 }, { x: 0.1, y: 0 }, -1, opts)?.radius).toBe(0.05);
  });
});

describe("handRoll", () => {
  const video = { width: 1280, height: 720 };
  function hand(wrist: Vec2, middleMcp: Vec2): Vec2[] {
    const pts = Array.from({ length: 21 }, () => ({ x: 0, y: 0 }));
    pts[0] = wrist;
    pts[9] = middleMcp;
    return pts;
  }

  it("손가락이 위를 보면 0", () => {
    expect(handRoll(hand({ x: 0.5, y: 0.6 }, { x: 0.5, y: 0.4 }), video)).toBeCloseTo(0);
  });

  it("거울 화면에서 손가락이 오른쪽을 보면 +90°", () => {
    // 랜드마크 x 가 줄면 거울 화면에서는 오른쪽
    expect(handRoll(hand({ x: 0.5, y: 0.5 }, { x: 0.4, y: 0.5 }), video)).toBeCloseTo(Math.PI / 2);
  });

  it("왼쪽이면 -90°", () => {
    expect(handRoll(hand({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }), video)).toBeCloseTo(-Math.PI / 2);
  });

  it("영상 종횡비를 보정한다 (정규화 좌표 같은 변화라도 가로가 더 길다)", () => {
    const roll = handRoll(hand({ x: 0.5, y: 0.5 }, { x: 0.4, y: 0.4 }), video);
    expect(roll).toBeGreaterThan(Math.PI / 4);
  });
});

describe("elevationFromRoll", () => {
  const o = { rollMax: Math.PI / 2, min: 10, max: 70 };

  it("기울이지 않으면 최소, 끝까지 기울이면 최대", () => {
    expect(elevationFromRoll(0, o)).toBe(10);
    expect(elevationFromRoll(Math.PI / 2, o)).toBe(70);
    expect(elevationFromRoll(Math.PI, o)).toBe(70);
  });

  it("어느 쪽으로 기울여도 같다", () => {
    expect(elevationFromRoll(-Math.PI / 4, o)).toBe(elevationFromRoll(Math.PI / 4, o));
    expect(elevationFromRoll(Math.PI / 4, o)).toBe(40);
  });
});

describe("sculptMode", () => {
  it("두 손이면 빚기, 한 손이면 살펴보기, 없으면 none, 같은 손 둘이면 duplicate", () => {
    expect(sculptMode(true, true, false)).toBe("shape");
    expect(sculptMode(true, false, false)).toBe("look");
    expect(sculptMode(false, true, false)).toBe("look");
    expect(sculptMode(false, false, false)).toBe("none");
    expect(sculptMode(true, false, true)).toBe("duplicate");
  });
});
