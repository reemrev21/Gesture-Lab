// 화면(GlobeScene)이 쓰는 순수 계산: 텍스처 고르기, 국경선 좌표, 반짝임 크기, 선택 때 날아갈 곳, 가리킨 테두리,
// 위성 사진 UV 와 지구 회전을 geo.ts 의 위경도 규약에 맞추는 값. three 를 import 하지 않는다.

import type { config } from "@/lib/config";
import type { Borders, Poly } from "./borders";
import { focusOf, type Country } from "./countries";
import { deg, fitZoom, latLonToUnit, rad, type GlobeView } from "./geo";
import type { FlyTarget } from "./orbit";
import type { PickHit } from "./pick";

type OrbitOpts = typeof config.globe.orbit;

const TEXTURE_8K = "/globe/earth-8k.jpg";
const TEXTURE_4K = "/globe/earth-4k.jpg";

/** 8192×4096 텍스처를 올릴 수 있으면 8k, 아니면 4k. */
export function textureFor(maxTextureSize: number): "/globe/earth-8k.jpg" | "/globe/earth-4k.jpg" {
  return maxTextureSize >= 8192 ? TEXTURE_8K : TEXTURE_4K;
}

/**
 * three 의 SphereGeometry 에 넘길 phiStart.
 * SphereGeometry 의 정점은 (−cos φ·cos 위도, sin 위도, sin φ·cos 위도), φ = phiStart + 2π·u 이다.
 * 등장방형 사진은 u = (경도 + π)/2π 라서 φ = 경도 + π + phiStart.
 * phiStart = −π/2 이면 φ = 경도 + π/2 → (sin 경도·cos 위도, …, cos 경도·cos 위도) = latLonToUnit.
 */
export const SPHERE_PHI_START = -Math.PI / 2;

/** 등장방형 사진의 UV → 위경도(라디안). u=0 이 서경 180°, v=1(사진 맨 위, flipY 기본값)이 북극. */
export function uvToLatLon(u: number, v: number): { lat: number; lon: number } {
  return { lat: (v - 0.5) * Math.PI, lon: (u - 0.5) * 2 * Math.PI };
}

/**
 * 지구 그룹의 Euler 회전 [x, y, z] (three 기본 순서 XYZ = 먼저 z, y, 그다음 x 축).
 * toCamera 는 y 축으로 −lon, 그다음 x 축으로 lat 을 돌리므로 그대로 옮긴다.
 */
export function globeEuler(view: GlobeView): [number, number, number] {
  return [view.lat, -view.lon, 0];
}

/** ±180° 위의 변: 날짜변경선에서 잘린 다각형의 이음매라 그리지 않는다. */
const SEAM_DEG = 179.99;

/**
 * 다각형의 모든 고리(바깥 테두리와 구멍)를 반지름 lift 구 위의 선분 좌표로.
 * 결과는 LineSegments 용 [x0,y0,z0, x1,y1,z1, …] (선분마다 두 점).
 */
export function ringPositions(poly: Poly, lift: number): Float32Array {
  const out: number[] = [];
  const push = (lon: number, lat: number) => {
    const v = latLonToUnit(rad(lat), rad(lon));
    out.push(v.x * lift, v.y * lift, v.z * lift);
  };
  for (const ring of poly.rings) {
    const n = ring.length / 2;
    if (n < 2) continue;
    const closed = ring[0] === ring[(n - 1) * 2] && ring[1] === ring[(n - 1) * 2 + 1];
    const segs = closed ? n - 1 : n;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const lonA = ring[i * 2];
      const lonB = ring[j * 2];
      if (Math.abs(lonA) >= SEAM_DEG && Math.abs(lonB) >= SEAM_DEG) continue;
      push(lonA, ring[i * 2 + 1]);
      push(lonB, ring[j * 2 + 1]);
    }
  }
  return new Float32Array(out);
}

/** 다각형이 없는 작은 나라: 대표점을 중심으로 각반지름 rDeg 인 작은 원을 다각형 꼴로 (도 단위, 닫힌 고리). */
export function markerPoly(latDeg: number, lonDeg: number, rDeg: number, n = 32): Poly {
  const lat1 = rad(latDeg);
  const lon1 = rad(lonDeg);
  const d = rad(rDeg);
  const ring: number[] = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i <= n; i++) {
    const b = ((i % n) / n) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
    const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
    const x = deg(lon2);
    const y = deg(lat2);
    ring.push(x, y);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return { bbox: [minX, minY, maxX, maxY], rings: [ring] };
}

const SPARKLE_PERIOD_S = 1.2;
const SPARKLE_SWING = 0.2;

/** 랜드마크 반짝임 크기 배수: 1.2초 주기로 0.8~1.2 를 오간다. */
export function sparkleScale(tS: number): number {
  return 1 + SPARKLE_SWING * Math.sin((2 * Math.PI * tS) / SPARKLE_PERIOD_S);
}

/** 가리키면 테두리가 빛날 코드: 나라와 영토(선택은 안 됨). 남극은 이름만, 이미 고른 나라는 선택 테두리가 따로 있다 (스펙 6.2). */
export function hoverGlowCode(hover: PickHit | null, selected: string | null): string | null {
  if (!hover || (hover.kind !== "country" && hover.kind !== "territory")) return null;
  if (hover.kind === "territory" && hover.code === "ATA") return null;
  return hover.code === selected ? null : hover.code;
}

/**
 * 나라를 골랐을 때 날아갈 곳: 대표점이 정면, 지구는 왼쪽으로 selectOffsetX.
 * 배율은 그 나라가 보기 좋게(fitZoom) 다가가되 지금보다 멀어지지 않는다. 다각형이 없는 나라는 maxZoom 까지.
 */
export function selectTarget(c: Country, b: Borders, view: GlobeView, viewportH: number, o: OrbitOpts): FlyTarget {
  const f = focusOf(c);
  const feature = b.byCode.get(c.code);
  const fit = fitZoom(feature ? feature.angularRadiusDeg : 0, viewportH, o);
  const zoom = Math.min(o.maxZoom, Math.max(o.minZoom, view.zoom, fit));
  return { lat: rad(f.lat), lon: rad(f.lon), zoom, offsetX: o.selectOffsetX };
}
