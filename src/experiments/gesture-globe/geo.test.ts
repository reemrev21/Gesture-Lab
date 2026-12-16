import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import {
  cameraDistance,
  deg,
  fitZoom,
  latLonToScreen,
  latLonToUnit,
  radPerPx,
  rad,
  screenToLatLon,
  screenXToYaw,
  unitToLatLon,
  type GlobeView,
} from "./geo";

const o = config.globe.orbit;
const lens = { fovDeg: o.fovDeg, fill: o.fill };
const vp = { width: 1000, height: 800 };

describe("geo", () => {
  it("unit roundtrip incl. ±180", () => {
    for (const [la, lo] of [[0, 0], [37.5, 127], [-33, 151], [10, 179.9], [10, -179.9]]) {
      const u = latLonToUnit(rad(la), rad(lo));
      const r = unitToLatLon(u);
      expect(Math.abs(r.lat - rad(la))).toBeLessThan(1e-9);
      expect(Math.abs(Math.sin(r.lon - rad(lo)))).toBeLessThan(1e-9);
    }
  });

  it("screen center maps to view center (offsetX 0)", () => {
    const view: GlobeView = { lat: rad(20), lon: rad(100), zoom: 2, offsetX: 0 };
    const ll = screenToLatLon({ x: vp.width / 2, y: vp.height / 2 }, view, vp, lens)!;
    expect(ll.lat).toBeCloseTo(view.lat, 9);
    expect(ll.lon).toBeCloseTo(view.lon, 9);
  });

  it("view point is the sphere point facing +z; globe shifts left with offsetX −0.1", () => {
    const view: GlobeView = { lat: rad(20), lon: rad(100), zoom: 2, offsetX: -0.1 };
    // 지구 중심 픽셀: 원판 안이다.
    const centerPx = { x: vp.width / 2 + view.offsetX * vp.width, y: vp.height / 2 };
    expect(screenToLatLon(centerPx, view, vp, lens)).not.toBeNull();
    const s = latLonToScreen(view.lat, view.lon, view, vp, lens);
    expect(s.front).toBe(true);
    expect(s.p.x).toBeLessThan(vp.width / 2);
    const back = screenToLatLon(s.p, view, vp, lens)!;
    expect(back.lat).toBeCloseTo(view.lat, 9);
    expect(back.lon).toBeCloseTo(view.lon, 9);
  });

  it("offsetX lands the front point at W·(0.5 + offsetX) at every zoom", () => {
    for (const size of [vp, { width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
      for (const zoom of [1, 4, 8]) {
        const view: GlobeView = { lat: rad(46.8), lon: rad(8.2), zoom, offsetX: -0.1 };
        const s = latLonToScreen(view.lat, view.lon, view, size, lens);
        expect(s.front).toBe(true);
        expect(Math.abs(s.p.x - size.width * 0.4)).toBeLessThan(1);
        expect(Math.abs(s.p.y - size.height / 2)).toBeLessThan(1);
      }
    }
  });

  it("screen ↔ latlon roundtrip", () => {
    const view: GlobeView = { lat: rad(25), lon: rad(-60), zoom: 2, offsetX: -0.1 };
    const c = latLonToScreen(view.lat, view.lon, view, vp, lens).p;
    for (const [dx, dy] of [[0, 0], [60, -40], [-100, 90], [150, 20], [-30, -140]]) {
      const p = { x: c.x + dx, y: c.y + dy };
      const ll = screenToLatLon(p, view, vp, lens)!;
      expect(ll).not.toBeNull();
      const q = latLonToScreen(ll.lat, ll.lon, view, vp, lens).p;
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeLessThan(0.5);
    }
  });

  it("outside disc → null, back-side point → front false", () => {
    const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
    expect(screenToLatLon({ x: 5, y: 5 }, view, vp, lens)).toBeNull();
    expect(latLonToScreen(0, Math.PI, view, vp, lens).front).toBe(false);
  });

  it("zoom 1 disc diameter ≈ 70% of height", () => {
    const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
    const r = 0.7 * vp.height / 2;
    const cx = vp.width / 2, cy = vp.height / 2;
    expect(screenToLatLon({ x: cx + r * 0.97, y: cy }, view, vp, lens)).not.toBeNull();
    expect(screenToLatLon({ x: cx + r * 1.03, y: cy }, view, vp, lens)).toBeNull();
    expect(screenToLatLon({ x: cx, y: cy - r * 0.97 }, view, vp, lens)).not.toBeNull();
    expect(screenToLatLon({ x: cx, y: cy - r * 1.03 }, view, vp, lens)).toBeNull();
  });

  it("radPerPx at zoom 8 = (d8−1)/(d1−1) of zoom 1", () => {
    const d1 = cameraDistance(1, lens);
    const d8 = cameraDistance(8, lens);
    expect(radPerPx(8, 800, lens) / radPerPx(1, 800, lens)).toBeCloseTo((d8 - 1) / (d1 - 1), 12);
    expect(d8 - 1).toBeCloseTo((d1 - 1) / 8, 12);
  });

  it("fitZoom", () => {
    const f = { ...lens, fitFill: o.fitFill, minZoom: o.minZoom, maxZoom: o.maxZoom };
    expect(fitZoom(40, 800, f)).toBe(1);
    expect(fitZoom(0.3, 800, f)).toBe(8);
    const fr = fitZoom(5, 800, f);
    expect(fr).toBeGreaterThan(1);
    expect(fr).toBeLessThan(8);
  });

  it("deg/rad", () => {
    expect(deg(rad(33))).toBeCloseTo(33, 12);
  });
});

describe("screenXToYaw: perspective trackball with a gain clamp", () => {
  const g = { ...lens, yawGainMax: o.yawGainMax };
  const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
  const cx = vp.width / 2;
  const rpp = radPerPx(1, vp.height, lens);

  it("is 0 at the globe centre and odd-symmetric", () => {
    expect(screenXToYaw(cx, view, vp, g)).toBe(0);
    expect(screenXToYaw(cx + 100, view, vp, g)).toBeCloseTo(-screenXToYaw(cx - 100, view, vp, g), 12);
  });

  it("matches radPerPx near the centre", () => {
    const d = screenXToYaw(cx + 1, view, vp, g) - screenXToYaw(cx, view, vp, g);
    expect(d / rpp).toBeCloseTo(1, 3);
  });

  it("centre → limb (0.35·H) is about 56°, where the linear mapping gives 43°", () => {
    const psi = screenXToYaw(cx + 0.35 * vp.height, view, vp, g);
    expect(deg(psi)).toBeGreaterThan(54);
    expect(deg(psi)).toBeLessThan(58);
    expect(deg(0.35 * vp.height * rpp)).toBeCloseTo(43, 0);
  });

  it("beyond the clamp it is linear at yawGainMax·radPerPx", () => {
    const slope = (screenXToYaw(cx + 270, view, vp, g) - screenXToYaw(cx + 250, view, vp, g)) / 20;
    expect(slope).toBeCloseTo(o.yawGainMax * rpp, 9);
  });

  it("is continuous and monotonic across the clamp, never steeper than the clamp", () => {
    let prev = 0;
    for (let x = 1; x <= 500; x++) {
      const v = screenXToYaw(cx + x, view, vp, g);
      expect(v).toBeGreaterThan(prev);
      expect(v - prev).toBeLessThanOrEqual(o.yawGainMax * rpp * 1.001);
      prev = v;
    }
  });

  it("follows the globe centre when offsetX shifts it", () => {
    const shifted = { ...view, offsetX: -0.1 };
    expect(screenXToYaw(vp.width * 0.4, shifted, vp, g)).toBeCloseTo(0, 12);
    expect(screenXToYaw(vp.width * 0.4 + 50, shifted, vp, g)).toBeCloseTo(screenXToYaw(cx + 50, view, vp, g), 12);
  });

  it("at zoom 8 the whole screen stays inside the clamp: the edge gain is above 1 but below yawGainMax", () => {
    const v8 = { ...view, zoom: 8 };
    const linear = 500 * radPerPx(8, vp.height, lens);
    const edge = screenXToYaw(vp.width, v8, vp, g);
    expect(edge).toBeGreaterThan(linear * 1.03);
    expect(edge).toBeLessThan(linear * o.yawGainMax);
  });
});
