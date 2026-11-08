import type { PinchState } from "@/lib/frame";
import { type BeanGame, formatMs } from "./game";

/**
 * 플레이 루프의 한 프레임. rAF/React 와 무관한 순수 함수라 테스트할 수 있다.
 * `frame.pinch` 의 grabs/releases 누적값을 지난 프레임과 비교해 전이를 잡는다.
 */

export type LoopEvent = "grab" | "drop" | "score" | "finish" | "tick";
export type HandHint = "none" | "ready" | "playing";

/** count30 에서 남은 시간이 이 값들을 처음 지날 때 tick 소리 */
const TICK_AT_MS = [3000, 2000, 1000];

export interface LoopState {
  grabs: number;
  releases: number;
  /** 다음에 울릴 TICK_AT_MS 인덱스 */
  tickIdx: number;
  finished: boolean;
}

/** 루프 시작 시점의 누적값을 기준으로 삼아, 이전 라운드의 전이를 다시 재생하지 않는다 */
export function createLoopState(pinch: Pick<PinchState, "grabs" | "releases">): LoopState {
  return { grabs: pinch.grabs, releases: pinch.releases, tickIdx: 0, finished: false };
}

export function stepGame(
  game: BeanGame,
  pinch: PinchState,
  now: number,
  state: LoopState,
  onEvent: (e: LoopEvent) => void,
): "done" | null {
  if (state.finished) return null;

  if (pinch.grabs !== state.grabs) {
    state.grabs = pinch.grabs;
    if (game.grab(pinch.point, now)) onEvent("grab");
  }

  if (pinch.releases !== state.releases) {
    state.releases = pinch.releases;
    const landed = game.release(pinch.point, now, pinch.lastRelease ?? "released");
    if (landed === "bowl") onEvent("score");
    else if (landed === "table") onEvent("drop");
  }

  if (pinch.held) game.move(pinch.point);

  game.tick(now);

  if (game.phase === "playing") {
    const remaining = game.remaining(now);
    if (remaining !== null && state.tickIdx < TICK_AT_MS.length && remaining <= TICK_AT_MS[state.tickIdx]) {
      onEvent("tick");
      while (state.tickIdx < TICK_AT_MS.length && remaining <= TICK_AT_MS[state.tickIdx]) state.tickIdx += 1;
    }
  }

  if (game.phase === "done") {
    state.finished = true;
    onEvent("finish");
    return "done";
  }
  return null;
}

/** HUD 글자. time10 은 경과 시간, count30 은 남은 시간 */
export function hudText(game: BeanGame, now: number): { timer: string; count: string } {
  if (game.mode === "time10") {
    return { timer: formatMs(game.elapsed(now)), count: `${game.inBowl} / ${game.beans.length}` };
  }
  return { timer: formatMs(game.remaining(now) ?? 0), count: `${game.inBowl}알` };
}

export function hintFor(game: BeanGame, pinch: Pick<PinchState, "visible">): HandHint {
  if (!pinch.visible) return "none";
  return game.phase === "ready" ? "ready" : "playing";
}
