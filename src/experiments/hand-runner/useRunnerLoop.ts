"use client";

import { useEffect, useRef, type RefObject } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { DEFAULT_LOCALE, defineText, INTL_LOCALE, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { RunClock, type ClockPhase } from "@/lib/runner/clock";
import type { RunnerAction, RunnerEvent, RunnerGame, RunnerResult } from "@/lib/runner/game";
import { createInputState, handStatus, readActions, type HandStatus } from "@/lib/runner/input";
import { writeBest } from "@/lib/runner/records";
import { MotionTracker } from "@/lib/runner/shoo";

/** 루프가 매 프레임 textContent 를 고치는 요소들 */
export interface HudRefs {
  /** runner30: 남은 시간 / runnerEndless: 거리 */
  primary: RefObject<HTMLElement | null>;
  /** 점수 (무한 러닝은 보너스 점수) */
  score: RefObject<HTMLElement | null>;
  /** "콤보 12 ×2" */
  combo: RefObject<HTMLElement | null>;
}

export interface RunnerLoopHandlers {
  /** 소리·연출용 */
  onEvent(e: RunnerEvent): void;
  /** 단계가 바뀌거나 남은 초(올림한 정수)가 바뀔 때만 */
  onPhase(p: ClockPhase, countS: number): void;
  /** 바뀔 때만 */
  onHand(s: HandStatus): void;
  onDone(result: RunnerResult): void;
}

const DEV_KEYS = process.env.NODE_ENV !== "production";

const TEXT = defineText({
  ko: {
    combo: (n: number, mult: number) => `콤보 ${n} ×${mult}`,
    score: (n: string) => `${n}점`,
    bonus: (n: string) => `보너스 ${n}`,
  },
  en: {
    combo: (n: number, mult: number) => `Combo ${n} ×${mult}`,
    score: (n: string) => `${n} pts`,
    bonus: (n: string) => `Bonus ${n}`,
  },
});

/** HUD 에 쓰는 글자 */
export function hudText(game: RunnerGame, locale: Locale = DEFAULT_LOCALE): { primary: string; score: string; combo: string } {
  const t = TEXT[locale];
  const num = (v: number) => v.toLocaleString(INTL_LOCALE[locale]);
  const combo = game.combo > 0 ? t.combo(game.combo, game.mult) : "";
  if (game.mode === "runner30") {
    return {
      primary: (game.remainingS ?? 0).toFixed(1),
      score: t.score(num(Math.round(game.score))),
      combo,
    };
  }
  return {
    primary: `${num(Math.floor(game.distanceM + 1e-6))}m`,
    score: t.bonus(num(Math.round(game.score))),
    combo,
  };
}

/**
 * rAF 마다 시계를 돌리고, 달리는 동안의 손짓(쳐내기·내려치기)을 동작으로 바꿔 game 을 진행시키고, HUD 글자를 고친다.
 * 게임이 끝나면 이 브라우저의 최고 기록을 갱신하고 onDone 을 부른 뒤 멈춘다.
 * 개발 빌드에서는 ←/→ 로 옮기고 스페이스로 연다. 키를 쓴 판은 손이 안 보여도 멈추지 않는다.
 */
export function useRunnerLoop(game: RunnerGame, refs: HudRefs, handlers: RunnerLoopHandlers): void {
  const locale = useLocale();
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  const { primary, score, combo } = refs;
  useEffect(() => {
    let raf = 0;
    const clock = new RunClock(performance.now() / 1000);
    const tracker = new MotionTracker(config.runner.shoo);
    let input = createInputState(tracker.frame);
    let phase: ClockPhase | null = null;
    let count = -1;
    let hand: HandStatus | null = null;
    let keyed = false;
    let keys: RunnerAction[] = [];
    const shown = { primary: "", score: "", combo: "" };

    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const action: RunnerAction | null =
        e.key === "ArrowLeft"
          ? { type: "move", dir: -1 }
          : e.key === "ArrowRight"
            ? { type: "move", dir: 1 }
            : e.code === "Space"
              ? { type: "open" }
              : null;
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      keyed = true;
      keys.push(action);
    };
    if (DEV_KEYS) window.addEventListener("keydown", onKey);

    const write = (ref: RefObject<HTMLElement | null>, key: keyof typeof shown, text: string) => {
      if (shown[key] === text) return;
      shown[key] = text;
      if (ref.current) ref.current.textContent = text;
    };

    const tick = () => {
      const h = handlersRef.current;
      const motion = tracker.update(frame.hands, frame.videoSize, frame.timestampMs);
      const visible = keyed || motion.visible;
      const out = clock.update(performance.now() / 1000, visible);

      let events: RunnerEvent[] = [];
      if (out.phase === "run") {
        // 달리지 않는 동안 들어온 손짓은 버린다
        if (phase !== "run") {
          input = createInputState(motion);
          keys = [];
        }
        const actions = readActions(motion, input);
        if (keys.length > 0) {
          actions.push(...keys);
          keys = [];
        }
        events = game.step(out.dtS, actions);
      } else {
        keys = [];
      }

      const text = hudText(game, locale);
      write(primary, "primary", text.primary);
      write(score, "score", text.score);
      write(combo, "combo", text.combo);

      const nextCount = Math.ceil(out.countS - 1e-6);
      if (out.phase !== phase || nextCount !== count) {
        phase = out.phase;
        count = nextCount;
        h.onPhase(phase, count);
      }
      const nextHand = keyed ? "busy" : handStatus(motion);
      if (nextHand !== hand) {
        hand = nextHand;
        h.onHand(nextHand);
      }
      for (const e of events) h.onEvent(e);

      if (game.over) {
        const result = game.result();
        writeBest(game.mode, result.value);
        h.onDone(result);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (DEV_KEYS) window.removeEventListener("keydown", onKey);
    };
  }, [game, primary, score, combo, locale]);
}
