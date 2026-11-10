import type { RunnerAction } from "./game";
import type { MotionFrame } from "./shoo";

/**
 * 손짓 인식 결과(shoo.ts 의 MotionFrame)를 게임 동작으로 바꾼다.
 * 누적 카운터가 늘어난 것만 본다. 판을 시작할 때의 값이 기준이라 그 전의 손짓은 들어오지 않는다.
 */

export interface InputState {
  flicks: number;
  chops: number;
}

/** 지금 카운터를 기준으로 삼는다 */
export function createInputState(motion: MotionFrame): InputState {
  return { flicks: motion.flicks, chops: motion.chops };
}

/** 지난번 뒤로 인정된 쳐내기·내려치기를 동작으로 돌려주고 s 를 갱신한다 */
export function readActions(motion: MotionFrame, s: InputState): RunnerAction[] {
  const actions: RunnerAction[] = [];
  // 한 프레임에 여러 번 늘어도 한 칸만 (쳐내기 한 번 = 한 칸)
  if (motion.flicks > s.flicks) actions.push({ type: "move", dir: motion.lastFlickDir });
  if (motion.chops > s.chops) actions.push({ type: "open" });
  // 줄었으면(인식기를 새로 만듦) 기준만 다시 맞춘다
  s.flicks = motion.flicks;
  s.chops = motion.chops;
  return actions;
}

/** 손 상태 표시용. busy 는 키보드로 조작 중일 때처럼 아무것도 알리지 않을 때 쓴다 */
export type HandStatus = "none" | "ready" | "busy";

export function handStatus(motion: MotionFrame): HandStatus {
  return motion.visible ? "ready" : "none";
}
