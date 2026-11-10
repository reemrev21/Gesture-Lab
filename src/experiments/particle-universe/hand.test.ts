import { Interactions } from "./interact";
import { describe, expect, it } from "vitest";
import type { HandSample } from "@/lib/frame";
import { palmFrame } from "@/lib/gesture/fist";
import { fistHand, openHand, pointHand } from "@/lib/gesture/test-hands";
import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";
import { cameraDistance, predict, screenToWorld, UniverseHands, type UHand } from "./hand";

const VIDEO = { width: 640, height: 480 };
const VIEW = { width: 640, height: 480 };
const CAM = universe.camera;
const DT = 1 / 30;
/** z=0 에서 화면 높이에 해당하는 세계 길이 */
const WORLD_H = 2 / CAM.fill;

interface HandSpec {
  cx?: number;
  cy?: number;
  width?: number;
  shape?: "open" | "pinch" | "fist";
  handedness?: "Left" | "Right";
  /** 손바닥 법선 둘레로 돌린 각 (rad) */
  roll?: number;
}

function rotateAbout(p: Vec3, n: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const d = p.x * n.x + p.y * n.y + p.z * n.z;
  return {
    x: p.x * c + (n.y * p.z - n.z * p.y) * s + n.x * d * (1 - c),
    y: p.y * c + (n.z * p.x - n.x * p.z) * s + n.y * d * (1 - c),
    z: p.z * c + (n.x * p.y - n.y * p.x) * s + n.z * d * (1 - c),
  };
}

/** 손바닥 중심이 (cx, cy), 폭이 width (모두 정규화) 인 단순 2D 랜드마크 + 모양에 맞는 세계 좌표 */
function makeHand(o: HandSpec = {}): HandSample {
  const { cx = 0.5, cy = 0.5, width = 0.1, shape = "open", handedness = "Right", roll = 0 } = o;
  const pt = (x: number, y: number) => ({ x, y, z: 0, visibility: 1 });
  const lms = Array.from({ length: 21 }, () => pt(cx, cy));
  lms[0] = pt(cx, cy + 0.2 / 3);
  lms[5] = pt(cx - width / 2, cy - 0.1 / 3);
  lms[17] = pt(cx + width / 2, cy - 0.1 / 3);
  lms[9] = pt(cx, cy - 0.1 / 3);
  lms[8] = pt(cx, cy - 0.2);
  lms[4] = shape === "pinch" ? pt(cx + 0.01, cy - 0.2) : pt(cx + 0.06, cy - 0.1);
  let world = shape === "fist" ? fistHand() : shape === "pinch" ? pointHand("open") : openHand();
  if (roll !== 0) {
    const n = palmFrame(world)!.normal;
    world = world.map((p) => rotateAbout(p, n, roll));
  }
  return { landmarks: lms, world: world.map((p) => ({ ...p, visibility: 1 })), handedness, score: 0.9 };
}

/** seconds 동안 30fps 로 at(i, t) 의 손들을 넣는다. 마지막 결과와 끝난 시각을 돌려준다 */
function feed(
  u: UniverseHands,
  seconds: number,
  at: (t: number) => HandSample[],
  t0 = 0,
  view = VIEW,
): { out: readonly [UHand, UHand]; t: number } {
  const n = Math.max(1, Math.round(seconds / DT));
  let out!: readonly [UHand, UHand];
  let t = t0;
  for (let i = 0; i < n; i++) {
    out = u.update(at(t - t0), VIDEO, view, t);
    t += DT;
  }
  return { out, t };
}

describe("screenToWorld", () => {
  it("maps screen center to the origin and up to +y", () => {
    expect(screenToWorld({ x: 320, y: 240 }, VIEW, CAM)).toEqual({ x: 0, y: 0 });
    const top = screenToWorld({ x: 320, y: 0 }, VIEW, CAM);
    expect(top.y).toBeCloseTo(WORLD_H / 2);
    expect(screenToWorld({ x: 640, y: 240 }, VIEW, CAM).x).toBeCloseTo((WORLD_H / 2) * (640 / 480));
  });

  it("camera distance makes a radius-1 galaxy fill the configured share of the height", () => {
    const d = cameraDistance(CAM);
    const visible = 2 * d * Math.tan((CAM.fovDeg * Math.PI) / 360);
    expect(2 / visible).toBeCloseTo(CAM.fill);
  });
});

