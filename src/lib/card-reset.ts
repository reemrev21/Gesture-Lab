/**
 * 쓸기와 뒤집기(006)의 초기화 요청.
 *
 * 파이프라인 인스턴스가 `useHandTracking` 안에 있어 화면이 직접 못 만지므로 요청만 적어 둔다.
 * 파이프라인이 매 프레임 `takeCardReset()` 으로 꺼내 가서 CardsTracker 를 초기화한다. (zoom-reset.ts 와 같은 모양)
 */

let pending = 0;

export function requestCardReset(): void {
  pending += 1;
}

/** 요청이 있었으면 true 를 돌려주고 비운다 */
export function takeCardReset(): boolean {
  if (pending === 0) return false;
  pending = 0;
  return true;
}
