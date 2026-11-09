/**
 * 두 손 확대(007)의 초기화 요청.
 *
 * 파이프라인 인스턴스가 `useHandTracking` 안에 있어 화면이 직접 못 만지므로 요청만 적어 둔다.
 * 파이프라인이 매 프레임 `takeZoomReset()` 으로 꺼내 가서 ZoomTracker 를 초기화한다.
 * 구독이 없으니 세션이 바뀌어도 리스너가 새지 않는다.
 */

let pending = 0;

export function requestZoomReset(): void {
  pending += 1;
}

/** 요청이 있었으면 true 를 돌려주고 비운다 */
export function takeZoomReset(): boolean {
  if (pending === 0) return false;
  pending = 0;
  return true;
}
