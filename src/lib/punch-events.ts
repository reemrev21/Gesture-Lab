import type { PunchEvent } from "./gesture/punch";
import type { Hand } from "./gesture/two-hand";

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

/** 양손 측정기용: 어느 손의 펀치인지 함께 보낸다 (주 사용 손 펀치와 별개로 손마다 잰다) */
type HandListener = (hand: Hand, punch: PunchEvent) => void;

const handListeners = new Set<HandListener>();

export function onHandPunch(listener: HandListener): () => void {
  handListeners.add(listener);
  return () => {
    handListeners.delete(listener);
  };
}

export function emitHandPunch(hand: Hand, punch: PunchEvent): void {
  handListeners.forEach((l) => l(hand, punch));
}
