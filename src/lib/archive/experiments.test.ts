import { describe, expect, it } from "vitest";
import { experiments } from "./experiments";
import { HAND_CONNECTIONS, POSES } from "./poses";

describe("아카이브 목록", () => {
  it("slug 와 보관 번호가 겹치지 않는다", () => {
    expect(new Set(experiments.map((e) => e.slug)).size).toBe(experiments.length);
    expect(new Set(experiments.map((e) => e.no)).size).toBe(experiments.length);
  });

  it("공개된 실험에는 해 보는 방법이 있다", () => {
    for (const e of experiments.filter((x) => x.status === "live")) {
      expect(e.howTo?.length, e.slug).toBeGreaterThan(0);
    }
  });
});

describe("손 포즈", () => {
  it("모든 포즈가 랜드마크 21개를 가진다", () => {
    for (const pose of Object.values(POSES)) expect(pose).toHaveLength(21);
  });

  it("연결선이 유효한 랜드마크만 가리킨다", () => {
    expect(HAND_CONNECTIONS).toHaveLength(21);
    for (const [a, b] of HAND_CONNECTIONS) {
      expect(a).toBeLessThan(21);
      expect(b).toBeLessThan(21);
    }
  });
});
