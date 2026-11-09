import { describe, expect, it } from "vitest";
import { isTypingTarget, shortcutKey } from "./keys";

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

describe("shortcutKey", () => {
  it("한글 입력 상태에서도 자판 위치로 영문 소문자를 돌려준다", () => {
    expect(shortcutKey({ code: "KeyD", key: "ㅇ" })).toBe("d");
    expect(shortcutKey({ code: "KeyR", key: "ㄱ" })).toBe("r");
    expect(shortcutKey({ code: "KeyM", key: "Process" })).toBe("m");
  });

  it("대문자(Shift·Caps Lock)도 소문자로 돌려준다", () => {
    expect(shortcutKey({ code: "KeyV", key: "V" })).toBe("v");
  });

  it("숫자는 위쪽 숫자줄과 숫자 패드 모두 숫자로 돌려준다", () => {
    expect(shortcutKey({ code: "Digit2", key: "2" })).toBe("2");
    expect(shortcutKey({ code: "Numpad3", key: "3" })).toBe("3");
  });

  it("그 밖의 키는 key 를 소문자로 돌려준다", () => {
    expect(shortcutKey({ code: "Escape", key: "Escape" })).toBe("escape");
    expect(shortcutKey({ code: "", key: "A" })).toBe("a");
  });
});
