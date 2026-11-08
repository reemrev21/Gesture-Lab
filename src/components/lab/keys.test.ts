import { describe, expect, it } from "vitest";
import { isTypingTarget } from "./keys";

/** DOM 이 없는 환경이라 요소의 겉모습만 흉내 낸다 */
const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;

describe("isTypingTarget", () => {
  it("input·textarea·select 에 포커스가 있으면 true", () => {
    expect(isTypingTarget(el("INPUT"))).toBe(true);
    expect(isTypingTarget(el("TEXTAREA"))).toBe(true);
    expect(isTypingTarget(el("SELECT"))).toBe(true);
  });

  it("contenteditable 요소도 true", () => {
    expect(isTypingTarget(el("DIV", true))).toBe(true);
  });

  it("버튼·일반 요소·null 은 false", () => {
    expect(isTypingTarget(el("BUTTON"))).toBe(false);
    expect(isTypingTarget(el("DIV"))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