describe("UniverseHands", () => {
  it("puts a centered hand at the origin, mirrored in x", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.3, () => [makeHand()]).out[0];
    expect(a.visible).toBe(true);
    expect(a.pos.x).toBeCloseTo(0);
    expect(a.pos.y).toBeCloseTo(0);
    expect(a.pos.z).toBe(0);
    const b = feed(new UniverseHands(), 0.3, () => [makeHand({ cx: 0.3, cy: 0.3 })]).out[0];
    expect(b.pos.x).toBeGreaterThan(0.3); // 영상의 왼쪽 = 거울 화면의 오른쪽
    expect(b.pos.y).toBeGreaterThan(0.3);
    expect(feed(new UniverseHands(), 0.1, () => []).out.map((h) => h.visible)).toEqual([false, false]);
  });

  it("uses the viewport passed on each update", () => {
    const small = feed(new UniverseHands(), 0.3, () => [makeHand({ cx: 0.3 })]).out[0];
    const big = feed(new UniverseHands(), 0.3, () => [makeHand({ cx: 0.3 })], 0, { width: 1280, height: 960 }).out[0];
    expect(big.pos.x).toBeCloseTo(small.pos.x);
    const wide = feed(new UniverseHands(), 0.3, () => [makeHand({ cx: 0.3 })], 0, { width: 1280, height: 480 }).out[0];
    // 가로로 넓은 화면: 영상이 2배로 커져 같은 정규화 좌표가 세계에서 더 멀어진다
    expect(wide.pos.x).toBeGreaterThan(small.pos.x * 1.5);
  });

  it("pinch uses the thumb-index midpoint, open and fist use the palm center", () => {
    const open = feed(new UniverseHands(), 0.5, () => [makeHand({ shape: "open" })]).out[0];
    const fist = feed(new UniverseHands(), 0.5, () => [makeHand({ shape: "fist" })]).out[0];
    const pinch = feed(new UniverseHands(), 0.5, () => [makeHand({ shape: "pinch" })]).out[0];
    expect(open.shape).toBe("open");
    expect(fist.shape).toBe("fist");
    expect(pinch.shape).toBe("pinch");
    expect(fist.pos.y).toBeCloseTo(open.pos.y);
    expect(pinch.pos.y).toBeCloseTo(0.2 * WORLD_H, 1); // 손끝은 손바닥 중심보다 0.2 위
  });

  it("velocity follows a steady move", () => {
    const perS = 480 / WORLD_H / 640; // 세계 1 단위/초에 해당하는 정규화 x 속도
    const h = feed(new UniverseHands(), 1, (t) => [makeHand({ cx: 0.6 - perS * t })]).out[0];
    expect(h.vel.x).toBeGreaterThan(0.85);
    expect(h.vel.x).toBeLessThan(1.15);
    expect(Math.abs(h.vel.y)).toBeLessThan(0.05);
    expect(h.vel.z).toBeCloseTo(0);
  });

  it("velocity is zero on the first frame of a hand", () => {
    const u = new UniverseHands();
    expect(u.update([makeHand({ cx: 0.2 })], VIDEO, VIEW, 0)[0].vel).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("keeps slots by position when labels swap", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.3, () => [
      makeHand({ cx: 0.3, handedness: "Left" }),
      makeHand({ cx: 0.7, handedness: "Right" }),
    ]);
    const b = feed(
      u,
      0.3,
      () => [makeHand({ cx: 0.7, handedness: "Left" }), makeHand({ cx: 0.3, handedness: "Right" })],
      a.t,
    );
    for (const i of [0, 1] as const) {
      expect(b.out[i].pos.x).toBeCloseTo(a.out[i].pos.x, 3);
      expect(Math.hypot(b.out[i].vel.x, b.out[i].vel.y)).toBeLessThan(0.01);
    }
    expect(a.out[0].pos.x).toBeGreaterThan(0);
    expect(a.out[1].pos.x).toBeLessThan(0);
  });

  it("two hands with the same label fill both slots", () => {
    const out = feed(new UniverseHands(), 0.2, () => [
      makeHand({ cx: 0.3, handedness: "Right" }),
      makeHand({ cx: 0.7, handedness: "Right" }),
    ]).out;
    expect(out[0].visible && out[1].visible).toBe(true);
    expect(out[0].pos.x).not.toBeCloseTo(out[1].pos.x, 1);
  });

  it("a hand missing for less than lostGraceS keeps its slot and state", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.4, () => [makeHand({ shape: "pinch" })]);
    const gap = feed(u, 0.1, () => [], a.t);
    expect(gap.out[0].visible).toBe(true);
    expect(gap.out[0].shape).toBe("pinch");
    expect(gap.out[0].pos).toEqual(a.out[0].pos);
    const back = u.update([makeHand({ shape: "pinch" })], VIDEO, VIEW, gap.t);
    expect(back[0].visible).toBe(true);
    expect(back[0].shape).toBe("pinch"); // holdS 를 다시 기다리지 않는다
    expect(back[1].visible).toBe(false);
  });

  it("a hand missing longer becomes invisible and comes back with a fresh depth baseline", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.4, () => [makeHand({ width: 0.1 })]);
    const near = feed(u, 0.6, () => [makeHand({ width: 0.15 })], a.t);
    expect(near.out[0].pos.z).toBeLessThan(-0.3);
    const gone = feed(u, 0.5, () => [], near.t);
    expect(gone.out[0].visible).toBe(false);
    const back = feed(u, 0.5, () => [makeHand({ width: 0.15 })], gone.t);
    expect(back.out[0].visible).toBe(true);
    expect(back.out[0].pos.z).toBeCloseTo(0);
    expect(back.out[0].vel).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("a held fist that the tracker loses for longer than the grace does not burst when it is seen again", () => {
    const u = new UniverseHands();
    const it = new Interactions();
    const bursts: number[] = [];
    let prev = 0;
    const step = (hands: HandSample[], t: number) => {
      const out = it.update(u.update(hands, VIDEO, VIEW, t), t - prev);
      prev = t;
      bursts.push(...out.bursts.map((b) => b.power));
      return out;
    };
    let t = 0;
    for (; t < 1.5; t += DT) step([makeHand({ shape: "fist" })], t);
    // 탭을 가렸다 돌아옴: 5초 동안 갱신이 없다가 여전히 쥔 주먹이 다시 보인다
    t += 5;
    let out = step([makeHand({ shape: "fist" })], t);
    for (let i = 0; i < 30; i++) out = step([makeHand({ shape: "fist" })], (t += DT));
    expect(bursts).toEqual([]);
    expect(out.sources[0].kind).toBe("collapse");
    // 그 뒤에 펴면 다시 쥔 만큼만 터진다
    for (let i = 0; i < 5; i++) step([makeHand({ shape: "open" })], (t += DT));
    expect(bursts).toHaveLength(1);
    expect(bursts[0]).toBeLessThan(0.9);
  });

  it("a slot reused by another hand gets a new id", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.3, () => [makeHand({ cx: 0.2 })]);
    const id = a.out[0].id;
    const gone = feed(u, 0.5, () => [], a.t);
    const b = feed(u, 0.3, () => [makeHand({ cx: 0.8 })], gone.t);
    expect(b.out[0].visible).toBe(true);
    expect(b.out[0].id).not.toBe(id);
    expect(feed(u, 0.3, () => [makeHand({ cx: 0.8 })], b.t).out[0].id).toBe(b.out[0].id);
  });

  it("depth stays finite and clamped when the hand fills the frame", () => {
    const u = new UniverseHands();
    const a = feed(u, 0.4, () => [makeHand({ width: 0.05 })]);
    const h = feed(u, 1, () => [makeHand({ width: 0.9 })], a.t).out[0];
    expect(h.pos.z).toBeGreaterThanOrEqual(universe.depth.min);
    for (const v of [h.pos.x, h.pos.y, h.pos.z, h.vel.x, h.vel.y, h.vel.z]) expect(Number.isFinite(v)).toBe(true);
  });

  it("rollRate is positive for a counter-clockwise turn about the normal and ~0 for a still hand", () => {
    const still = feed(new UniverseHands(), 0.5, () => [makeHand()]).out[0];
    expect(Math.abs(still.rollRate)).toBeLessThan(0.01);
    const ccw = feed(new UniverseHands(), 0.5, (t) => [makeHand({ roll: 3 * t })]).out[0];
    expect(ccw.rollRate).toBeGreaterThan(2.4);
    expect(ccw.rollRate).toBeLessThan(3.6);
    const cw = feed(new UniverseHands(), 0.5, (t) => [makeHand({ roll: -3 * t })]).out[0];
    expect(cw.rollRate).toBeLessThan(-2.4);
    expect(Math.hypot(ccw.normal.x, ccw.normal.y, ccw.normal.z)).toBeCloseTo(1);
  });

  it("reset empties both slots", () => {
    const u = new UniverseHands();
    feed(u, 0.2, () => [makeHand()]);
    u.reset();
    expect(u.update([], VIDEO, VIEW, 1).map((h) => h.visible)).toEqual([false, false]);
  });
});

describe("predict", () => {
  const h: UHand = {
    visible: true,
    shape: "open",
    pos: { x: 1, y: 2, z: 3 },
    vel: { x: 10, y: 0, z: -10 },
    rollRate: 0,
    normal: { x: 0, y: 0, z: 1 },
    tS: 5,
    id: 0,
  };
  it("extrapolates along the velocity", () => {
    expect(predict(h, 5.02, 0.05).x).toBeCloseTo(1.2);
    expect(predict(h, 5.02, 0.05).z).toBeCloseTo(2.8);
  });
  it("predict caps the look-ahead", () => {
    expect(predict(h, 9, 0.05).x).toBeCloseTo(1.5);
    expect(predict(h, 4, 0.05)).toEqual(h.pos);
  });
});
