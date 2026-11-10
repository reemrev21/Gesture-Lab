import { describe, expect, it } from "vitest";
import { featureAt, parseBorders } from "./borders";
import { loadBordersFromDisk } from "./borders.node";

const b = loadBordersFromDisk();

describe("borders", () => {
  it("parse rejects wrong shape", () => {
    expect(() => parseBorders({ v: 2 })).toThrow();
    expect(() => parseBorders(null)).toThrow();
    expect(() => parseBorders({ v: 1, features: [{ code: "X", polys: [{ bbox: [0], rings: [] }] }] })).toThrow();
  });

  it("finds countries", () => {
    expect(featureAt(b, 48.86, 2.35)).toBe("FRA");
    expect(featureAt(b, 37.57, 126.98)).toBe("KOR");
    expect(featureAt(b, 30, -40)).toBeNull();
  });

  it("Fiji both sides of 180", () => {
    expect(featureAt(b, -17.8, 178.0)).toBe("FJI");
    expect(featureAt(b, -16.85, -179.95)).toBe("FJI");
  });

  it("Russia east of 180", () => {
    expect(featureAt(b, 66, -172)).toBe("RUS");
  });

  it("Antarctica", () => {
    expect(featureAt(b, -85, 0)).toBe("ATA");
  });

  it("hole respected", () => {
    expect(featureAt(b, -29.3, 27.5)).toBe("LSO");
  });

  it("merged", () => {
    expect(featureAt(b, 9.5, 44)).toBe("SOM");
    expect(featureAt(b, 35.3, 33.6)).toBe("CYP");
  });

  it("indexes by code with angular radius", () => {
    expect(b.byCode.get("KOS")).toBeDefined();
    expect(b.byCode.get("PSX")).toBeDefined();
    const r = (c: string) => b.byCode.get(c)!.angularRadiusDeg;
    expect(r("LUX")).toBeGreaterThan(0);
    expect(r("LUX")).toBeLessThan(1);
    expect(r("FRA")).toBeGreaterThan(3);
    expect(r("FRA")).toBeLessThan(8);
    expect(r("RUS")).toBeGreaterThan(20);
    expect(r("USA")).toBeGreaterThan(10);
    expect(r("USA")).toBeLessThan(35);
  });
});
