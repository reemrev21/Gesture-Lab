import { describe, expect, it } from "vitest";
import type { UHand } from "./hand";
import { Interactions, type Burst, type Interaction } from "./interact";
import type { HandShape } from "./shape";

const DT = 0.05;
const NONE: UHand = {
  visible: false,
  shape: "open",
  pos: { x: 0, y: 0, z: 0 },
  vel: { x: 0, y: 0, z: 0 },
  rollRate: 0,
  normal: { x: 0, y: 0, z: 1 },
  tS: 0,
  id: 0,
};
const hand = (shape: HandShape, x = 0, y = 0, vx = 0): UHand => ({
  ...NONE,
  visible: true,
  shape,
  pos: { x, y, z: 0 },
  vel: { x: vx, y: 0, z: 0 },
});

/** seconds 동안 같은 손들을 넣고 마지막 결과와 그동안 나온 폭발을 모은다 */
function hold(it: Interactions, seconds: number, a: UHand, b: UHand = NONE): Interaction & { all: Burst[] } {
  const all: Burst[] = [];
  let out!: Interaction;
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    out = it.update([a, b], DT);
    all.push(...out.bursts);
  }
  return { ...out, all };
}

/** 두 손을 x 축 위에서 벌리거나 모은다. speed 는 각 손의 바깥쪽 속도 (단위/초) */
function spread(it: Interactions, seconds: number, gap0: number, speedA: number, speedB: number, shape: HandShape = "open") {
  let xa = -gap0 / 2;
  let xb = gap0 / 2;
  let out = it.update([hand(shape, xa, 0, -speedA), hand(shape, xb, 0, speedB)], DT);
  for (let i = 1; i < Math.round(seconds / DT); i++) {
    xa -= speedA * DT;
    xb += speedB * DT;
    out = it.update([hand(shape, xa, 0, -speedA), hand(shape, xb, 0, speedB)], DT);
  }
  return { out, gap: xb - xa };
}

describe("Interactions: one hand", () => {
  it("open hand repels, pinch attracts, fist collapses", () => {
    const it = new Interactions();
    expect(hold(it, 0.1, hand("open", 0.3)).sources[0].kind).toBe("repel");
    expect(hold(it, 0.1, hand("pinch", 0.3)).sources[0].kind).toBe("attract");
    const f = hold(it, 0.1, hand("fist", 0.3, 0.1, 2));
    expect(f.sources[0].kind).toBe("collapse");
    expect(f.sources[0].pos).toEqual({ x: 0.3, y: 0.1, z: 0 });
    expect(f.sources[0].vel.x).toBe(2);
    expect(f.sources[1].kind).toBe("none");
    expect(hold(it, 0.1, NONE).sources[0].kind).toBe("none");
  });

  it("fist charge reaches 1 after chargeS and stays there", () => {
    const it = new Interactions();
    expect(hold(it, 0.75, hand("fist")).sources[0].charge).toBeCloseTo(0.5);
    expect(hold(it, 0.75, hand("fist")).sources[0].charge).toBeCloseTo(1);
    expect(hold(it, 2, hand("fist")).sources[0].charge).toBe(1);
    expect(hold(it, 0.1, hand("open")).sources[0].charge).toBe(0);
  });

  it("opening a fist held 0.25s or more bursts with power equal to charge", () => {
    const it = new Interactions();
    hold(it, 0.75, hand("fist", 0.4, -0.2));
    const out = it.update([hand("open", 0.5, -0.2), NONE], DT);
    expect(out.bursts).toHaveLength(1);
    expect(out.bursts[0].power).toBeCloseTo(0.5);
    expect(out.bursts[0].pos).toEqual({ x: 0.4, y: -0.2, z: 0 });
    expect(out.sources[0].kind).toBe("repel");
    expect(it.update([hand("open", 0.5, -0.2), NONE], DT).bursts).toHaveLength(0);
  });

  it("a fist shorter than minFistS releases without a burst", () => {
    const it = new Interactions();
    hold(it, 0.2, hand("fist"));
    expect(hold(it, 0.2, hand("open")).all).toHaveLength(0);
  });

  it("fist that leaves the frame releases without explosion", () => {
    const it = new Interactions();
    hold(it, 1, hand("fist"));
    expect(hold(it, 0.3, NONE).all).toHaveLength(0);
    // 다시 들어온 편 손도 터지지 않는다
    expect(hold(it, 0.3, hand("open")).all).toHaveLength(0);
  });

  it("a different hand taking the slot (new id) does not burst the old fist", () => {
    const it = new Interactions();
    hold(it, 1, hand("fist"));
    expect(hold(it, 0.2, { ...hand("open", 0.8), id: 1 }).all).toHaveLength(0);
    // 합쳐진 블랙홀도 마찬가지
    hold(it, 2, hand("fist", -0.1), hand("fist", 0.1));
    expect(hold(it, 0.2, { ...hand("open", -0.1), id: 2 }, hand("fist", 0.1)).all).toHaveLength(0);
  });

  it("fist to pinch does not burst and starts attracting", () => {
    const it = new Interactions();
    hold(it, 1, hand("fist"));
    const out = hold(it, 0.2, hand("pinch"));
    expect(out.all).toHaveLength(0);
    expect(out.sources[0].kind).toBe("attract");
    expect(hold(it, 0.2, hand("open")).all).toHaveLength(0);
  });

  it("releasing a pinch never bursts", () => {
    const it = new Interactions();
    hold(it, 2, hand("pinch"));
    expect(hold(it, 0.3, hand("open")).all).toHaveLength(0);
  });

  it("ignores a dt of 0 and caps dt at 0.1", () => {
    const it = new Interactions();
    hold(it, 0.3, hand("fist"));
    const before = it.update([hand("fist"), NONE], DT).sources[0].charge;
    expect(it.update([hand("fist"), NONE], 0).sources[0].charge).toBe(before);
    expect(it.update([hand("fist"), NONE], Number.NaN).sources[0].charge).toBe(before);
    expect(it.update([hand("fist"), NONE], 5).sources[0].charge).toBeCloseTo(before + 0.1 / 1.5);
  });
});

