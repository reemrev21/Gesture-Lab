// 나라 경계(Natural Earth 1:50m, public/globe/borders.json) 와 "이 위경도는 어느 나라인가".
// 단위는 도. three 를 모르는 순수 함수. 디스크 읽기는 borders.node.ts (테스트 전용).

export interface Poly {
  bbox: [number, number, number, number]; // minLon, minLat, maxLon, maxLat
  rings: number[][]; // 각 고리는 [lon, lat, lon, lat, ...]. 첫 고리 = 바깥 테두리, 나머지 = 구멍
}
export interface BorderFeature {
  code: string;
  polys: Poly[];
  angularRadiusDeg: number;
}
export interface Borders {
  features: BorderFeature[];
  byCode: Map<string, BorderFeature>;
}

function isNumArray(v: unknown, minLen: number): v is number[] {
  return Array.isArray(v) && v.length >= minLen && v.every((n) => typeof n === "number" && Number.isFinite(n));
}

/**
 * 가장 큰 다각형(bbox 넓이, cos(위도) 가중)의 대략 반지름(도).
 * 해외 영토를 합치면 프랑스 같은 나라가 지나치게 커지므로 본토 격인 최대 다각형만 쓴다.
 * NE 다각형 하나는 날짜변경선을 넘지 않으므로 단순 bbox 로 잰다.
 */
function angularRadius(polys: Poly[]): number {
  let best = 0;
  let bestArea = -1;
  for (const p of polys) {
    const lonSpan = p.bbox[2] - p.bbox[0];
    const latSpan = p.bbox[3] - p.bbox[1];
    const w = lonSpan * Math.cos(((p.bbox[1] + p.bbox[3]) / 2) * (Math.PI / 180));
    const area = w * latSpan;
    if (area > bestArea) {
      bestArea = area;
      best = 0.5 * Math.hypot(w, latSpan);
    }
  }
  return best;
}

export function parseBorders(json: unknown): Borders {
  const j = json as { v?: unknown; features?: unknown } | null;
  if (!j || typeof j !== "object" || j.v !== 1 || !Array.isArray(j.features)) {
    throw new Error("borders: 형식이 맞지 않음");
  }
  const features: BorderFeature[] = [];
  const byCode = new Map<string, BorderFeature>();
  for (const f of j.features as { code?: unknown; polys?: unknown }[]) {
    if (!f || typeof f.code !== "string" || !Array.isArray(f.polys) || f.polys.length === 0) {
      throw new Error("borders: 피처 형식이 맞지 않음");
    }
    const polys: Poly[] = [];
    for (const p of f.polys as { bbox?: unknown; rings?: unknown }[]) {
      if (!p || !isNumArray(p.bbox, 4) || p.bbox.length !== 4 || !Array.isArray(p.rings) || p.rings.length === 0) {
        throw new Error("borders: 다각형 형식이 맞지 않음");
      }
      for (const r of p.rings) {
        if (!isNumArray(r, 8) || r.length % 2 !== 0) throw new Error("borders: 고리 형식이 맞지 않음");
      }
      polys.push({ bbox: p.bbox as Poly["bbox"], rings: p.rings as number[][] });
    }
    const feature = { code: f.code, polys, angularRadiusDeg: angularRadius(polys) };
    features.push(feature);
    byCode.set(feature.code, feature);
  }
  return { features, byCode };
}

/** 짝홀 규칙: 점에서 오른쪽으로 쏜 반직선이 모든 고리와 만난 횟수가 홀수면 안쪽 (구멍은 자동으로 빠짐). */
function inPoly(poly: Poly, lat: number, lon: number): boolean {
  let inside = false;
  for (const ring of poly.rings) {
    const n = ring.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[i * 2];
      const yi = ring[i * 2 + 1];
      const xj = ring[j * 2];
      const yj = ring[j * 2 + 1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function featureAt(b: Borders, latDeg: number, lonDeg: number): string | null {
  for (const f of b.features) {
    for (const p of f.polys) {
      const [minX, minY, maxX, maxY] = p.bbox;
      if (lonDeg < minX || lonDeg > maxX || latDeg < minY || latDeg > maxY) continue;
      if (inPoly(p, latDeg, lonDeg)) return f.code;
    }
  }
  return null;
}
