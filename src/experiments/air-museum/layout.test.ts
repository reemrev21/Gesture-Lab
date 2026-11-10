import { expect, test } from "vitest";
import { config } from "@/lib/config";
import {
  artifactCenter,
  blendPose,
  corridorSpots,
  domeSpots,
  domeYawOf,
  entrancePose,
  hallOrder,
  hallPose,
  selectable,
  viewDistance,
  viewPose,
  type CameraPose,
  type V3,
} from "./layout";

const L = config.museum.layout;
const K = [1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0].map((k) => ({ korean: !!k }));
const order = hallOrder(K);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(...a);
const dist = (a: V3, b: V3) => len(sub(a, b));
const flat = (a: V3): [number, number] => {
  const n = Math.hypot(a[0], a[2]);
  return [a[0] / n, a[2] / n];
};

test("hallOrder spreads korean artifacts, never two adjacent around the ring", () => {
  expect([...order].sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  for (let s = 0; s < 12; s++) expect(K[order[s]].korean && K[order[(s + 1) % 12]].korean).toBe(false);
  expect([0, 2, 4, 7, 9].map((s) => order[s])).toEqual([0, 1, 2, 3, 4]);
});

test("dome: 12 spots on the circle, slot 0 straight ahead (-z), 30° apart", () => {
  const spots = domeSpots(order, L);
  expect(spots).toHaveLength(12);
  for (const s of spots) {
    expect(Math.hypot(s.position[0], s.position[2])).toBeCloseTo(L.domeRadius);
    expect(s.position[1]).toBe(0);
    expect(s.section).toBe(0);
    expect(s.artifact).toBe(order[s.slot]);
    // 앞면(로컬 +z 를 yaw 만큼 돌린 방향)이 가운데를 본다
    const front: [number, number] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const toCenter = flat([-s.position[0], 0, -s.position[2]]);
    expect(front[0]).toBeCloseTo(toCenter[0]);
    expect(front[1]).toBeCloseTo(toCenter[1]);
  }
  expect(spots[0].position[0]).toBeCloseTo(0);
  expect(spots[0].position[2]).toBeLessThan(0);
  const a = Math.atan2(spots[1].position[0], -spots[1].position[2]);
  expect(a).toBeCloseTo(Math.PI / 6);
});

test("corridor: 3 sections × (2 left + 2 right), section s deeper by sectionLength", () => {
  const spots = corridorSpots(order, L);
  expect(spots).toHaveLength(12);
  for (let sec = 0; sec < L.corridorSections; sec++) {
    const in_ = spots.filter((s) => s.section === sec);
    expect(in_).toHaveLength(4);
    expect(in_.filter((s) => s.position[0] < 0)).toHaveLength(2);
    expect(in_.filter((s) => s.position[0] > 0)).toHaveLength(2);
    for (const s of in_) {
      expect(Math.abs(s.position[0])).toBeCloseTo(L.corridorHalfWidth);
      const base = -sec * L.sectionLength;
      expect([base - 2, base - 5].some((z) => Math.abs(s.position[2] - z) < 1e-9)).toBe(true);
      // 앞면이 회랑 가운데(x=0)를 본다
      expect(Math.sign(Math.sin(s.yaw))).toBe(-Math.sign(s.position[0]));
    }
  }
  expect(spots.map((s) => s.artifact).sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
});

test("selectable: dome = all 12, corridor = only the 4 of the current section", () => {
  expect(selectable("dome", 0, domeSpots(order, L)).sort((a, b) => a - b)).toEqual([...Array(12).keys()]);
  const c = corridorSpots(order, L);
  const one = selectable("corridor", 1, c);
  expect(one).toHaveLength(4);
  expect(one.sort()).toEqual(c.filter((s) => s.section === 1).map((s) => s.artifact).sort());
});

test("viewDistance puts a size-1 object at fill of screen height", () => {
  const d = viewDistance(40, 0.6, 1);
  expect(1 / (2 * d * Math.tan((20 * Math.PI) / 180))).toBeCloseTo(0.6);
});

test("viewPose stands in front of the spot at viewDistance and shows the artifact left of center", () => {
  const v = config.museum.view;
  const spot = domeSpots(order, L)[3];
  const p = viewPose(spot, v, L, 16 / 9);
  const c = artifactCenter(spot, L);
  const d = viewDistance(v.fovDeg, v.fill, L.displaySize);
  expect(Math.hypot(p.position[0] - c[0], p.position[2] - c[2])).toBeCloseTo(d);
  expect(p.position[1]).toBe(L.eyeY);
  expect(p.fovDeg).toBe(v.fovDeg);
  // 카메라 앞 방향·오른쪽 방향으로 유물 중심을 재서 화면 x(너비 비율)를 구한다
  const fwd = sub(p.target, p.position);
  const f = len(fwd);
  const fw: V3 = [fwd[0] / f, fwd[1] / f, fwd[2] / f];
  const right: V3 = [-fw[2], 0, fw[0]];
  const rl = len(right);
  const rel = sub(c, p.position);
  const x = (rel[0] * right[0] + rel[2] * right[2]) / rl;
  const z = rel[0] * fw[0] + rel[1] * fw[1] + rel[2] * fw[2];
  const halfW = Math.tan((v.fovDeg * Math.PI) / 360) * (16 / 9);
  expect(x / z / halfW / 2).toBeCloseTo(v.offsetX, 2);
  // 카메라는 진열대보다 가운데 쪽에 있다
  expect(len(p.position.map((n, i) => (i === 1 ? 0 : n)) as V3)).toBeLessThan(L.domeRadius);
});

test("blendPose ends exactly on b and is monotone in t", () => {
  const a: CameraPose = { position: [0, 1, 5], target: [0, 1, 0], fovDeg: 65 };
  const b: CameraPose = { position: [3, 2, -4], target: [6, 1, -9], fovDeg: 40 };
  expect(blendPose(a, b, 0)).toEqual(a);
  expect(blendPose(a, b, 1)).toEqual(b);
  expect(blendPose(a, b, 1.5)).toEqual(b);
  let prev = Infinity;
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const d = dist(blendPose(a, b, t).position, b.position);
    expect(d).toBeLessThanOrEqual(prev + 1e-12);
    prev = d;
  }
});

test("domeYawOf(slot k) faces that spot from the center", () => {
  for (const s of domeSpots(order, L)) {
    const p = hallPose("dome", 0, domeYawOf(s), L);
    const look = flat(sub(p.target, p.position));
    const to = flat(sub(s.position, p.position));
    expect(look[0]).toBeCloseTo(to[0]);
    expect(look[1]).toBeCloseTo(to[1]);
    expect(p.fovDeg).toBe(L.hallFovDeg);
  }
});

test("corridor hall camera stands 2 m in front of its section base looking -z; entrance is outside both rooms", () => {
  const p = hallPose("corridor", 2, 0, L);
  expect(p.position).toEqual([0, L.eyeY, -2 * L.sectionLength + 2]);
  expect(p.target[2]).toBeLessThan(p.position[2]);
  expect(p.target[0]).toBeCloseTo(0);
  const e = entrancePose(L);
  expect(e.position[2]).toBeGreaterThan(L.domeRadius);
  expect(e.target[2]).toBeLessThan(e.position[2]);
});
