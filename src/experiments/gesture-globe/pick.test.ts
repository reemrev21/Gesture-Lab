import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { loadBordersFromDisk } from "./borders.node";
import { COUNTRIES, countryByCode, focusOf } from "./countries";
import { latLonToScreen, rad, radPerPx, type GlobeView } from "./geo";
import { makePicker } from "./pick";

const borders = loadBordersFromDisk();
const o = config.globe.orbit;
const { minPickPx, smallDeg, coastPx } = config.globe.pick;
const opts = { fovDeg: o.fovDeg, fill: o.fill, minPickPx, smallDeg, coastPx };
const vp = { width: 1280, height: 800 };

const viewAt = (lat: number, lon: number, zoom = 1): GlobeView => ({ lat: rad(lat), lon: rad(lon), zoom, offsetX: 0 });
const center = { x: vp.width / 2, y: vp.height / 2 };
const focus = (code: string) => focusOf(countryByCode(code)!);
const toScreen = (code: string, v: GlobeView, size = vp) => {
  const f = focus(code);
  return latLonToScreen(rad(f.lat), rad(f.lon), v, size, opts).p;
};

describe("pick", () => {
  it("France under cursor -> FRA", () => {
    // 배율 1 에서는 파리 곁의 룩셈부르크 최소 영역이 겹치므로 배율 4 로 본다
    const f = focus("FRA");
    expect(makePicker(borders, viewAt(f.lat, f.lon, 4), vp, opts)(center)).toEqual({ kind: "country", code: "FRA" });
  });

  it("Atlantic -> ocean", () => {
    expect(makePicker(borders, viewAt(30, -40), vp, opts)(center)).toEqual({ kind: "ocean" });
  });

  it("outside disc -> space", () => {
    expect(makePicker(borders, viewAt(30, 127), vp, opts)({ x: 2, y: 2 })).toEqual({ kind: "space" });
  });

  it("sea within coastPx of a coast picks the coastal country; open sea stays ocean", () => {
    const f = focus("KOR");
    const v = viewAt(f.lat, f.lon, 4);
    const raw = makePicker(borders, v, vp, { ...opts, coastPx: 0 });
    const pick = makePicker(borders, v, vp, opts);
    const p = toScreen("KOR", v);
    // 서울에서 동쪽으로 걸어 처음 바다가 되는 px (자석 없이)
    let e = 0;
    while (e < 200 && raw({ x: p.x + e, y: p.y }).kind === "country") e++;
    expect(e).toBeGreaterThan(0);
    expect(e).toBeLessThan(200);
    const near = { x: p.x + e + 8, y: p.y };
    expect(raw(near)).toEqual({ kind: "ocean" });
    expect(pick(near)).toEqual({ kind: "country", code: "KOR" });
    // 동해 한가운데: 가장 가까운 육지가 30px 넘게 떨어져 있다
    expect(pick({ x: p.x + 150, y: p.y })).toEqual({ kind: "ocean" });
  });

  it("Greenland -> territory GRL", () => {
    expect(makePicker(borders, viewAt(72, -40), vp, opts)(center)).toEqual({ kind: "territory", code: "GRL" });
  });

  it("Monaco within 20px at zoom 1 -> MCO", () => {
    const v = viewAt(focus("MCO").lat, focus("MCO").lon);
    const p = toScreen("MCO", v);
    expect(makePicker(borders, v, vp, opts)({ x: p.x + 10, y: p.y })).toEqual({ kind: "country", code: "MCO" });
  });

  it("small country on back side ignored", () => {
    const f = focus("MCO");
    const v = viewAt(-f.lat, f.lon + 180);
    const hit = makePicker(borders, v, vp, opts)(center);
    expect(hit).not.toEqual({ kind: "country", code: "MCO" });
  });

  it("small-country radius no longer applies when zoomed in enough", () => {
    const rpp8 = radPerPx(8, vp.height, opts);
    // 데이터에서 고른다: 작은 나라(smallDeg 미만)지만 배율 8 에서 화면 반지름이 minPickPx×1.5 보다 큰 나라 (룩셈부르크는 해당 없음)
    const qualified = COUNTRIES.map((c) => c.code).filter((code) => {
      const f = borders.byCode.get(code);
      return !!f && f.angularRadiusDeg < smallDeg && rad(f.angularRadiusDeg) / rpp8 > minPickPx * 1.5;
    });
    expect(qualified.length).toBeGreaterThan(0);
    // 대표점에서 minPickPx 안인데 배율 8 에서 그 나라 다각형 밖인 점(바다·이웃)을 찾는다. 배율 1 에서 같은 상대 위치는 그 나라가 되어야 한다.
    let found: { code: string; dx: number; dy: number } | null = null;
    for (const code of ["LUX", ...qualified]) {
      if (!qualified.includes(code)) continue;
      const f = focus(code);
      const v8 = viewAt(f.lat, f.lon, 8);
      const v1 = viewAt(f.lat, f.lon, 1);
      const pick8 = makePicker(borders, v8, vp, opts);
      const pick1 = makePicker(borders, v1, vp, opts);
      const p8 = toScreen(code, v8);
      const p1 = toScreen(code, v1);
      for (const r of [18, 19, 16, 14]) {
        for (let a = 0; a < 360; a += 15) {
          const dx = r * Math.cos(rad(a));
          const dy = r * Math.sin(rad(a));
          const h8 = pick8({ x: p8.x + dx, y: p8.y + dy });
          const h1 = pick1({ x: p1.x + dx, y: p1.y + dy });
          const notIt = !(h8.kind === "country" && h8.code === code);
          if (notIt && h1.kind === "country" && h1.code === code) found = { code, dx, dy };
          if (found) break;
        }
        if (found) break;
      }
      if (found) break;
    }
    expect(found).not.toBeNull();
  });

  it("with the card open (offsetX −0.1) picks match across viewport sizes", () => {
    const f = focus("FRA");
    const v: GlobeView = { ...viewAt(f.lat, f.lon, 4), offsetX: o.selectOffsetX };
    for (const size of [vp, { width: 640, height: 400 }, { width: 1920, height: 900 }]) {
      const pickAt = makePicker(borders, v, size, opts);
      const fra = toScreen("FRA", v, size);
      expect(fra.x).toBeCloseTo(size.width * (0.5 + o.selectOffsetX), 6);
      expect(pickAt(fra)).toEqual({ kind: "country", code: "FRA" });
      // 이웃 나라의 대표점도 그 화면 위치에서 그 나라로 골라진다
      expect(pickAt(toScreen("ESP", v, size))).toEqual({ kind: "country", code: "ESP" });
      expect(pickAt(toScreen("DEU", v, size))).toEqual({ kind: "country", code: "DEU" });
    }
  });

  it("picker follows viewport size", () => {
    const small = { width: 640, height: 400 };
    const f = focus("FRA");
    const v = viewAt(f.lat, f.lon, 4);
    const q = { x: 320, y: 200 };
    expect(makePicker(borders, v, small, opts)(q)).toEqual({ kind: "country", code: "FRA" });
    // 1280x800 에서 같은 좌표(320,200)는 원판 바깥쪽 위 모서리 근처라 프랑스가 아니다
    expect(makePicker(borders, v, vp, opts)(q)).not.toEqual({ kind: "country", code: "FRA" });
  });
});
