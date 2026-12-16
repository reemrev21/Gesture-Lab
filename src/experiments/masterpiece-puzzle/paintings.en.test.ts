import { describe, expect, it } from "vitest";
import { localizePainting, paintingCredit, PAINTINGS } from "./paintings";
import { PAINTING_CREDIT_EN, PAINTINGS_EN } from "./paintings.en";

const HANGUL = /[가-힣]/;

describe("PAINTINGS_EN", () => {
  it("모든 그림에 영어 정보가 있고 남는 id 가 없다", () => {
    expect(Object.keys(PAINTINGS_EN).sort()).toEqual(PAINTINGS.map((p) => p.id).sort());
  });

  it("영어에 한글이 없고 빈 칸이 없다", () => {
    for (const en of Object.values(PAINTINGS_EN)) {
      for (const v of [en.title, en.artist, en.year]) {
        expect(v).not.toBe("");
        expect(v).not.toMatch(HANGUL);
      }
    }
    expect(PAINTING_CREDIT_EN).not.toMatch(HANGUL);
  });

  it("localizePainting 은 영어면 제목·작가·연도만 바꾸고, 한국어면 그대로 둔다", () => {
    const p = PAINTINGS.find((x) => x.id === "great-wave")!;
    expect(localizePainting(p, "ko")).toBe(p);
    const en = localizePainting(p, "en");
    expect(en).toMatchObject({ title: "The Great Wave off Kanagawa", artist: "Katsushika Hokusai", year: "c. 1831" });
    expect(en.src).toBe(p.src);
    expect(en.originalTitle).toBe(p.originalTitle);
  });

  it("paintingCredit", () => {
    expect(paintingCredit("en")).toBe("Images: Wikimedia Commons, public domain");
    expect(paintingCredit("ko")).toBe("이미지: Wikimedia Commons, 퍼블릭 도메인");
  });
});
