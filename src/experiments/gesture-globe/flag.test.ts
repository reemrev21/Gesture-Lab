import { describe, expect, it } from "vitest";
import { COUNTRIES, TERRITORIES } from "./countries";
import { flagEmoji, iso2Of } from "./flag";

describe("flag", () => {
  it("every country has a unique alpha-2 code", () => {
    const missing = COUNTRIES.filter((c) => !iso2Of(c.code)).map((c) => c.code);
    expect(missing).toEqual([]);
    const codes = COUNTRIES.map((c) => iso2Of(c.code));
    for (const a2 of codes) expect(a2).toMatch(/^[A-Z]{2}$/);
    expect(new Set(codes).size).toBe(COUNTRIES.length);
  });

  it("territories have no flag", () => {
    for (const t of TERRITORIES) expect(flagEmoji(t.code), t.code).toBeNull();
  });

  it("builds regional indicator pairs", () => {
    expect(flagEmoji("KOR")).toBe("🇰🇷");
    expect(flagEmoji("KOS")).toBe("🇽🇰");
    expect(flagEmoji("SDS")).toBe("🇸🇸");
    expect(flagEmoji("PSX")).toBe("🇵🇸");
    expect(flagEmoji("XXX")).toBeNull();
  });
});
