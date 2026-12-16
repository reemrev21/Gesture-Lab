import { describe, expect, it } from "vitest";
import { DEFAULT_LOOK, LOOKS, readLook, writeLook } from "./look";

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("그래픽 단계 저장", () => {
  it("세 단계가 가벼운 것부터 차례로 있다", () => {
    expect(LOOKS.map((l) => l.look)).toEqual(["basic", "model", "real"]);
  });

  it("이름·설명이 두 언어로 있고 영어에는 한글이 없다", () => {
    for (const l of LOOKS) {
      for (const text of [l.label, l.blurb]) {
        expect(text.ko).not.toBe("");
        expect(text.en).not.toBe("");
        expect(text.en).not.toMatch(/[가-힣]/);
      }
    }
  });

  it("저장된 것이 없으면 기본 단계", () => {
    expect(readLook(memory())).toBe(DEFAULT_LOOK);
  });

  it("쓴 것을 다시 읽는다", () => {
    const store = memory();
    writeLook("real", store);
    expect(readLook(store)).toBe("real");
  });

  it("모르는 값이 저장돼 있으면 기본 단계", () => {
    expect(readLook(memory({ "gesture-lab:runner:look": "ultra" }))).toBe(DEFAULT_LOOK);
  });

  it("저장소가 던져도 기본 단계로 계속 간다", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readLook(broken)).toBe(DEFAULT_LOOK);
    expect(() => writeLook("basic", broken)).not.toThrow();
  });
});
