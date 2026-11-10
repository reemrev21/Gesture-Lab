import { describe, expect, it } from "vitest";
import { formatPopulation, religionLabel, territoryLabel } from "./format";

describe("format", () => {
  it("population in 만 units", () => {
    expect(formatPopulation(68_400_000)).toBe("약 6,840만 명");
    expect(formatPopulation(51_700_000)).toBe("약 5,170만 명");
  });

  it("population over 1억", () => {
    expect(formatPopulation(1_450_000_000)).toBe("약 14억 5,000만 명");
    expect(formatPopulation(1_000_000_000)).toBe("약 10억 명");
  });

  it("small populations", () => {
    expect(formatPopulation(12_345)).toBe("약 1만 명");
    expect(formatPopulation(764)).toBe("약 800명");
    expect(formatPopulation(9_990)).toBe("약 1만 명");
  });

  it("religion label", () => {
    expect(religionLabel(null)).toBe("국교 없음");
    expect(religionLabel("가톨릭")).toBe("가톨릭");
  });

  it("territory label", () => {
    expect(territoryLabel({ code: "GRL", name: "그린란드", sovereign: "덴마크" })).toBe("그린란드 (덴마크령)");
    expect(territoryLabel({ code: "ATA", name: "남극", sovereign: null })).toBe("남극");
    expect(territoryLabel({ code: "PYF", name: "프랑스령 폴리네시아", sovereign: "프랑스" })).toBe("프랑스령 폴리네시아");
  });
});
