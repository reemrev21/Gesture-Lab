import type { config } from "@/lib/config";
import type { Space } from "./flow";

/**
 * 전시실 배치와 카메라 자세 (단위 m, +Y 위, 처음 바라보는 쪽 −Z).
 *
 * - 돔 홀: 원점 가운데, 반지름 domeRadius 원 위에 진열대 12개. slot 0 이 정면(−Z), 30° 씩 시계 방향(+X 쪽).
 * - 회랑: x = 0 을 따라 −Z 로 이어진다. section s 의 기준 z = −s·sectionLength, 양쪽 벽(x = ±halfWidth)에
 *   z = 기준 −2, −5 로 진열대 둘씩.
 * - 입구 로비는 두 방 바깥(+Z, 돔 벽 너머)에 있고 −Z 를 본다. 방은 한 번에 하나만 그린다.
 * - Spot.position 은 진열대 바닥 자리(y = 0), yaw 는 진열대 앞면(로컬 +Z)이 보는 쪽: 앞 = (sin yaw, 0, cos yaw).
 * - 카메라 yaw 는 바라보는 쪽: (sin yaw, 0, −cos yaw). yaw 0 = −Z.
 */

export type V3 = [number, number, number];
export type Layout = typeof config.museum.layout;
export type ViewOptions = typeof config.museum.view;

export interface Spot {
  artifact: number;
  slot: number;
  section: number;
  position: V3;
  yaw: number;
}

export interface CameraPose {
  position: V3;
  target: V3;
  fovDeg: number;
}

const SLOTS = 12;
const DEG = Math.PI / 180;

/** slot → artifact index. 한국 유물을 slot floor(i·12/n) 에, 나머지 칸을 세계 유물로 (둘 다 데이터 순서) */
export function hallOrder(artifacts: readonly { korean: boolean }[]): number[] {
  const korean = artifacts.flatMap((a, i) => (a.korean ? [i] : []));
  const world = artifacts.flatMap((a, i) => (a.korean ? [] : [i]));
  const n = artifacts.length;
  const order: (number | null)[] = Array(n).fill(null);
  korean.forEach((idx, i) => {
    order[Math.floor((i * n) / Math.max(korean.length, 1))] = idx;
  });
  let w = 0;
  for (let s = 0; s < n; s++) if (order[s] === null) order[s] = world[w++];
  return order as number[];
}

export function domeSpots(order: number[], L: Layout): Spot[] {
  return order.map((artifact, slot) => {
    const th = (slot * 2 * Math.PI) / SLOTS;
    return {
      artifact,
      slot,
      section: 0,
      position: [L.domeRadius * Math.sin(th), 0, -L.domeRadius * Math.cos(th)],
      yaw: -th,
    };
  });
}

/** slot k: section = floor(k/4), 그 안에서 (왼 앞, 오른 앞, 왼 뒤, 오른 뒤) */
export function corridorSpots(order: number[], L: Layout): Spot[] {
  return order.map((artifact, slot) => {
    const section = Math.floor(slot / 4);
    const j = slot % 4;
    const side = j % 2 === 0 ? -1 : 1;
    const base = -section * L.sectionLength;
    return {
      artifact,
      slot,
      section,
      position: [side * L.corridorHalfWidth, 0, base + (j < 2 ? -2 : -5)],
      yaw: side < 0 ? Math.PI / 2 : -Math.PI / 2,
    };
  });
}

/** 지금 고를 수 있는 유물 (돔은 전부, 회랑은 지금 구역의 4개) */
export function selectable(space: Space, section: number, spots: Spot[]): number[] {
  return spots.filter((s) => space === "dome" || s.section === section).map((s) => s.artifact);
}

/** 진열대 위 유물 중심 */
export function artifactCenter(spot: Spot, L: Layout): V3 {
  return [spot.position[0], L.pedestalY + L.displaySize / 2, spot.position[2]];
}

export function entrancePose(L: Layout): CameraPose {
  const z = L.domeRadius + 8;
  return { position: [0, L.eyeY, z], target: [0, L.eyeY, z - 6], fovDeg: L.hallFovDeg };
}

export function hallPose(space: Space, section: number, yaw: number, L: Layout): CameraPose {
  const position: V3 = space === "dome" ? [0, L.eyeY, 0] : [0, L.eyeY, -section * L.sectionLength + 2];
  const reach = space === "dome" ? L.domeRadius : 10;
  const ty = space === "dome" ? L.pedestalY + L.displaySize / 2 : L.eyeY;
  return {
    position,
    target: [position[0] + reach * Math.sin(yaw), ty, position[2] - reach * Math.cos(yaw)],
    fovDeg: L.hallFovDeg,
  };
}

/** 크기 size 인 물체가 화면 높이의 fill 을 차지하는 거리 */
export function viewDistance(fovDeg: number, fill: number, size: number): number {
  return size / (2 * fill * Math.tan((fovDeg * DEG) / 2));
}

/**
 * 감상 자세: 진열대 앞(가운데 쪽)으로 viewDistance 만큼 떨어진 눈높이에서 유물을 본다.
 * 유물이 화면 x 로 view.offsetX(너비 비율)만큼 치우치도록 target 을 카메라 오른쪽으로 민다 (aspect 필요).
 */
export function viewPose(spot: Spot, view: ViewOptions, L: Layout, aspect = 16 / 9): CameraPose {
  const c = artifactCenter(spot, L);
  const d = viewDistance(view.fovDeg, view.fill, L.displaySize);
  // 진열대 앞 방향(가운데 쪽)
  const ux = Math.sin(spot.yaw);
  const uz = Math.cos(spot.yaw);
  const position: V3 = [c[0] + ux * d, L.eyeY, c[2] + uz * d];
  // 카메라 앞 = −u, 오른쪽 = (−fz, 0, fx)
  const fx = -ux;
  const fz = -uz;
  const halfW = Math.tan((view.fovDeg * DEG) / 2) * aspect;
  const s = -view.offsetX * 2 * halfW * d;
  return { position, target: [c[0] - fz * s, c[1], c[2] + fx * s], fovDeg: view.fovDeg };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** a → b, easeInOutCubic. t ≥ 1 이면 정확히 b */
export function blendPose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  if (t >= 1) return { position: [...b.position], target: [...b.target], fovDeg: b.fovDeg };
  if (t <= 0) return { position: [...a.position], target: [...a.target], fovDeg: a.fovDeg };
  const k = easeInOutCubic(t);
  const mix = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  return { position: mix(a.position, b.position), target: mix(a.target, b.target), fovDeg: a.fovDeg + (b.fovDeg - a.fovDeg) * k };
}

/** 돔 가운데에서 그 진열대를 바라보는 카메라 yaw */
export function domeYawOf(spot: Spot): number {
  return Math.atan2(spot.position[0], -spot.position[2]);
}
