import { expect, test } from "vitest";
import { config } from "@/lib/config";
import type { Vec2 } from "@/lib/gesture/types";
import { quatFromEulerDeg, quatInverse, rotateVec, Trackball, type Quat } from "./trackball";

const o = config.museum.view;
const I: Quat = { x: 0, y: 0, z: 0, w: 1 };
const Z = { x: 0, y: 0, z: 1 };

/** 손의 마지막 위치 (dragLine 을 이어 부르면 그 자리에서 계속 움직인다) */
const lastPoint = new WeakMap<Trackball, Vec2>();

/** {0.5, 0.5} 에서 (처음이면 beginDrag) n 프레임 동안 같은 간격으로 dx·dy 만큼 움직인다 */
function dragLine(b: Trackball, dx: number, dy: number, n: number, dt: number, t0: number) {
  let p = lastPoint.get(b);
  if (!p) {
    p = { x: 0.5, y: 0.5 };
    b.beginDrag(p, t0);
  }
  const start = p;
  for (let i = 1; i <= n; i++) {
    p = { x: start.x + (dx * i) / n, y: start.y + (dy * i) / n };
    b.drag(p, t0 + i * dt);
  }
  lastPoint.set(b, p);
}

function run(b: Trackball, s: number) {
  for (let t = 0; t < s; t += 1 / 60) b.step(1 / 60);
}

function angleBetween(a: Quat, b: Quat) {
  const d = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return 2 * Math.acos(Math.min(1, d));
}

test("hand right turns the front toward +x, hand down turns it toward -y", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0);
  expect(rotateVec(b.orientation, Z).x).toBeGreaterThan(0.2);
  const c = new Trackball(o, I);
  dragLine(c, 0, 0.1, 10, 1 / 30, 0);
  expect(rotateVec(c.orientation, Z).y).toBeLessThan(-0.2);
});

test("screen-relative: after flipping 180° about x, hand right still moves the visible face right", () => {
  const q0 = quatFromEulerDeg([180, 0, 0]);
  const b = new Trackball(o, q0);
  dragLine(b, 0.05, 0, 10, 1 / 30, 0);
  // 처음에 카메라 쪽(+Z)을 보던 물체 위의 점이 화면 오른쪽(+x)으로 간다
  const pLocal = rotateVec(quatInverse(q0), Z);
  expect(rotateVec(b.orientation, pLocal).x).toBeGreaterThan(0);
});

test("still hand with ±0.003 jitter for 3 s leaves orientation exactly unchanged", () => {
  const b = new Trackball(o, I);
  b.beginDrag({ x: 0.5, y: 0.5 }, 0);
  for (let i = 1; i <= 90; i++)
    b.drag({ x: 0.5 + 0.003 * Math.sin(i * 1.7), y: 0.5 + 0.003 * Math.cos(i * 2.3) }, i / 30);
  b.endDrag(3);
  expect(b.orientation).toEqual(I);
  expect(b.spinning).toBe(false);
});

test("jitter after a real drag does not creep the orientation", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0);
  const held = b.orientation;
  const end = lastPoint.get(b)!;
  for (let i = 1; i <= 90; i++)
    b.drag({ x: end.x + 0.003 * Math.sin(i * 1.7), y: end.y + 0.003 * Math.cos(i * 2.3) }, 1 / 3 + i / 30);
  expect(angleBetween(b.orientation, held)).toBeLessThan(0.05); // 앵커가 데드존 안에서만 움직여 한정됨
});

test("fast release flings, decays to stop within 1.1 s, and never exceeds maxFlingRadS", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.6, 0, 6, 1 / 30, 0); // 0~0.2 s 빠르게 쓸고
  for (let i = 1; i <= 5; i++) b.drag({ x: 0.5 + 0.6, y: 0.5 }, 0.2 + i / 30); // 0.2~0.35 s 제자리 (되돌림 구간)
  b.endDrag(0.35); // 되돌림 뒤 기준 시각 0.2 s 의 빠른 속도로 관성
  expect(b.spinning).toBe(true);
  const before = b.orientation;
  b.step(1 / 60);
  expect(angleBetween(b.orientation, before)).toBeLessThanOrEqual(o.maxFlingRadS / 60 + 1e-9);
  run(b, 1.1);
  expect(b.spinning).toBe(false);
});

test("slow release does not fling", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.15, 0, 30, 1 / 30, 0); // 0.15 단위/s → 0.6 rad/s < minFlingRadS
  b.endDrag(1.0);
  expect(b.spinning).toBe(false);
});

test("last releaseUndoS of motion is undone on release", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0); // 0~0.33 s
  const kept = b.orientation;
  dragLine(b, 0, 0.1, 3, 1 / 30, 1 / 3); // 그 뒤 0.1 s 아래로 (손 거둠)
  b.endDrag(1 / 3 + o.releaseUndoS); // 놓기 직전 releaseUndoS 안의 움직임
  expect(b.orientation).toEqual(kept);
});

test("undoFromS reverts everything after that time and suppresses fling", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.3, 0, 5, 1 / 30, 0);
  const at = b.orientation;
  dragLine(b, 0.3, 0, 5, 1 / 30, 5 / 30);
  b.endDrag(10 / 30, 5 / 30);
  expect(b.orientation).toEqual(at);
  expect(b.spinning).toBe(false);
});

test("undoFromS older than the release window still reverts (history covers a long lowering run)", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.1, 0, 10, 1 / 30, 0);
  const at = b.orientation;
  dragLine(b, 0, 0.3, 30, 1 / 30, 1 / 3); // 1 s 동안 내림
  b.endDrag(4 / 3, 1 / 3);
  expect(b.orientation).toEqual(at);
});

