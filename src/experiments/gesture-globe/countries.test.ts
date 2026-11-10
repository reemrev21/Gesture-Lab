import { describe, expect, it } from "vitest";
import { featureAt } from "./borders";
import { loadBordersFromDisk } from "./borders.node";
import {
  COUNTRIES,
  POPULATION_YEAR,
  TERRITORIES,
  countryByCode,
  countryIndex,
  focusOf,
  territoryByCode,
  type LatLon,
} from "./countries";

const b = loadBordersFromDisk();

function inRange(p: LatLon): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

describe("countries", () => {
  it("197 unique codes incl. VAT PSX TWN KOS", () => {
    expect(COUNTRIES).toHaveLength(197);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(197);
    for (const code of ["VAT", "PSX", "TWN", "KOS"]) expect(countryByCode(code)).toBeDefined();
    expect(POPULATION_YEAR).toBe(2024);
  });

  it("every border code is a country or a territory", () => {
    const missing = b.features.map((f) => f.code).filter((code) => !countryByCode(code) && !territoryByCode(code));
    expect(missing).toEqual([]);
    expect(territoryByCode("ATA")).toEqual({ code: "ATA", name: "남극", sovereign: null });
  });

  it("no code is both", () => {
    const both = TERRITORIES.filter((t) => countryByCode(t.code));
    expect(both).toEqual([]);
    expect(new Set(TERRITORIES.map((t) => t.code)).size).toBe(TERRITORIES.length);
    // 영토는 모두 국경 데이터에 있는 코드다
    expect(TERRITORIES.filter((t) => !b.byCode.has(t.code))).toEqual([]);
    for (const t of TERRITORIES) expect(t.name.trim()).not.toBe("");
  });

  it("fields filled", () => {
    for (const c of COUNTRIES) {
      expect(c.code, c.code).toMatch(/^[A-Z]{3}$/);
      expect(c.name.trim(), c.code).not.toBe("");
      expect(c.capital.trim(), c.code).not.toBe("");
      expect(c.landmark.name.trim(), c.code).not.toBe("");
      expect(Number.isInteger(c.population) && c.population > 0, c.code).toBe(true);
      expect(c.religion === null || c.religion.trim() !== "", c.code).toBe(true);
      expect(inRange(c.capitalAt), c.code).toBe(true);
      expect(inRange(c.landmark), c.code).toBe(true);
      if (c.focus) expect(inRange(c.focus), c.code).toBe(true);
    }
  });

  it("points inside own country", () => {
    const wrong: string[] = [];
    const noPolygon: string[] = [];
    for (const c of COUNTRIES) {
      if (!b.byCode.has(c.code)) {
        noPolygon.push(c.code);
        continue;
      }
      const pts: [string, LatLon][] = [
        ["capital", c.capitalAt],
        ["landmark", c.landmark],
      ];
      if (c.focus) pts.push(["focus", c.focus]);
      for (const [what, p] of pts) {
        const got = featureAt(b, p.lat, p.lon);
        if (got !== c.code) wrong.push(`${c.code} ${what} (${p.lat}, ${p.lon}) → ${got}`);
      }
    }
    expect(wrong).toEqual([]);
    // 브리프 허용치는 15곳이지만 지금 데이터는 197곳 모두 다각형이 있다. 0곳으로 고정해 회귀를 잡는다.
    expect(noPolygon).toEqual([]);
  });

  it("index and focus", () => {
    expect(countryIndex(COUNTRIES[0].code)).toBe(0);
    expect(countryIndex("KOR")).toBe(COUNTRIES.findIndex((c) => c.code === "KOR"));
    expect(countryIndex("GRL")).toBe(-1);
    expect(countryByCode("GRL")).toBeUndefined();
    const kor = countryByCode("KOR")!;
    expect(focusOf(kor)).toEqual(kor.focus ?? kor.capitalAt);
  });

  it("spot checks", () => {
    const fra = countryByCode("FRA")!;
    expect([fra.name, fra.capital, fra.religion, fra.landmark.name]).toEqual(["프랑스", "파리", null, "에펠탑"]);
    const kor = countryByCode("KOR")!;
    expect([kor.name, kor.capital, kor.religion]).toEqual(["대한민국", "서울", null]);
    expect(countryByCode("SAU")!.religion).toBe("이슬람교");
    expect(countryByCode("VAT")!.religion).toBe("가톨릭");
  });
});
