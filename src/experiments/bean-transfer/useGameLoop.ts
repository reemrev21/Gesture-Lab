"use client";

import { useEffect, useRef, type RefObject } from "react";
import { frame } from "@/lib/frame";
import { useStatus } from "@/lib/status-store";
import type { BeanGame, GameResult } from "./game";
import { debugText, type GameInput, type HandHint, hintFor, hudText, type LoopEvent, type LoopState, stepGame } from "./loop";

export type { HandHint, LoopEvent } from "./loop";

export interface LoopRefs {
  timer: RefObject<HTMLElement | null>;
  count: RefObject<HTMLElement | null>;
  /** 디버그 줄(집게 비율·상태). 요소가 없거나 디버그가 꺼져 있으면 건너뛴다 */
  debug?: RefObject<HTMLElement | null>;
}

export interface LoopHandlers {
  /** 바뀔 때만 호출 */
  onHint(h: HandHint): void;
  /** 소리용 */
  onEvent(e: LoopEvent): void;
  onDone(result: GameResult): void;
}

/**
 * rAF 마다 frame 의 집게 비율·지점을 읽어 game 에 grab/move/release/tick 을 보내고 HUD 글자를 고친다.
 * 집게 판정은 `loop.tracker`(게임 전용)가 한다. 시각은 performance.now().
 * 게임이 끝나면 onDone 을 부르고 루프를 멈춘다.
 */
export function useGameLoop(game: BeanGame, loop: LoopState, refs: LoopRefs, handlers: LoopHandlers): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const { timer, count, debug } = refs;
  useEffect(() => {
    let raf = 0;
    let hint: HandHint | null = null;
    // 매 프레임 같은 객체를 채워 쓴다 (할당 없음)
    const input: GameInput = { ratio: null, point: { x: 0, y: 0 }, visible: false, detectCount: -1 };

    const tick = () => {
      const now = performance.now();
      const h = handlersRef.current;

      input.ratio = frame.pinchRatio;
      input.point = frame.pinch.point;
      input.visible = frame.pinch.visible;
      input.detectCount = frame.detectCount;
      const out = stepGame(game, input, now, loop, h.onEvent);

      const text = hudText(game, now);
      if (timer.current) timer.current.textContent = text.timer;
      if (count.current) count.current.textContent = text.count;
      if (debug?.current && useStatus.getState().showDebug) debug.current.textContent = debugText(game, input, loop);

      const next = hintFor(game, input);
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
  }, [game, loop, timer, count, debug]);
}