test("new beginDrag stops inertia immediately", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.6, 0, 6, 1 / 30, 0);
  b.endDrag(0.2 + o.releaseUndoS);
  expect(b.spinning).toBe(true);
  b.beginDrag({ x: 0.3, y: 0.3 }, 1);
  expect(b.spinning).toBe(false);
  const q = b.orientation;
  run(b, 0.2);
  expect(b.orientation).toEqual(q);
});

test("zoom follows (ratio/ratio0)^zoomGain and clamps to 1..4", () => {
  const b = new Trackball(o, I);
  // 데드밴드(줄 당기기)만큼 덜 따라간다
  b.beginPinch(0.5, 0);
  b.pinch(1.0, 0.1);
  expect(b.zoom).toBeCloseTo(2 / (1 + o.pinchDeadband));
  b.pinch(5, 0.2);
  expect(b.zoom).toBe(4);
  b.pinch(0.1, 0.3);
  expect(b.zoom).toBe(1);
});

test("pinch jitter under pinchDeadband leaves zoom exactly unchanged", () => {
  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0);
  for (let i = 1; i <= 90; i++) b.pinch(0.5 + 0.01 * Math.sin(i * 1.3), i / 30);
  expect(b.zoom).toBe(1);
});

test("finger motion in the last releaseUndoS of a pinch is not kept", () => {
  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0);
  b.pinch(1.0, 0.2);
  b.pinch(1.0, 0.3);
  b.pinch(1.0, 0.4);
  const two = b.zoom;
  b.pinch(1.5, 0.45);
  b.pinch(1.5, 0.5);
  expect(b.zoom).toBeGreaterThan(two);
  b.endPinch(0.5);
  expect(b.zoom).toBe(two);
});

test("re-entering pinch takes a fresh baseline", () => {
  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0);
  b.pinch(1.0, 0.2);
  b.endPinch(0.5);
  const z = b.zoom;
  expect(z).toBeGreaterThan(1.8);
  b.beginPinch(0.2, 1.0);
  b.pinch(0.2, 1.1); // 손이 나갔다 좁게 돌아옴
  expect(b.zoom).toBe(z);
});

test("rotation per unit shrinks with zoom", () => {
  const a = new Trackball(o, I);
  dragLine(a, 0.1, 0, 10, 1 / 30, 0);
  const one = angleBetween(a.orientation, I);

  const b = new Trackball(o, I);
  b.beginPinch(0.5, 0);
  b.pinch(1.0, 0.1);
  b.endPinch(1);
  dragLine(b, 0.1, 0, 10, 1 / 30, 2);
  const zoomed = angleBetween(b.orientation, I);
  expect(zoomed / one).toBeCloseTo(1 / b.zoom, 5);
});

test("reset restores the initial orientation, zoom 1 and stops inertia", () => {
  const q0 = quatFromEulerDeg([0, 90, 0]);
  const b = new Trackball(o, q0);
  b.beginPinch(0.5, 0);
  b.pinch(1.0, 0.1);
  b.endPinch(1);
  dragLine(b, 0.6, 0, 6, 1 / 30, 2);
  b.endDrag(2.2 + o.releaseUndoS);
  b.reset();
  expect(b.orientation).toEqual(q0);
  expect(b.zoom).toBe(1);
  expect(b.spinning).toBe(false);
});

test("quatFromEulerDeg uses XYZ order", () => {
  const q = quatFromEulerDeg([90, 90, 0]);
  // XYZ 내재 순서: 먼저 X 로 90°, 그다음 (돌아간) Y 로 90° → 점 +Z 는 +X 로 간 뒤 X 회전으로 그대로 +X
  const v = rotateVec(q, Z);
  expect(v.x).toBeCloseTo(1);
  expect(v.y).toBeCloseTo(0);
  expect(v.z).toBeCloseTo(0);
});

// 집게로 잡는 감상(미술관 방식)은 놓는 동안 접촉점이 얼어 있어 놓기 직전 움직임을 되돌릴 까닭이 없다
test("release() keeps the pose exactly as dragged and leaves no inertia", () => {
  const b = new Trackball(o, I);
  dragLine(b, 0.3, 0, 10, 1 / 30, 0);
  const before = b.orientation;
  b.release();
  expect(b.orientation).toEqual(before);
  expect(b.spinning).toBe(false);
  b.drag({ x: 0.9, y: 0.5 }, 1);
  expect(b.orientation).toEqual(before);
});
test("release() keeps the zoom reached by pinch", () => {
  const b = new Trackball(o, I);
  b.beginPinch(1, 0);
  b.pinch(2, 0.1);
  const z = b.zoom;
  b.release();
  expect(b.zoom).toBe(z);
  expect(z).toBeGreaterThan(1.5);
});
test("fling(v) spins about screen axes like a drag in that direction, clamped", () => {
  const b = new Trackball(o, I);
  b.fling({ x: 1, y: 0 }); // 화면 높이/s, 오른쪽
  expect(b.spinning).toBe(true);
  run(b, 0.05);
  expect(rotateVec(b.orientation, Z).x).toBeGreaterThan(0);
  const c = new Trackball(o, I);
  c.fling({ x: 0.01, y: 0 }); // radPerUnit 4 × 0.01 = 0.04 rad/s < minFlingRadS
  expect(c.spinning).toBe(false);
  const d = new Trackball(o, I);
  d.fling({ x: 100, y: 0 });
  const before = d.orientation;
  d.step(0.001);
  expect(angleBetween(before, d.orientation) / 0.001).toBeLessThanOrEqual(o.maxFlingRadS + 1e-6);
});
