import { describe, expect, it } from "vitest";
import { defineText, languageAlternates, localeFromPath, localePath, stripLocale } from "./index";

describe("localePath", () => {
  it("한국어는 /ko 아래다", () => {
    expect(localePath("ko", "/")).toBe("/ko");
    expect(localePath("ko", "/lab/air-draw")).toBe("/ko/lab/air-draw");
  });

  it("영어는 /en 아래다", () => {
    expect(localePath("en", "/")).toBe("/en");
    expect(localePath("en", "/lab/air-draw")).toBe("/en/lab/air-draw");
  });
});

describe("stripLocale·localeFromPath", () => {
  it.each([
    ["/ko", "/", "ko"],
    ["/ko/lab/air-draw", "/lab/air-draw", "ko"],
    ["/en", "/", "en"],
    ["/en/lab/air-draw", "/lab/air-draw", "en"],
    ["/", "/", null],
    ["/lab/air-draw", "/lab/air-draw", null],
    ["/english", "/english", null],
  ] as const)("%s → %s (%s)", (path, base, locale) => {
    expect(stripLocale(path)).toBe(base);
    expect(localeFromPath(path)).toBe(locale);
  });
});

describe("languageAlternates", () => {
  it("언어별 주소를 주고, x-default 는 영어다", () => {
    expect(languageAlternates("/lab/x", "ko")).toEqual({
      canonical: "/ko/lab/x",
      languages: { ko: "/ko/lab/x", en: "/en/lab/x", "x-default": "/en/lab/x" },
    });
  });
});

describe("defineText", () => {
  it("언어별 묶음을 그대로 돌려준다", () => {
    const text = defineText({ ko: { n: (k: number) => `${k}개` }, en: { n: (k: number) => `${k} items` } });
    expect(text.en.n(3)).toBe("3 items");
  });
});
