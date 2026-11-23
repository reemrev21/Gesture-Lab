/** 터치가 주 입력인 기기(폰·태블릿). 효과를 가볍게 하고 결과 화면의 자동 포커스를 뺀다 */
export function isTouchFirst(): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
