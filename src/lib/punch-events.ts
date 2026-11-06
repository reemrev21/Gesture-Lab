import type { PunchEvent } from "./gesture/punch";

/**
 * 펀치 확정 이벤트 구독.
 * 펀치는 가끔 일어나는 이벤트라 React state 로 받아도 리렌더 부담이 없다.
 */
type Listener = (punch: PunchEvent) => void;

const listeners = new Set<Listener>();

export function onPunch(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitPunch(punch: PunchEvent): void {
  listeners.forEach((l) => l(punch));
}
