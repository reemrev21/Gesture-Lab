import type { RunnerAction } from "./game";
import type { HandStatus } from "./input";

/**
 * 연습 단계: 왼쪽 쓸기 → 오른쪽 쓸기 → 여는 뒤집기 → 손바닥 되돌리기.
 * 순서에 맞는 동작만 다음 단계로 넘긴다.
 */

export type TutorialStep = "left" | "right" | "flip" | "return" | "done";

/** 지금 단계에서 이번 프레임의 동작·손 상태를 보고 다음 단계를 돌려준다 (한 번에 한 단계) */
export function advanceTutorial(step: TutorialStep, actions: readonly RunnerAction[], hand: HandStatus): TutorialStep {
  const moved = (dir: -1 | 1) => actions.some((a) => a.type === "move" && a.dir === dir);
  switch (step) {
    case "left":
      return moved(-1) ? "right" : step;
    case "right":
      return moved(1) ? "flip" : step;
    case "flip":
      return actions.some((a) => a.type === "open") ? "return" : step;
    case "return":
      return hand === "ready" ? "done" : step;
    default:
      return "done";
  }
}
