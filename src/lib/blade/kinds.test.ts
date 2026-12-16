import { describe, expect, it } from "vitest";
import { KINDS } from "./kinds";

describe("KINDS 이름", () => {
  it("모든 종류에 한국어·영어 이름이 있고 영어에는 한글이 없다", () => {
    for (const spec of Object.values(KINDS)) {
      expect(spec.label.ko).not.toBe("");
      expect(spec.label.en).toMatch(/^[a-z]+$/);
    }
  });
});
