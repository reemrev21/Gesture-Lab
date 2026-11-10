import { describe, expect, it } from "vitest";
import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";
import { galaxyAxis } from "./galaxy";
import type { UHand } from "./hand";
import type { Source } from "./interact";
import type { HandShape } from "./shape";
import { VortexSeeds } from "./vortex";

const DT = 0.025;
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
const KIND = { open: "repel", pinch: "attract", fist: "collapse" } as const;
const hand = (shape: HandShape, pos: Vec3, vel: Vec3 = { x: 0, y: 0, z: 0 }, rollRate = 0): UHand => ({
  ...NONE,
  visible: true,
  shape,
  pos,
  vel,
  rollRate,
});
const src = (h: UHand): Source => ({ kind: h.visible ? KIND[h.shape] : "none", pos: h.pos, vel: h.vel, charge: 0 });
const step = (v: VortexSeeds, a: UHand, b: UHand = NONE, dt = DT) => v.update([a, b], [src(a), src(b)], dt);
const live = (v: VortexSeeds) => v.seeds.filter((s) => s.strength > 0);
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/** x0 에서 +x 로 speed 로 distance 만큼 쓸고 간다 (y = 1: 은하 중심 밖) */
function sweep(v: VortexSeeds, distance: number, speed: number, shape: HandShape = "open", x0 = -1): void {
  const n = Math.round(distance / (speed * DT));
  for (let i = 0; i <= n; i++) step(v, hand(shape, { x: x0 + i * speed * DT, y: 1, z: 0 }, { x: speed, y: 0, z: 0 }));
}

describe("VortexSeeds", () => {
  it("has a fixed number of slots, all empty at first", () => {
    const v = new VortexSeeds();
    expect(v.seeds).toHaveLength(universe.vortex.max);
    expect(live(v)).toHaveLength(0);
  });

  it("a slow open hand leaves no seed", () => {
    const v = new VortexSeeds();
    sweep(v, 1.05, 0.5);
    expect(live(v)).toHaveLength(0);
  });

  it("a fast sweep drops a seed every spacing along the path", () => {
    const v = new VortexSeeds();
    sweep(v, 1.05, 2);
    expect(live(v)).toHaveLength(4);
    const xs = live(v).map((s) => s.pos.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(0.25, 1);
  });

  it("sweep seed axis is perpendicular to the motion, alternating sign", () => {
    const v = new VortexSeeds();
    sweep(v, 1.05, 2);
    const seeds = live(v).sort((a, b) => a.pos.x - b.pos.x);
    for (const s of seeds) {
      expect(dot(s.axis, { x: 1, y: 0, z: 0 })).toBeCloseTo(0);
      expect(Math.hypot(s.axis.x, s.axis.y, s.axis.z)).toBeCloseTo(1);
    }
    for (let i = 1; i < seeds.length; i++) expect(dot(seeds[i].axis, seeds[i - 1].axis)).toBeCloseTo(-1);
    // 두 줄로 엇갈려 놓인다: 지나간 길 사이의 입자가 손이 간 쪽으로 흐른다
    expect(seeds[0].pos.y).not.toBeCloseTo(seeds[1].pos.y, 3);
  });

  it("rolling the hand keeps one seed at the hand with the palm normal as axis, signed by roll direction", () => {
    const v = new VortexSeeds();
    for (let i = 0; i < 20; i++) step(v, hand("open", { x: 0.6 + i * 0.001, y: 0.5, z: 0 }, undefined, 3));
    expect(live(v)).toHaveLength(1);
    expect(live(v)[0].pos.x).toBeCloseTo(0.619);
    expect(live(v)[0].axis).toEqual({ x: 0, y: 0, z: 1 });
    expect(live(v)[0].strength).toBe(1);
    const w = new VortexSeeds();
    step(w, hand("open", { x: 0.6, y: 0.5, z: 0 }, undefined, -3));
    expect(live(w)[0].axis.z).toBe(-1);
    // 돌리기를 멈추면 씨앗은 그 자리에 남아 사그라든다
    for (let i = 0; i < 20; i++) step(v, hand("open", { x: 0.9, y: 0.5, z: 0 }));
    expect(live(v)).toHaveLength(1);
    expect(live(v)[0].pos.x).toBeCloseTo(0.619);
    expect(live(v)[0].strength).toBeLessThan(1);
  });

  it("an open hand resting in the core seeds a swirl along the galaxy rotation", () => {
    const v = new VortexSeeds();
    for (let i = 0; i < 10; i++) step(v, hand("open", { x: 0.1, y: 0, z: 0 }));
    expect(live(v)).toHaveLength(1);
    const a = galaxyAxis(universe.tiltDeg);
    expect(dot(live(v)[0].axis, a)).toBeCloseTo(1);
    expect(live(v)[0].strength).toBeCloseTo(universe.vortex.coreStrength);
    const far = new VortexSeeds();
    for (let i = 0; i < 10; i++) step(far, hand("open", { x: 0.5, y: 0, z: 0 }));
    expect(live(far)).toHaveLength(0);
  });

  it("seeds decay with tauS and free their slot below 0.02", () => {
    const v = new VortexSeeds();
    sweep(v, 0.3, 2);
    expect(live(v)).toHaveLength(1);
    const s0 = live(v)[0].strength;
    for (let i = 0; i < 100; i++) step(v, NONE);
    expect(live(v)[0].strength).toBeCloseTo(s0 * Math.exp(-2.5 / 2.5), 2);
    for (let i = 0; i < 400; i++) step(v, NONE);
    expect(live(v)).toHaveLength(0);
  });

  it("never exceeds max; the weakest seed is replaced", () => {
    const v = new VortexSeeds();
    sweep(v, 3.05, 2);
    expect(live(v)).toHaveLength(8);
    const xs = live(v).map((s) => s.pos.x);
    expect(Math.max(...xs)).toBeGreaterThan(1.9); // 가장 최근 것이 있다
    expect(Math.min(...xs)).toBeGreaterThan(-0.2); // 가장 오래된(약한) 것부터 빠졌다
  });

  it("fist and pinch hands drop no seeds", () => {
    const v = new VortexSeeds();
    sweep(v, 1.05, 2, "fist");
    sweep(v, 1.05, 2, "pinch");
    for (let i = 0; i < 10; i++) step(v, hand("fist", { x: 0.1, y: 0, z: 0 }, undefined, 3));
    expect(live(v)).toHaveLength(0);
  });

  it("an invisible hand drops no seeds and existing seeds keep decaying", () => {
    const v = new VortexSeeds();
    sweep(v, 0.3, 2);
    const s0 = live(v)[0].strength;
    step(v, { ...NONE, vel: { x: 5, y: 0, z: 0 }, rollRate: 5 });
    expect(live(v)).toHaveLength(1);
    expect(live(v)[0].strength).toBeLessThan(s0);
  });

  it("reset clears every seed", () => {
    const v = new VortexSeeds();
    sweep(v, 1.05, 2);
    v.reset();
    expect(live(v)).toHaveLength(0);
  });
});
