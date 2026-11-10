import { Euler, SphereGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { loadBordersFromDisk } from "./borders.node";
import type { Poly } from "./borders";
import { countryByCode, focusOf } from "./countries";
import { latLonToUnit, rad, toCamera, type GlobeView } from "./geo";
import {
  globeEuler,
  hoverGlowCode,
  markerPoly,
  ringPositions,
  selectTarget,
  sparkleScale,
  SPHERE_PHI_START,
  textureFor,
  uvToLatLon,
} from "./scene-helpers";

const borders = loadBordersFromDisk();
const o = config.globe.orbit;

const lengthsOf = (a: Float32Array) => {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += 3) out.push(Math.hypot(a[i], a[i + 1], a[i + 2]));
  return out;
};

describe("textureFor", () => {
  it("textureFor falls back to 4k", () => {
    expect(textureFor(16384)).toBe("/globe/earth-8k.jpg");
    expect(textureFor(8192)).toBe("/globe/earth-8k.jpg");
    expect(textureFor(4096)).toBe("/globe/earth-4k.jpg");
  });
});

describe("ringPositions", () => {
  it("ringPositions lies on lifted sphere", () => {
    const poly = borders.byCode.get("FRA")!.polys[0];
    const pos = ringPositions(poly, 1.002);
    expect(pos.length).toBeGreaterThan(0);
    // 선분 쌍이라 점 개수는 짝수
    expect((pos.length / 3) % 2).toBe(0);
    for (const len of lengthsOf(pos)) expect(Math.abs(len - 1.002)).toBeLessThan(1e-6);
  });

  it("closes each ring and keeps holes", () => {
    // 고리 하나(닫힌 사각형, 점 5개 = 선분 4개) + 구멍 하나(닫힌 삼각형 = 선분 3개)
    const poly: Poly = {
      bbox: [0, 0, 10, 10],
      rings: [
        [0, 0, 10, 0, 10, 10, 0, 10, 0, 0],
        [2, 2, 4, 2, 3, 4, 2, 2],
      ],
    };
    expect(ringPositions(poly, 1).length).toBe((4 + 3) * 2 * 3);
  });

  it("skips seams along the antimeridian", () => {
    // 날짜변경선에서 잘린 다각형의 ±180° 변은 실제 국경이 아니다
    const poly: Poly = { bbox: [170, 60, 180, 70], rings: [[170, 60, 180, 60, 180, 70, 170, 70, 170, 60]] };
    expect(ringPositions(poly, 1).length).toBe(3 * 2 * 3);
  });
});

describe("markerPoly", () => {
  it("draws a small circle around the point", () => {
    const poly = markerPoly(1.29, 103.85, 0.6);
    const c = latLonToUnit(rad(1.29), rad(103.85));
    const ring = poly.rings[0];
    expect(ring.length).toBeGreaterThanOrEqual(16);
    for (let i = 0; i < ring.length; i += 2) {
      const p = latLonToUnit(rad(ring[i + 1]), rad(ring[i]));
      const angle = Math.acos(Math.min(1, p.x * c.x + p.y * c.y + p.z * c.z));
      expect(angle).toBeCloseTo(rad(0.6), 4);
    }
  });
});

describe("sparkleScale", () => {
  it("sparkleScale stays in 0.8..1.2 with 1.2 s period", () => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let t = 0; t <= 2.4; t += 0.005) {
      const s = sparkleScale(t);
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
      expect(sparkleScale(t + 1.2)).toBeCloseTo(s, 9);
    }
    expect(lo).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(hi).toBeLessThanOrEqual(1.2 + 1e-9);
    expect(lo).toBeLessThan(0.81);
    expect(hi).toBeGreaterThan(1.19);
  });
});

describe("hoverGlowCode", () => {
  it("countries and territories glow on hover; Antarctica, ocean, space and the selected country do not", () => {
    expect(hoverGlowCode({ kind: "country", code: "FRA" }, null)).toBe("FRA");
    expect(hoverGlowCode({ kind: "territory", code: "GRL" }, "FRA")).toBe("GRL");
    expect(hoverGlowCode({ kind: "territory", code: "ATA" }, null)).toBeNull();
    expect(hoverGlowCode({ kind: "country", code: "FRA" }, "FRA")).toBeNull();
    expect(hoverGlowCode({ kind: "ocean" }, null)).toBeNull();
    expect(hoverGlowCode({ kind: "space" }, null)).toBeNull();
    expect(hoverGlowCode(null, null)).toBeNull();
    expect(borders.byCode.has("GRL")).toBe(true);
  });
});

