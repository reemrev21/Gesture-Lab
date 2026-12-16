import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { experiments, KIND_LABEL, listExperiments } from "./archive/experiments";
import { firstSentence, handGlyphAspect, handGlyphSrc, ogFonts } from "./og";

describe("OG 글꼴", () => {
  const hahmlet = new Set(readFileSync(join(process.cwd(), "assets/og/hahmlet-chars.txt"), "utf8").trim());

  it("Hahmlet 부분 폰트에 모든 실험 제목(한국어·영어)의 글자가 있다 (없으면 scripts/build-og-fonts.py 를 다시 돌린다)", () => {
    const missing = new Set<string>();
    for (const e of [...experiments, ...listExperiments("en")]) for (const c of e.title) if (c.trim() && !hahmlet.has(c)) missing.add(c);
    expect([...missing].join("")).toBe("");
  });

  it("Hahmlet 부분 폰트에 사이트 이름과 분류 이름의 글자가 있다", () => {
    const text = "Gesture Lab" + Object.values(KIND_LABEL).join("");
    expect([...text].filter((c) => c.trim() && !hahmlet.has(c)).join("")).toBe("");
  });

  it("두 글꼴을 읽어 ImageResponse 옵션으로 돌려준다", async () => {
    const fonts = await ogFonts();
    expect(fonts.map((f) => f.name)).toEqual(["Hahmlet", "OG Sans"]);
    for (const f of fonts) expect(f.data.byteLength).toBeGreaterThan(10_000);
  });
});

describe("firstSentence", () => {
  it("영어 요약도 첫 문장만 남긴다", () => {
    expect(firstSentence("Smash the monitor. Force sets the damage.")).toBe("Smash the monitor.");
  });

  it("첫 문장만 남긴다", () => {
    expect(firstSentence("화면 속 모니터를 부숩니다. 타격력이 파손 정도가 됩니다.")).toBe("화면 속 모니터를 부숩니다.");
  });

  it("문장 부호가 없으면 그대로 둔다", () => {
    expect(firstSentence("한 문장뿐")).toBe("한 문장뿐");
  });

  it("숫자 속 마침표에서 자르지 않는다", () => {
    expect(firstSentence("1.5배 빨라집니다. 다음 문장.")).toBe("1.5배 빨라집니다.");
  });
});

describe("handGlyphSrc", () => {
  it("SVG data URI 를 만든다", () => {
    const src = handGlyphSrc({ pose: "open" });
    expect(src.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const svg = Buffer.from(src.split(",")[1], "base64").toString("utf8");
    expect(svg).toContain("<line");
    expect(svg).toContain('viewBox="0 0 100 125"');
  });

  it("두 손이면 가로가 두 배다", () => {
    const svg = Buffer.from(handGlyphSrc({ pose: "fist", pair: true }).split(",")[1], "base64").toString("utf8");
    expect(svg).toContain('viewBox="0 0 200 125"');
    expect(handGlyphAspect({ pose: "fist", pair: true })).toBeCloseTo(2 * handGlyphAspect({ pose: "fist" }));
  });
});
