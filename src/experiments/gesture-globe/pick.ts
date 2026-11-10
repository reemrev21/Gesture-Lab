// 커서 아래에 무엇이 있는가: 나라·영토·바다·우주. 작은 나라는 화면 반지름이 최소 픽셀보다 작을 때
// 대표점 주변 minPickPx 안이면 고른다. 바다라도 coastPx 안에 나라 해안이 있으면 그 나라다. three 를 모르는 순수 함수.

import type { Size, Vec2 } from "@/lib/gesture/types";
import { featureAt, type Borders } from "./borders";
import { COUNTRIES, countryByCode, focusOf, territoryByCode } from "./countries";
import { deg, latLonToScreen, rad, radPerPx, screenToLatLon, type GlobeView, type LensOptions } from "./geo";

export type PickHit =
  | { kind: "country"; code: string }
  | { kind: "territory"; code: string }
  | { kind: "ocean" }
  | { kind: "space" };

export type PickOptions = LensOptions & { minPickPx: number; smallDeg: number; coastPx: number };

/** 해안 자석 표본 방향: 45° 간격 8방향 */
const RING = Array.from({ length: 8 }, (_, k) => ({ x: Math.cos((k * Math.PI) / 4), y: Math.sin((k * Math.PI) / 4) }));

export function makePicker(
  borders: Borders,
  view: GlobeView,
  viewport: Size,
  o: PickOptions,
): (p: Vec2) => PickHit {
  const rpp = radPerPx(view.zoom, viewport.height, o);
  // 후보: 다각형이 없거나 작은 나라 중 화면 반지름이 최소 픽셀보다 작고 앞면에 있는 나라 (한 번만 만든다)
  const candidates: { code: string; p: Vec2 }[] = [];
  for (const c of COUNTRIES) {
    const f = borders.byCode.get(c.code);
    if (f && f.angularRadiusDeg >= o.smallDeg) continue;
    if (f && rad(f.angularRadiusDeg) / rpp >= o.minPickPx) continue;
    const fo = focusOf(c);
    const s = latLonToScreen(rad(fo.lat), rad(fo.lon), view, viewport, o);
    if (s.front) candidates.push({ code: c.code, p: s.p });
  }

  /** 다각형으로만 본 화면 점 아래 */
  const landAt = (p: Vec2): PickHit => {
    const ll = screenToLatLon(p, view, viewport, o);
    if (!ll) return { kind: "space" };
    const code = featureAt(borders, deg(ll.lat), deg(ll.lon));
    if (!code) return { kind: "ocean" };
    if (countryByCode(code)) return { kind: "country", code };
    if (territoryByCode(code)) return { kind: "territory", code };
    return { kind: "ocean" };
  };

  return (p) => {
    let best: string | null = null;
    let bestD = o.minPickPx;
    for (const c of candidates) {
      const d = Math.hypot(c.p.x - p.x, c.p.y - p.y);
      if (d <= bestD) {
        bestD = d;
        best = c.code;
      }
    }
    if (best) return { kind: "country", code: best };

    const hit = landAt(p);
    if (hit.kind !== "ocean" || !(o.coastPx > 0)) return hit;
    // 해안 자석: 가까운 고리부터 8방향을 보아 처음 만나는 나라. 영토는 당기지 않는다 (고를 수 없으니).
    for (const r of [o.coastPx / 2, o.coastPx]) {
      for (const d of RING) {
        const h = landAt({ x: p.x + r * d.x, y: p.y + r * d.y });
        if (h.kind === "country") return h;
      }
    }
    return hit;
  };
}