describe("Interactions: two gravity sources", () => {
  it("two far fists keep separate charges and burst separately", () => {
    const it = new Interactions();
    hold(it, 0.6, hand("fist", -0.6), NONE);
    const both = hold(it, 0.6, hand("fist", -0.6), hand("fist", 0.6));
    expect(both.sources[0].kind).toBe("collapse");
    expect(both.sources[1].kind).toBe("collapse");
    expect(both.sources[0].charge).toBeCloseTo(0.8);
    expect(both.sources[1].charge).toBeCloseTo(0.4);
    const out = it.update([hand("open", -0.6), hand("fist", 0.6)], DT);
    expect(out.bursts).toHaveLength(1);
    expect(out.bursts[0].pos.x).toBe(-0.6);
    expect(out.bursts[0].power).toBeCloseTo(0.8);
    expect(out.sources[1].kind).toBe("collapse");
  });

  it("two gravity sources closer than mergeDist merge at their midpoint", () => {
    const it = new Interactions();
    const out = hold(it, 0.2, hand("fist", 0.1, 0.2), hand("pinch", 0.3, 0.2));
    expect(out.sources[0].kind).toBe("merged");
    expect(out.sources[0].pos).toEqual({ x: 0.2, y: 0.2, z: 0 });
    expect(out.sources[1].kind).toBe("none");
    // 편 손은 중력원이 아니다
    expect(hold(new Interactions(), 0.2, hand("fist", 0.1), hand("open", 0.3)).sources[0].kind).toBe("collapse");
  });

  it("merged charge starts from 0 at the merge", () => {
    const it = new Interactions();
    hold(it, 2, hand("fist", -0.6), hand("fist", 0.6));
    const out = it.update([hand("fist", -0.1), hand("fist", 0.1)], DT);
    expect(out.sources[0].kind).toBe("merged");
    expect(out.sources[0].charge).toBeLessThan(0.05);
    expect(out.bursts).toHaveLength(0);
  });

  it("merged bursts when one hand opens, with power up to mergedPower", () => {
    const it = new Interactions();
    hold(it, 3, hand("fist", -0.1), hand("fist", 0.1));
    const out = it.update([hand("open", -0.1), hand("fist", 0.1)], DT);
    expect(out.bursts).toHaveLength(1);
    expect(out.bursts[0].power).toBeCloseTo(1.6);
    expect(out.bursts[0].pos.x).toBeCloseTo(0);
    expect(out.sources[0].kind).toBe("repel");
    expect(out.sources[1].kind).toBe("collapse");
    expect(out.sources[1].charge).toBeLessThan(0.05);
    // 남은 주먹을 곧바로 펴도 두 번 터지지 않는다
    expect(hold(it, 0.2, hand("open", -0.1), hand("open", 0.1)).all).toHaveLength(0);
  });

  it("merged bursts when the hands move apart past mergeDist * mergeBreak", () => {
    const it = new Interactions();
    hold(it, 0.75, hand("fist", -0.1), hand("fist", 0.1));
    expect(hold(it, 0.2, hand("fist", -0.15), hand("fist", 0.15)).all).toHaveLength(0); // 0.3 < 0.375
    const out = it.update([hand("fist", -0.25), hand("fist", 0.25)], DT);
    expect(out.bursts).toHaveLength(1);
    expect(out.bursts[0].power).toBeGreaterThan(0.6 * 1.6);
    expect(out.sources[0].kind).toBe("collapse");
    expect(out.sources[1].kind).toBe("collapse");
  });

  it("merged pinches burst too", () => {
    const it = new Interactions();
    expect(hold(it, 1.5, hand("pinch", -0.1), hand("pinch", 0.1)).sources[0].kind).toBe("merged");
    expect(it.update([hand("open", -0.1), hand("pinch", 0.1)], DT).bursts).toHaveLength(1);
  });

  it("a merged hand that leaves the frame releases without a burst", () => {
    const it = new Interactions();
    hold(it, 2, hand("fist", -0.1), hand("fist", 0.1));
    const out = hold(it, 0.2, hand("fist", -0.1), NONE);
    expect(out.all).toHaveLength(0);
    expect(out.sources[0].kind).toBe("collapse");
  });
});

