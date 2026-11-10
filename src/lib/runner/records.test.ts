import { describe, expect, it } from "vitest";
import { markTutorialDone, readBest, tutorialDone, writeBest } from "./records";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

const broken = {
  getItem(): string | null {
    throw new Error("blocked");
  },
  setItem(): void {
    throw new Error("blocked");
  },
};

describe("기록 저장", () => {
  it("없으면 null, 쓰면 읽힌다, 방식별로 따로", () => {
    const storage = fakeStorage();
    expect(readBest("runner30", storage)).toBeNull();
    expect(writeBest("runner30", 12850, storage)).toBe(true);
    expect(readBest("runner30", storage)).toBe(12850);
    expect(readBest("runnerEndless", storage)).toBeNull();
    expect(storage.map.get("gesture-lab:runner:best:runner30")).toBe("12850");
    writeBest("runnerEndless", 2450, storage);
    expect(readBest("runnerEndless", storage)).toBe(2450);
    expect(readBest("runner30", storage)).toBe(12850);
  });

  it("writeBest 는 더 클 때만 갱신하고 true, 같거나 작으면 false", () => {
    const storage = fakeStorage();
    expect(writeBest("runner30", 500, storage)).toBe(true);
    expect(writeBest("runner30", 500, storage)).toBe(false);
    expect(writeBest("runner30", 499, storage)).toBe(false);
    expect(readBest("runner30", storage)).toBe(500);
    expect(writeBest("runner30", 501, storage)).toBe(true);
    expect(readBest("runner30", storage)).toBe(501);
  });

  it("0 이하나 정수가 아닌 값은 쓰지 않는다", () => {
    const storage = fakeStorage();
    expect(writeBest("runner30", 0, storage)).toBe(false);
    expect(writeBest("runner30", -3, storage)).toBe(false);
    expect(writeBest("runner30", Number.NaN, storage)).toBe(false);
    expect(readBest("runner30", storage)).toBeNull();
  });

  it('깨진 값 "abc"·"-5"·"1.5e3x" 은 null', () => {
    for (const raw of ["abc", "-5", "1.5e3x", "", "0", "12.5", "Infinity"]) {
      const storage = fakeStorage({ "gesture-lab:runner:best:runner30": raw });
      expect(readBest("runner30", storage), raw).toBeNull();
      // 깨진 값 위에는 새 기록을 쓸 수 있다
      expect(writeBest("runner30", 10, storage), raw).toBe(true);
      expect(readBest("runner30", storage), raw).toBe(10);
    }
  });

  it("getItem·setItem 이 던져도 예외 없이 null / false", () => {
    expect(readBest("runner30", broken)).toBeNull();
    expect(writeBest("runner30", 100, broken)).toBe(false);
    expect(tutorialDone(broken)).toBe(false);
    expect(() => markTutorialDone(broken)).not.toThrow();
  });

  it("tutorialDone 은 markTutorialDone 뒤에만 true", () => {
    const storage = fakeStorage();
    expect(tutorialDone(storage)).toBe(false);
    markTutorialDone(storage);
    expect(tutorialDone(storage)).toBe(true);
    expect(storage.map.has("gesture-lab:runner:tutorial")).toBe(true);
  });

  it("storage 를 생략해도(localStorage 없음) 예외가 없다", () => {
    expect(readBest("runner30")).toBeNull();
    expect(writeBest("runner30", 5)).toBe(false);
    expect(tutorialDone()).toBe(false);
  });
});
