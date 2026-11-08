"use client";

import { useEffect, useRef, type RefObject } from "react";
import { frame } from "@/lib/frame";
import type { BeanGame, GameResult } from "./game";
import { createLoopState, type HandHint, hintFor, hudText, type LoopEvent, stepGame } from "./loop";

export type { HandHint, LoopEvent } from "./loop";

export interface LoopRefs {
  timer: RefObject<HTMLElement | null>;
  count: RefObject<HTMLElement | null>;
}

export interface LoopHandlers {
  /** 바뀔 때만 호출 */
  onHint(h: HandHint): void;
  /** 소리용 */
  onEvent(e: LoopEvent): void;
  onDone(result: GameResult): void;
}

/**
 * rAF 마다 frame.pinch 를 읽어 game 에 grab/move/release/tick 을 보내고 HUD 글자를 고친다.
 * 시각은 performance.now(). 게임이 끝나면 onDone 을 부르고 루프를 멈춘다.
 */
export function useGameLoop(game: BeanGame, refs: LoopRefs, handlers: LoopHandlers): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const { timer, count } = refs;
  useEffect(() => {
    const state = createLoopState(frame.pinch);
    let raf = 0;
    let hint: HandHint | null = null;

    const loop = () => {
      const now = performance.now();
      const h = handlersRef.current;
      const out = stepGame(game, frame.pinch, now, state, h.onEvent);

      const text = hudText(game, now);
      if (timer.current) timer.current.textContent = text.timer;
      if (count.current) count.current.textContent = text.count;

      const next = hintFor(game, frame.pinch);
      if (next !== hint) {
        hint = next;
        h.onHint(next);
      }

      if (out === "done") {
        h.onDone(game.result());
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [game, timer, count]);
}
