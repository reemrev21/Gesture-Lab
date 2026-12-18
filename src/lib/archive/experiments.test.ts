import { describe, expect, it } from "vitest";
import { EXPERIMENTS_EN } from "./experiments.en";
import { experiments, getExperiment } from "./experiments";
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

describe("영어 문구", () => {
  it("모든 실험에 영어 제목·요약이 있고, 한국어와 같은 칸을 채운다", () => {
    for (const e of experiments) {
      const en = EXPERIMENTS_EN[e.slug];
      expect(en, e.slug).toBeDefined();
      expect(en.title.trim(), e.slug).not.toBe("");
      expect(en.summary.trim(), e.slug).not.toBe("");
      expect(en.howTo?.length, `${e.slug} howTo`).toBe(e.howTo?.length);
      expect(en.wip === undefined, `${e.slug} wip`).toBe(e.wip === undefined);
      expect(/[가-힣]/.test(JSON.stringify(en)), `${e.slug} 에 한글이 남았다`).toBe(false);
    }
  });

  it("목록에 없는 slug 의 영어 문구가 없다", () => {
    const slugs = new Set(experiments.map((e) => e.slug));
    expect(Object.keys(EXPERIMENTS_EN).filter((s) => !slugs.has(s))).toEqual([]);
  });

  it("getExperiment 는 언어에 맞는 문구를 준다", () => {
    expect(getExperiment("air-draw", "en")?.title).toBe("Air Draw");
    expect(getExperiment("air-draw", "ko")?.title).toBe("허공 그림판");
    expect(getExperiment("air-draw", "en")?.glyph).toEqual(getExperiment("air-draw", "ko")?.glyph);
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
