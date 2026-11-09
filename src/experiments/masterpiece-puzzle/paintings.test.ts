import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PAINTING_CREDIT, PAINTINGS, pickPainting, type Painting } from "./paintings";

describe("PAINTINGS", () => {
  it("목록은 10장 이상이고 id 가 겹치지 않는다", () => {
    expect(PAINTINGS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(PAINTINGS.map((p) => p.id)).size).toBe(PAINTINGS.length);
  });

  it("모든 항목의 파일이 public 에 있고 500KB 이하다", () => {
    for (const p of PAINTINGS) {
      expect(p.src).toBe(`/puzzle/paintings/${p.id}.jpg`);
      const stat = fs.statSync(path.join("public", p.src));
      expect(stat.size).toBeLessThanOrEqual(500 * 1024);
    }
  });

  it("모든 항목은 공용 파일 페이지 URL 과 라이선스 표기가 있다", () => {
    for (const p of PAINTINGS) {
      expect(p.commonsUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(p.license).not.toBe("");
      expect(p.title).not.toBe("");
      expect(p.artist).not.toBe("");
    }
  });

  it("출처 문구", () => {
    expect(PAINTING_CREDIT).toBe("이미지: Wikimedia Commons, 퍼블릭 도메인");
  });
});

describe("pickPainting", () => {
  it("직전 그림은 다시 뽑지 않는다", () => {
    for (const last of PAINTINGS) {
      for (const r of [0, 0.5, 0.999]) {
        expect(pickPainting(PAINTINGS, last.id, () => r).id).not.toBe(last.id);
      }
    }
  });

  it("직전 그림이 없으면 rng 대로 고른다", () => {
    expect(pickPainting(PAINTINGS, null, () => 0).id).toBe(PAINTINGS[0].id);
    expect(pickPainting(PAINTINGS, null, () => 0.999).id).toBe(PAINTINGS[PAINTINGS.length - 1].id);
  });

  it("목록이 한 장이면 그 한 장을 돌려준다", () => {
    const one: Painting[] = [PAINTINGS[0]];
    expect(pickPainting(one, PAINTINGS[0].id, () => 0.7)).toBe(PAINTINGS[0]);
  });
});