describe("Interactions: scale", () => {
  it("scale grows only while both open hands move apart together", () => {
    const it = new Interactions();
    const { out, gap } = spread(it, 1, 0.4, 0.3, 0.3);
    expect(out.scale).toBeCloseTo(gap / 0.4);
    expect(out.guide).toBe("two");
    const back = spread(it, 0.5, gap, -0.3, -0.3);
    expect(back.out.scale).toBeCloseTo(back.gap / 0.4);
  });

  it("one hand moving toward a still hand does not change scale", () => {
    expect(spread(new Interactions(), 1, 1.2, -0.5, 0).out.scale).toBe(1);
    expect(spread(new Interactions(), 1, 0.4, 0.5, 0).out.scale).toBe(1);
  });

  it("two hands moving the same direction do not change scale", () => {
    expect(spread(new Interactions(), 1, 0.6, -0.5, 0.5).out.scale).toBe(1);
  });

  it("only open hands scale", () => {
    expect(spread(new Interactions(), 1, 0.6, 0.3, 0.3, "pinch").out.scale).toBe(1);
  });

  it("scale is clamped to 0.4..2.5 and kept after a hand leaves", () => {
    const it = new Interactions();
    expect(spread(it, 2, 0.2, 1, 1).out.scale).toBe(2.5);
    expect(hold(it, 0.5, hand("open", 2), NONE).scale).toBe(2.5);
    expect(hold(it, 0.5, NONE).scale).toBe(2.5);
    expect(spread(it, 2, 4.2, -1, -1).out.scale).toBe(0.4);
  });

  it("reset restores scale 1", () => {
    const it = new Interactions();
    spread(it, 1, 0.4, 0.3, 0.3);
    it.reset();
    expect(hold(it, 0.1, NONE).scale).toBe(1);
  });

  it("guide is two while scaling, else the shape of the most recently changed hand", () => {
    const it = new Interactions();
    expect(hold(it, 0.1, NONE).guide).toBeNull();
    expect(hold(it, 0.1, hand("open", -0.6)).guide).toBe("open");
    expect(hold(it, 0.1, hand("open", -0.6), hand("fist", 0.6)).guide).toBe("fist");
    expect(hold(it, 0.1, hand("pinch", -0.6), hand("fist", 0.6)).guide).toBe("pinch");
    expect(hold(it, 0.1, NONE, hand("fist", 0.6)).guide).toBe("fist");
    expect(hold(it, 0.1, NONE).guide).toBeNull();
  });
});
