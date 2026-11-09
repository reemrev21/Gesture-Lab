/**
 * input·textarea·select·contenteditable 에 포커스가 있으면 true.
 * 전역 단축키(D·V·R·1·2 등)는 이때 무시해, 닉네임에 "d" 를 쳐도 디버그가 켜지지 않는다.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown };
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable === true;
}

/**
 * 단축키 비교용 키 이름. 글자(e.key)가 아니라 자판 위치(e.code)로 본다.
 * 한글 입력 상태에서는 D 가 "ㅇ", R 이 "ㄱ" 으로 들어오고(조합 중이면 "Process"), 대문자 상태면 "D" 로 들어오기 때문이다.
 * 영문 키는 소문자("d"), 숫자 키는 숫자줄·숫자 패드 모두 "2" 처럼, 그 밖의 키는 key 의 소문자를 돌려준다.
 */
export function shortcutKey(e: Pick<KeyboardEvent, "code" | "key">): string {
  const letter = /^Key([A-Z])$/.exec(e.code);
  if (letter) return letter[1].toLowerCase();
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (digit) return digit[1];
  return e.key.toLowerCase();
}
