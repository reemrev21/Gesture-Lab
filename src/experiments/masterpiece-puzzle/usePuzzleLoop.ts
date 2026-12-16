"use client";

import { useEffect, useRef, type RefObject } from "react";
import { frame } from "@/lib/frame";
import { HANDS } from "@/lib/gesture/two-hand";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import type { PuzzleGame } from "./game";
import {
  debugText,
  hintFor,
  hudText,
  type PuzzleEvent,
  type PuzzleHint,
  type PuzzleInput,
  type PuzzleLoopState,
  stepPuzzle,
} from "./loop";

export interface PuzzleLoopRefs {
  timer: RefObject<HTMLElement | null>;
  count: RefObject<HTMLElement | null>;
  /** 디버그 줄. 요소가 없거나 디버그가 꺼져 있으면 건너뛴다 */
  debug?: RefObject<HTMLElement | null>;
}

export interface PuzzleLoopHandlers {
  /** 바뀔 때만 호출 */
  onHint(h: PuzzleHint): void;
  /** 소리용 */
  onEvent(e: PuzzleEvent): void;
  onDone(result: ReturnType<PuzzleGame["result"]>): void;
}

/**
 * rAF 마다 `frame.pinches`(손별 집게 비율·지점)를 읽어 `stepPuzzle` 을 부르고 HUD 글자를 고친다.
 * 콩 옮기기 `useGameLoop` 과 같은 모양. 시각은 performance.now(). 게임이 끝나면 onDone 을 부르고 멈춘다.
 */
export function usePuzzleLoop(
  game: PuzzleGame,
  loop: PuzzleLoopState,
  refs: PuzzleLoopRefs,
  handlers: PuzzleLoopHandlers,
): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const locale = useLocale();
  const { timer, count, debug } = refs;
  useEffect(() => {
    let raf = 0;
    let hint: PuzzleHint | null = null;
    // 매 프레임 같은 객체를 채워 쓴다 (할당 없음)
    const input: PuzzleInput = {
      Left: { ratio: null, point: { x: 0, y: 0 }, visible: false },
      Right: { ratio: null, point: { x: 0, y: 0 }, visible: false },
      detectCount: -1,
    };

    const tick = () => {
      const now = performance.now();
      const h = handlersRef.current;

      for (const hand of HANDS) {
        const src = frame.pinches[hand];
        const dst = input[hand];
        dst.ratio = src.ratio;
        dst.point = src.point;
        dst.visible = src.visible;
      }
      input.detectCount = frame.detectCount;
      const out = stepPuzzle(game, input, now, loop, h.onEvent);

      const text = hudText(game, now);
      if (timer.current) timer.current.textContent = text.timer;
      if (count.current) count.current.textContent = text.count;
      if (debug?.current && useStatus.getState().showDebug) debug.current.textContent = debugText(game, input, loop, locale);

      const next = hintFor(game, input, true);
      if (next !== hint) {
        hint = next;
        h.onHint(next);
      }

      if (out === "done") {
        h.onDone(game.result());
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game, loop, timer, count, debug, locale]);
}
