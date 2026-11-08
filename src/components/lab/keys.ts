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