describe("selectTarget", () => {
  it("selectTarget never zooms out", () => {
    const rus = countryByCode("RUS")!;
    const view: GlobeView = { lat: 0, lon: 0, zoom: 6, offsetX: 0 };
    const t = selectTarget(rus, borders, view, 800, o);
    expect(t.zoom).toBe(6);
    expect(t.offsetX).toBe(-0.1);
    const f = focusOf(rus);
    expect(t.lat).toBeCloseTo(rad(f.lat), 12);
    expect(t.lon).toBeCloseTo(rad(f.lon), 12);
  });

  it("zooms in on a small country, never past maxZoom", () => {
    const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
    const fra = selectTarget(countryByCode("FRA")!, borders, view, 800, o);
    expect(fra.zoom).toBeGreaterThan(1);
    expect(fra.zoom).toBeLessThanOrEqual(o.maxZoom);
    // 다각형이 아주 작은 나라(바티칸)는 maxZoom 에서 멈춘다
    expect(selectTarget(countryByCode("VAT")!, borders, view, 800, o).zoom).toBe(o.maxZoom);
  });
});

describe("texture alignment", () => {
  it("equirectangular uv: center is (0°, 0°), left edge is −180°, top is north", () => {
    expect(uvToLatLon(0.5, 0.5)).toEqual({ lat: 0, lon: 0 });
    expect(uvToLatLon(0, 0.5).lon).toBeCloseTo(-Math.PI, 12);
    expect(uvToLatLon(0.5, 1).lat).toBeCloseTo(Math.PI / 2, 12);
  });

  it("three SphereGeometry with SPHERE_PHI_START puts every uv at latLonToUnit", () => {
    // 위성 사진은 등장방형: u=0 이 서경 180°, v=1(이미지 맨 위)이 북극. 각 정점의 uv 가 가리키는 위경도와
    // 정점 위치가 geo.ts 의 latLonToUnit 과 같으면, 렌더러와 고르기가 같은 위경도를 본다.
    const g = new SphereGeometry(1, 72, 36, SPHERE_PHI_START);
    const pos = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < pos.count; i++) {
      const ll = uvToLatLon(uv.getX(i), uv.getY(i));
      const want = latLonToUnit(ll.lat, ll.lon);
      expect(pos.getX(i)).toBeCloseTo(want.x, 6);
      expect(pos.getY(i)).toBeCloseTo(want.y, 6);
      expect(pos.getZ(i)).toBeCloseTo(want.z, 6);
    }
    g.dispose();
  });

  it("Seoul's texel lands at latLonToUnit(Seoul); Gulf of Guinea faces +z", () => {
    const u = (126.98 + 180) / 360;
    const v = (37.57 + 90) / 180;
    const ll = uvToLatLon(u, v);
    const seoul = latLonToUnit(rad(37.57), rad(126.98));
    const got = latLonToUnit(ll.lat, ll.lon);
    expect(got.x).toBeCloseTo(seoul.x, 12);
    expect(got.y).toBeCloseTo(seoul.y, 12);
    expect(got.z).toBeCloseTo(seoul.z, 12);
    expect(latLonToUnit(0, 0)).toEqual({ x: 0, y: 0, z: 1 });
  });

  it("globeEuler rotates like toCamera", () => {
    const view: GlobeView = { lat: rad(30), lon: rad(127.5), zoom: 1, offsetX: 0 };
    const e = new Euler(...globeEuler(view));
    for (const [lat, lon] of [
      [37.57, 126.98],
      [0, 0],
      [48.86, 2.35],
      [-33.87, 151.21],
    ]) {
      const v = latLonToUnit(rad(lat), rad(lon));
      const got = new Vector3(v.x, v.y, v.z).applyEuler(e);
      const want = toCamera(v, view);
      expect(got.x).toBeCloseTo(want.x, 9);
      expect(got.y).toBeCloseTo(want.y, 9);
      expect(got.z).toBeCloseTo(want.z, 9);
    }
    // 처음 시점의 정면 지점은 카메라(+z) 쪽
    const front = new Vector3(0, 0, 0);
    const f = latLonToUnit(view.lat, view.lon);
    front.set(f.x, f.y, f.z).applyEuler(e);
    expect(front.z).toBeCloseTo(1, 9);
  });
});
