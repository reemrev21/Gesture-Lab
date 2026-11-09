import { describe, expect, it } from "vitest";
import { DEFAULT_CLAY_OPTIONS, clayVolume, createClay, press, radiusAt, ringHeights, stretchTo, type ClayOptions } from "./clay";

const opts: ClayOptions = {
  ...DEFAULT_CLAY_OPTIONS,
  rings: 9,
  radius0: 1,
  height0: 2,
  minRadius: 0.1,
  maxRadius: 3,
  minHeight: 0.5,
  maxHeight: 4,
  sigma: 0.25,
};

describe("createClay", () => {
  it("모든 고리가 같은 반지름인 원기둥으로 시작한다", () => {
    const clay = createClay(opts);
    expect(clay.radii).toHaveLength(9);
    expect(clay.radii.every((r) => r === 1)).toBe(true);
    expect(clay.height).toBe(2);
  });
});

describe("ringHeights", () => {
  it("바닥 0 부터 꼭대기 height 까지 고르게 나눈다", () => {
    const h = ringHeights(createClay(opts));
    expect(h[0]).toBe(0);
    expect(h[8]).toBe(2);
    expect(h[4]).toBeCloseTo(1);
  });
});

describe("clayVolume", () => {
  it("원기둥은 πr²h", () => {
    expect(clayVolume(createClay(opts))).toBeCloseTo(Math.PI * 1 * 1 * 2, 6);
  });

  it("원뿔대 구간은 정확한 부피로 센다 (반지름 1→0 원뿔 = πr²h/3)", () => {
    const clay = createClay({ ...opts, rings: 2 });
    clay.radii[1] = 0;
    expect(clayVolume(clay)).toBeCloseTo((Math.PI * 2) / 3, 6);
  });
});

describe("press", () => {
  it("누른 높이의 고리는 목표 반지름 쪽으로 가고, 멀리 있는 고리는 그대로", () => {
    const clay = createClay(opts);
    press(clay, 1, 0.5, 1, opts);
    expect(clay.radii[4]).toBeLessThan(1);
    expect(clay.radii[4]).toBeGreaterThan(0.5 - 1e-9);
    expect(clay.radii[0]).toBeCloseTo(1, 6);
    expect(clay.radii[8]).toBeCloseTo(1, 6);
  });

  it("세기 1 이면 그 높이의 고리는 목표 반지름이 된다", () => {
    const clay = createClay(opts);
    press(clay, 1, 0.5, 1, opts);
    expect(clay.radii[4]).toBeCloseTo(0.5, 6);
  });

  it("세기 0.5 면 절반만 간다", () => {
    const clay = createClay(opts);
    press(clay, 1, 0.5, 0.5, opts);
    expect(clay.radii[4]).toBeCloseTo(0.75, 6);
  });

  it("부피를 지킨다: 허리를 조이면 키가 자란다", () => {
    const clay = createClay(opts);
    const before = clayVolume(clay);
    press(clay, 1, 0.5, 1, opts);
    expect(clay.height).toBeGreaterThan(2);
    expect(clayVolume(clay)).toBeCloseTo(before, 6);
  });

  it("부피를 지킨다: 넓히면 낮아진다", () => {
    const clay = createClay(opts);
    const before = clayVolume(clay);
    press(clay, 1, 1.5, 1, opts);
    expect(clay.height).toBeLessThan(2);
    expect(clayVolume(clay)).toBeCloseTo(before, 6);
  });

  it("반지름은 min·max 안에 머문다", () => {
    const clay = createClay(opts);
    press(clay, 1, 0, 1, opts);
    expect(Math.min(...clay.radii)).toBeGreaterThanOrEqual(0.1);
    press(clay, 1, 10, 1, opts);
    expect(Math.max(...clay.radii)).toBeLessThanOrEqual(3);
  });

  it("키는 max 를 넘지 않는다 (그때는 부피가 줄어든다)", () => {
    const clay = createClay(opts);
    for (let i = 0; i < 20; i++) press(clay, clay.height / 2, 0.1, 1, opts);
    expect(clay.height).toBeLessThanOrEqual(4);
  });

  it("점토에서 멀리 떨어진 높이를 누르면 아무것도 바뀌지 않는다", () => {
    const clay = createClay(opts);
    press(clay, 5, 0.5, 1, opts);
    expect(clay.radii.every((r) => Math.abs(r - 1) < 1e-9)).toBe(true);
    expect(clay.height).toBeCloseTo(2, 9);
  });

  it("같은 객체를 돌려준다 (매 프레임 새로 만들지 않는다)", () => {
    const clay = createClay(opts);
    expect(press(clay, 1, 0.5, 1, opts)).toBe(clay);
  });
});

describe("radiusAt", () => {
  it("고리 사이 높이는 선형 보간, 범위 밖은 끝 고리", () => {
    const clay = createClay(opts);
    clay.radii[4] = 0.5;
    expect(radiusAt(clay, 1)).toBeCloseTo(0.5);
    expect(radiusAt(clay, 0.875)).toBeCloseTo(0.75);
    expect(radiusAt(clay, 0)).toBe(1);
    expect(radiusAt(clay, -1)).toBe(1);
    expect(radiusAt(clay, 99)).toBe(1);
  });
});

describe("stretchTo (꼭대기를 잡고 끌어올리기)", () => {
  it("키를 바꾸고 부피가 같도록 모든 고리를 같은 비율로 가늘게 한다", () => {
    const clay = createClay(opts);
    clay.radii[4] = 0.5;
    const v0 = clayVolume(clay);
    stretchTo(clay, 3, opts);
    expect(clay.height).toBeCloseTo(3);
    expect(clayVolume(clay)).toBeCloseTo(v0, 6);
    const s = Math.sqrt(2 / 3);
    expect(clay.radii[0]).toBeCloseTo(1 * s);
    expect(clay.radii[4]).toBeCloseTo(0.5 * s);
  });

  it("최대 키를 넘지 않는다", () => {
    const clay = createClay(opts);
    stretchTo(clay, 99, opts);
    expect(clay.height).toBeCloseTo(opts.maxHeight);
  });

  it("가장 가는 고리가 최소 반지름보다 가늘어지기 전에 멈추고 부피는 지킨다", () => {
    const clay = createClay(opts);
    clay.radii[4] = 0.12;
    const v0 = clayVolume(clay);
    stretchTo(clay, 4, opts);
    expect(Math.min(...clay.radii)).toBeCloseTo(opts.minRadius, 6);
    expect(clay.height).toBeLessThan(4);
    expect(clayVolume(clay)).toBeCloseTo(v0, 6);
  });

  it("같은 객체를 고쳐서 돌려준다", () => {
    const clay = createClay(opts);
    expect(stretchTo(clay, 2.5, opts)).toBe(clay);
  });
});
