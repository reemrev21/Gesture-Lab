import type { Size, Vec2, Vec3 } from "@/lib/gesture/types";

/** 라디안 ↔ 도. 단위 변환은 이 두 함수에서만 한다. */
export const deg = (r: number): number => (r * 180) / Math.PI;
export const rad = (d: number): number => (d * Math.PI) / 180;

/**
 * lat·lon = 카메라 +z 를 향한 구면 위의 점(라디안). 이 정면 점은 배율과 상관없이 화면
 * x = W·(0.5 + offsetX), y = H/2 에 온다 (globeWorldX). offsetX ≠ 0 이면 원판 중심 픽셀의 점과는
 * 조금 다르지만, 렌더러·끌기·찍기가 같은 식을 쓰므로 문제없다.
 * offsetX = 정면 점의 가로 이동(뷰포트 폭 비율). */
export interface GlobeView {
  lat: number;
  lon: number;
  zoom: number;
  offsetX: number;
}

export interface LensOptions {
  fovDeg: number;
  fill: number;
}

const tanHalf = (o: LensOptions) => Math.tan(rad(o.fovDeg) / 2);

/**
 * 카메라 거리. 카메라는 (0,0,d) 에서 −z 를 보고, 지구는 반지름 1.
 * zoom 1 에서 원판 지름이 정확히 fill·H 가 되는 d1 에서 출발해 d = 1 + (d1 − 1)/zoom.
 */
export function cameraDistance(zoom: number, o: LensOptions): number {
  const k = 1 / (o.fill * tanHalf(o));
  const d1 = Math.sqrt(1 + k * k);
  return 1 + (d1 - 1) / zoom;
}

/** 화면 중앙 근처에서 1px 이 지구 표면에서 몇 rad 인지 (근사). */
export function radPerPx(zoom: number, viewportH: number, o: LensOptions): number {
  return ((cameraDistance(zoom, o) - 1) * 2 * tanHalf(o)) / viewportH;
}

/**
 * 원근 트랙볼: 화면 x 에 보이는 적도 위 지표면 점의 경도각 ψ (지구 중심 x 기준, 오른쪽 양수).
 * 끌기에서 ψ(끝) − ψ(시작) 만큼 돌리면 손바닥 아래 있던 땅이 손을 따라온다 — 가장자리에서 같은 px 에 더 많이 돈다.
 * 배율(dψ/dx ÷ 중심의 radPerPx)이 yawGainMax 에 닿는 각 φ_max 부터는 그 기울기로 직선 연장해,
 * 가장자리 바로 안쪽·지구 밖에서 폭주하지 않고 이어진다.
 */
export function screenXToYaw(x: number, view: GlobeView, viewport: Size, o: LensOptions & { yawGainMax: number }): number {
  const t = tanHalf(o);
  const d = cameraDistance(view.zoom, o);
  const cx = viewport.width * (0.5 + view.offsetX);
  // 시선 기울기 u = tan(화면 x 의 시야각)
  const u = (Math.abs(x - cx) * 2 * t) / viewport.height;
  // 배율 g(φ) = (d − cos φ)² / ((d·cos φ − 1)(d − 1)) 이 G 가 되는 cos φ_max (이차식의 작은 근)
  const G = o.yawGainMax;
  const B = 2 * d + G * d * (d - 1);
  const C = d * d + G * (d - 1);
  const cosMax = (B - Math.sqrt(B * B - 4 * C)) / 2;
  const phiMax = Math.acos(cosMax);
  const uMax = Math.sin(phiMax) / (d - cosMax);
  let psi: number;
  if (u <= uMax) {
    // 시선과 구의 교점: ψ = asin(d·sin θ) − θ, θ = atan(u)
    const h = (d * u) / Math.sqrt(1 + u * u);
    psi = Math.asin(Math.min(1, h)) - Math.atan(u);
  } else {
    psi = phiMax + G * (d - 1) * (u - uMax);
  }
  return x >= cx ? psi : -psi;
}

/**
 * 지구 중심의 월드 x. 정면 점은 깊이 d − 1 에 있으므로 그 깊이의 뷰포트 폭 × offsetX 만큼 옮긴다.
 * 그러면 정면 점(=선택한 나라의 대표점)이 모든 배율에서 화면 x = W·(0.5 + offsetX) 에 온다.
 * (중심 깊이 d 로 재면 원근 때문에 배율 8 에서 약 4배 더 옮겨져 왼쪽 카드 밑으로 들어간다.)
 */
