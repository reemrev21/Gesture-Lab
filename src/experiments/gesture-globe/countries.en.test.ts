import { describe, expect, it } from "vitest";
import {
  COUNTRIES,
  TERRITORIES,
  countryByCode,
  localizeCountry,
  localizeTerritory,
  territoryByCode,
} from "./countries";
import { COUNTRIES_EN, TERRITORIES_EN } from "./countries.en";
import { territoryLabel } from "./format";

const HANGUL = /[가-힣]/;

describe("countries.en", () => {
  it("every country has a complete English entry, and no extras", () => {
    const codes = COUNTRIES.map((c) => c.code).sort();
    expect(Object.keys(COUNTRIES_EN).sort()).toEqual(codes);
    for (const c of COUNTRIES) {
      const en = COUNTRIES_EN[c.code];
      for (const s of [en.name, en.capital, en.landmark]) {
        expect(s.trim(), c.code).not.toBe("");
        expect(s, c.code).not.toMatch(HANGUL);
      }
      // 국교 여부는 한국어와 같아야 한다 (글자만 바꾼다)
      expect(en.religion === null, c.code).toBe(c.religion === null);
      if (en.religion !== null) {
        expect(en.religion.trim(), c.code).not.toBe("");
        expect(en.religion, c.code).not.toMatch(HANGUL);
      }
    }
  });

  it("every territory has an English entry, and no extras", () => {
    expect(Object.keys(TERRITORIES_EN).sort()).toEqual(TERRITORIES.map((t) => t.code).sort());
    for (const t of TERRITORIES) {
      const en = TERRITORIES_EN[t.code];
      expect(en.name.trim(), t.code).not.toBe("");
      expect(en.name, t.code).not.toMatch(HANGUL);
      // 한국어에서 이름만 보이는 곳(분쟁·남극 등)은 영어에서도 귀속을 붙이지 않는다
      if (t.sovereign === null) expect(en.sovereign, t.code).toBeNull();
      if (en.sovereign !== null) expect(en.sovereign, t.code).not.toMatch(HANGUL);
    }
  });

  it("English names are unique", () => {
    const names = [...Object.values(COUNTRIES_EN), ...Object.values(TERRITORIES_EN)].map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("localizeCountry swaps text only", () => {
    const kor = countryByCode("KOR")!;
    expect(localizeCountry(kor, "ko")).toBe(kor);
    const en = localizeCountry(kor, "en");
    expect([en.name, en.capital, en.religion, en.landmark.name]).toEqual([
      "South Korea",
      "Seoul",
      null,
      "Gyeongbokgung Palace",
    ]);
    expect(en.population).toBe(kor.population);
    expect(en.capitalAt).toEqual(kor.capitalAt);
    expect([en.landmark.lat, en.landmark.lon]).toEqual([kor.landmark.lat, kor.landmark.lon]);
    expect(kor.name).toBe("대한민국");
    expect(localizeCountry(countryByCode("VAT")!, "en").religion).toBe("Catholicism");
    expect(localizeCountry(countryByCode("CIV")!, "en").name).toBe("Côte d'Ivoire");
  });

  it("localizeTerritory + label", () => {
    const grl = territoryByCode("GRL")!;
    expect(localizeTerritory(grl, "ko")).toBe(grl);
    expect(territoryLabel(localizeTerritory(grl, "en"), "en")).toBe("Greenland (Denmark)");
    expect(territoryLabel(localizeTerritory(territoryByCode("PYF")!, "en"), "en")).toBe("French Polynesia");
    expect(territoryLabel(localizeTerritory(territoryByCode("ATA")!, "en"), "en")).toBe("Antarctica");
  });
});
