import { type PinchOptions, PinchTracker } from "@/lib/gesture/pinch";
import { type Hand, HANDS } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_LOCALE, type Locale, type Localized } from "@/lib/i18n";
import { formatMs } from "../bean-transfer/game";
import { GAME_PINCH } from "../bean-transfer/loop";
import type { PuzzleGame } from "./game";
import { targetCenter } from "./layout";

/**
 * 플레이 루프의 한 프레임. rAF/React 와 무관한 순수 함수.
 * 손마다 자체 `PinchTracker` 를 `frame.pinches[hand].ratio` 로 돌린다 (콩 옮기기와 같은 방식).
 */

/**
 * 콩 옮기기의 게임 전용 값(`GAME_PINCH`)보다 놓기를 너그럽게 한다.
 * 조각을 들고 빠르게 끌면 손끝이 흐려져 집게 비율이 몇 프레임 0.55~0.6 으로 튀고,
 * 손이 잠깐 안 보이기도 해서 "옮기다 떨어지는" 일이 잦았다.
 * - open 0.55 → 0.65: 확실히 벌려야 놓는다
 * - releaseFrames 3 → 5: 벌린 채 5번 인식돼야 놓는다 (약 0.17초)
 * - graceMs 800 → 1200: 손이 1초쯤 가려져도 든 채로 기다린다
 * 잡기(close·frames)는 그대로다.
 */
export const PUZZLE_PINCH: PinchOptions = { ...GAME_PINCH, open: 0.65, releaseFrames: 5, graceMs: 1200 };

export interface HandInput {
  /** 집게 비율. 손이 없으면 null */
  ratio: number | null;
  /** 집기 지점(뷰포트 px). 손이 사라져도 마지막 값 유지 */
  point: Vec2;
  visible: boolean;
}

export interface PuzzleInput {
  Left: HandInput;
  Right: HandInput;
  /** 인식이 돌 때마다 1씩 느는 값 */
  detectCount: number;
}

export type PuzzleEvent = "grab" | "snap" | "drop" | "finish";

export interface PuzzleLoopState {
  trackers: Record<Hand, PinchTracker>;
  /** 판정기가 보는 "쥐고 있음". 조각을 들지 않았어도 true 일 수 있다 */
  held: Record<Hand, boolean>;
  detectCount: number;
  finished: boolean;
}

/** 판마다 새 판정기로 시작한다 */
export function createPuzzleLoopState(options: PinchOptions = PUZZLE_PINCH): PuzzleLoopState {
  return {
    trackers: { Left: new PinchTracker(options), Right: new PinchTracker(options) },
    held: { Left: false, Right: false },
    detectCount: -1,
    finished: false,
  };
}

export function stepPuzzle(
  game: PuzzleGame,
  input: PuzzleInput,
  now: number,
  state: PuzzleLoopState,
  onEvent: (e: PuzzleEvent) => void,
): "done" | null {
  if (state.finished) return null;

  // 새 인식 결과가 있을 때만 판정 (rAF 가 인식보다 잦다)
  if (input.detectCount !== state.detectCount) {
    state.detectCount = input.detectCount;
    for (const hand of HANDS) {
      const h = input[hand];
      const pinch = state.trackers[hand].update(h.ratio, now);
      state.held[hand] = pinch.held;

      // 끌어 잡기: 쥔 채 빈손이면 매 인식 프레임 다시 시도한다
      if (pinch.held && !game.heldPiece(hand) && game.grab(hand, h.point, now)) onEvent("grab");

      if (pinch.released) {
        const landed = game.release(hand, now, pinch.released);
        if (landed) onEvent(landed);
      }
    }
  }

  // 든 조각은 매 프레임 따라온다
  for (const hand of HANDS) if (state.held[hand]) game.move(hand, input[hand].point, now);

  if (game.phase === "done") {
    state.finished = true;
    onEvent("finish");
    return "done";
  }
  return null;
}

export function hudText(game: PuzzleGame, now: number): { timer: string; count: string } {
  return { timer: formatMs(game.elapsed(now)), count: `${game.placed} / ${game.pieces.length}` };
}

export type PuzzleHint = "loading" | "none" | "ready" | "playing";

export function hintFor(game: PuzzleGame, input: PuzzleInput, loaded: boolean): PuzzleHint {
  if (!loaded) return "loading";
  if (!input.Left.visible && !input.Right.visible) return "none";
  return game.phase === "ready" ? "ready" : "playing";
}

const HAND_LABEL: Localized<Record<Hand, string>> = { ko: { Left: "왼", Right: "오" }, en: { Left: "L", Right: "R" } };

/**
 * 디버그 줄. 예: `왼 — ○ · 오 0.18 ● 40,0/67×50px`
 * (● 쥐고 있음, ○ 벌림, — 손 없음. 든 조각이 있으면 제자리까지 가로,세로 거리/끼우기 허용 반폭)
 */
export function debugText(
  game: PuzzleGame,
  input: PuzzleInput,
  state: Pick<PuzzleLoopState, "held">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return HANDS.map((hand) => {
    const ratio = input[hand].ratio === null ? "—" : input[hand].ratio.toFixed(2);
    const held = state.held[hand] ? "●" : "○";
    const p = game.heldPiece(hand);
    let snap = "";
    if (p) {
      const t = targetCenter(game.layout, p.col, p.row);
      const { snapHalf } = game.layout;
      snap = ` ${Math.round(Math.abs(p.x - t.x))},${Math.round(Math.abs(p.y - t.y))}/${Math.round(snapHalf.w)}×${Math.round(snapHalf.h)}px`;
    }
    return `${HAND_LABEL[locale][hand]} ${ratio} ${held}${snap}`;
  }).join(" · ");
}
