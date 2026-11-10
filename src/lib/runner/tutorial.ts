import type { RunnerAction } from "./game";
import type { MotionRecord } from "./shoo";

/**
 * 연습 단계: 왼쪽으로 쳐내기 → 오른쪽으로 쳐내기 → 내려쳐서 장벽 열기.
 * 순서에 맞는 동작만 다음 단계로 넘긴다.
 */

export type TutorialStep = "left" | "right" | "chop" | "done";

/** 지금 단계에서 이번 프레임의 동작을 보고 다음 단계를 돌려준다 (한 번에 한 단계) */
export function advanceTutorial(step: TutorialStep, actions: readonly RunnerAction[]): TutorialStep {
  const moved = (dir: -1 | 1) => actions.some((a) => a.type === "move" && a.dir === dir);
  switch (step) {
    case "left":
      return moved(-1) ? "right" : step;
    case "right":
      return moved(1) ? "chop" : step;
    case "chop":
      return actions.some((a) => a.type === "open") ? "done" : step;
    default:
      return "done";
  }
}

const FLICK_NOTE: Partial<Record<string, string>> = {
  slow: "조금 더 빠르게 쳐내 보세요",
  short: "손목을 조금 더 크게 꺾어 보세요",
};
const CHOP_NOTE: Partial<Record<string, string>> = {
  slow: "조금 더 빠르게 내려쳐 보세요",
  short: "조금 더 길게 내려쳐 보세요",
  diagonal: "똑바로 아래로 내려쳐 보세요",
};

/** 지금 단계에서 연습하는 손짓이 인정되지 않았을 때 보여 줄 한마디. 알릴 게 없으면 null */
export function motionNote(step: TutorialStep, record: MotionRecord): string | null {
  if (step === "chop") return record.kind === "chop" ? (CHOP_NOTE[record.verdict] ?? null) : null;
  if (step === "done") return null;
  return record.kind === "flick" ? (FLICK_NOTE[record.verdict] ?? null) : null;
}
