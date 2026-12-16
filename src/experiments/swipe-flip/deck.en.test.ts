import { describe, expect, it } from "vitest";
import { DECK, faceOf, localizeCard } from "./deck";
import { DECK_EN } from "./deck.en";

const HANGUL = /[가-힣]/;

describe("DECK_EN", () => {
  it("카드 id 가 겹치지 않고, 모든 카드에 영어가 있고 남는 id 가 없다", () => {
    expect(new Set(DECK.map((c) => c.id)).size).toBe(DECK.length);
    expect(Object.keys(DECK_EN).sort()).toEqual(DECK.map((c) => c.id).sort());
  });

  it("영어에 한글이 없고 빈 칸이 없다", () => {
    for (const en of Object.values(DECK_EN)) {
      for (const v of [en.title, en.back]) {
        expect(v).not.toBe("");
        expect(v).not.toMatch(HANGUL);
      }
    }
  });

  it("localizeCard 는 영어면 글자만 바꾸고 한국어면 그대로 둔다", () => {
    expect(localizeCard(DECK[0], "ko")).toBe(DECK[0]);
    const en = localizeCard(DECK[0], "en");
    expect(en.title).toBe("Open hand");
    expect(en.glyph).toBe(DECK[0].glyph);
    expect(en.refs).toBe(DECK[0].refs);
  });

  it("faceOf 영어", () => {
    expect(faceOf(0, "en")).toBe("Front");
    expect(faceOf(180, "en")).toBe("Back");
  });
});