export function globeWorldX(view: GlobeView, viewport: Size, o: LensOptions): number {
  const d = cameraDistance(view.zoom, o);
  const aspect = viewport.width / viewport.height;
  return view.offsetX * aspect * 2 * (d - 1) * tanHalf(o);
}

export function latLonToUnit(lat: number, lon: number): Vec3 {
  const c = Math.cos(lat);
  return { x: c * Math.sin(lon), y: Math.sin(lat), z: c * Math.cos(lon) };
}

export function unitToLatLon(v: Vec3): { lat: number; lon: number } {
  return { lat: Math.asin(Math.max(-1, Math.min(1, v.y))), lon: Math.atan2(v.x, v.z) };
}

/** 정면 지점(view.lat, view.lon)이 +z 로 오게 돌린다: y 축으로 −lon, x 축으로 lat. */
export function toCamera(v: Vec3, view: GlobeView): Vec3 {
  const cl = Math.cos(view.lon), sl = Math.sin(view.lon);
  const x1 = v.x * cl - v.z * sl;
  const z1 = v.x * sl + v.z * cl;
  const ca = Math.cos(view.lat), sa = Math.sin(view.lat);
  return { x: x1, y: v.y * ca - z1 * sa, z: v.y * sa + z1 * ca };
}

export function fromCamera(v: Vec3, view: GlobeView): Vec3 {
  const ca = Math.cos(view.lat), sa = Math.sin(view.lat);
  const y1 = v.y * ca + v.z * sa;
  const z1 = -v.y * sa + v.z * ca;
  const cl = Math.cos(view.lon), sl = Math.sin(view.lon);
  return { x: v.x * cl + z1 * sl, y: y1, z: -v.x * sl + z1 * cl };
}

/** 화면 점 → 광선-구 교차 → 위경도. 원판 밖이면 null. */
export function screenToLatLon(
  p: Vec2,
  view: GlobeView,
  viewport: Size,
  o: LensOptions,
): { lat: number; lon: number } | null {
  const t = tanHalf(o);
  const aspect = viewport.width / viewport.height;
  const d = cameraDistance(view.zoom, o);
  const gx = globeWorldX(view, viewport, o);
  const sx = ((p.x / viewport.width) * 2 - 1) * t * aspect;
  const sy = (1 - (p.y / viewport.height) * 2) * t;
  // 카메라 O=(0,0,d), 방향 D=(sx,sy,−1). 구 중심 C=(gx,0,0).
  const ox = -gx, oz = d;
  const a = sx * sx + sy * sy + 1;
  const b = ox * sx - oz;
  const c = ox * ox + oz * oz - 1;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const s = (-b - Math.sqrt(disc)) / a;
  if (s < 0) return null;
  const hit = { x: ox + s * sx, y: s * sy, z: oz - s };
  return unitToLatLon(fromCamera(hit, view));
}

/** 위경도 → 화면 점. front = 카메라 쪽 반구인지. */
export function latLonToScreen(
  lat: number,
  lon: number,
  view: GlobeView,
  viewport: Size,
  o: LensOptions,
): { p: Vec2; front: boolean } {
  const t = tanHalf(o);
  const aspect = viewport.width / viewport.height;
  const d = cameraDistance(view.zoom, o);
  const gx = globeWorldX(view, viewport, o);
  const w = toCamera(latLonToUnit(lat, lon), view);
  const depth = d - w.z;
  const ndcX = (w.x + gx) / (depth * t * aspect);
  const ndcY = w.y / (depth * t);
  // 접선 조건: 법선·(카메라 − 점) > 0 이면 앞면
  const front = w.x * (0 - (w.x + gx)) + w.y * (0 - w.y) + w.z * (d - w.z) > 0;
  return {
    p: { x: ((ndcX + 1) / 2) * viewport.width, y: ((1 - ndcY) / 2) * viewport.height },
    front,
  };
}

/**
 * 각반지름(도)인 나라가 화면 높이의 fitFill 을 채우는 배율. [minZoom, maxZoom] 로 자른다.
 * 화면 중앙 근처 근사: (d − 1)·tan(fov/2) = θ/fitFill.
 */
export function fitZoom(
  angularRadiusDeg: number,
  _viewportH: number,
  o: LensOptions & { fitFill: number; minZoom: number; maxZoom: number },
): number {
  const theta = Math.max(rad(angularRadiusDeg), 1e-6);
  const d1m1 = cameraDistance(1, o) - 1;
  const z = (d1m1 * o.fitFill * tanHalf(o)) / theta;
  return Math.min(o.maxZoom, Math.max(o.minZoom, z));
}
