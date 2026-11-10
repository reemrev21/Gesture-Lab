import type { CardsFrame } from "../gesture/cards";
import type { RunnerAction } from "./game";

/**
 * 006 의 손짓 인식 결과(frame.cards)를 게임 동작으로 바꾼다.
 * 누적 카운터가 늘어난 것만 본다. 판을 시작할 때의 값이 기준이라 그 전의 손짓은 들어오지 않는다.
 */

export interface InputState {
  swipes: number;
  flipPalm: number;
}

/** 지금 카운터를 기준으로 삼는다 */
export function createInputState(cards: CardsFrame): InputState {
  return { swipes: cards.swipes, flipPalm: cards.counts.flipPalm };
}

/** 지난번 뒤로 인정된 쓸기·여는 뒤집기를 동작으로 돌려주고 s 를 갱신한다 */
export function readActions(cards: CardsFrame, s: InputState): RunnerAction[] {
  const actions: RunnerAction[] = [];
  const flipPalm = cards.counts.flipPalm;

  // 한 프레임에 여러 번 늘어도 한 칸만 (쓸기 한 번 = 한 칸)
  if (cards.swipes > s.swipes && cards.lastSwipe) {
    actions.push({ type: "move", dir: cards.lastSwipe.dir === "left" ? -1 : 1 });
  }
  // cards.flips 는 집게 놓기도 올리므로 쓰지 않는다. 손등이 보이게 끝난 뒤집기만 연다
  // (손등 → 손바닥으로 돌아오는 뒤집기는 다음 뒤집기를 준비할 뿐이다)
  if (flipPalm > s.flipPalm && cards.lastFlip?.method === "palm" && cards[cards.lastFlip.hand].facing < 0) {
    actions.push({ type: "open" });
  }
  // 줄었으면(인식기 초기화) 기준만 다시 맞춘다
  s.swipes = cards.swipes;
  s.flipPalm = flipPalm;
  return actions;
}

export type HandStatus = "none" | "ready" | "back" | "busy";

/** 손 상태 표시용. ready = 다음 뒤집기가 장벽을 연다, back = 손바닥을 다시 보여야 한다 */
export function handStatus(cards: CardsFrame): HandStatus {
  const hands = [cards.Left, cards.Right].filter((hand) => hand.visible);
  if (hands.length === 0) return "none";
  if (hands.some((hand) => hand.phase === "armed" && hand.facing > 0)) return "ready";
  if (hands.some((hand) => hand.facing < 0)) return "back";
  return "busy";
}
