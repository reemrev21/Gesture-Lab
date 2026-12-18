import { describe, expect, it } from "vitest";
import { formatPopulation, religionLabel, territoryLabel } from "./format";

describe("format", () => {
  it("population in 만 units", () => {
    expect(formatPopulation(68_400_000, "ko")).toBe("약 6,840만 명");
    expect(formatPopulation(51_700_000, "ko")).toBe("약 5,170만 명");
  });

  it("population over 1억", () => {
    expect(formatPopulation(1_450_000_000, "ko")).toBe("약 14억 5,000만 명");
    expect(formatPopulation(1_000_000_000, "ko")).toBe("약 10억 명");
  });

  it("small populations", () => {
    expect(formatPopulation(12_345, "ko")).toBe("약 1만 명");
    expect(formatPopulation(764, "ko")).toBe("약 800명");
    expect(formatPopulation(9_990, "ko")).toBe("약 1만 명");
  });

  it("religion label", () => {
    expect(religionLabel(null, "ko")).toBe("국교 없음");
    expect(religionLabel("가톨릭", "ko")).toBe("가톨릭");
  });

  it("territory label", () => {
    expect(territoryLabel({ code: "GRL", name: "그린란드", sovereign: "덴마크" }, "ko")).toBe("그린란드 (덴마크령)");
    expect(territoryLabel({ code: "ATA", name: "남극", sovereign: null }, "ko")).toBe("남극");
    expect(territoryLabel({ code: "PYF", name: "프랑스령 폴리네시아", sovereign: "프랑스" }, "ko")).toBe("프랑스령 폴리네시아");
  });

  it("population in English", () => {
    expect(formatPopulation(51_700_000, "en")).toBe("about 51.7 million");
    expect(formatPopulation(68_400_000, "en")).toBe("about 68.4 million");
    expect(formatPopulation(345_427_000, "en")).toBe("about 345 million");
    expect(formatPopulation(2_792_000, "en")).toBe("about 2.79 million");
    expect(formatPopulation(1_000_000, "en")).toBe("about 1 million");
    expect(formatPopulation(1_450_935_000, "en")).toBe("about 1.45 billion");
    expect(formatPopulation(1_000_000_000, "en")).toBe("about 1 billion");
    expect(formatPopulation(999_700_000, "en")).toBe("about 1 billion");
    expect(formatPopulation(999_960, "en")).toBe("about 1 million");
  });

  it("small populations in English", () => {
    expect(formatPopulation(81_900, "en")).toBe("about 81,900");
    expect(formatPopulation(12_345, "en")).toBe("about 12,300");
    expect(formatPopulation(496, "en")).toBe("about 500");
    expect(formatPopulation(40, "en")).toBe("about 40");
  });

  it("religion and territory labels in English", () => {
    expect(religionLabel(null, "en")).toBe("None");
    expect(religionLabel("Islam", "en")).toBe("Islam");
    expect(territoryLabel({ code: "GRL", name: "Greenland", sovereign: "Denmark" }, "en")).toBe("Greenland (Denmark)");
    expect(territoryLabel({ code: "ATA", name: "Antarctica", sovereign: null }, "en")).toBe("Antarctica");
  });
});
