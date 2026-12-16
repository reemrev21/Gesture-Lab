"use client";

import type { ReactNode, RefObject } from "react";
import type { RunnerMode } from "@/lib/rank/types";
import type { ClockPhase } from "@/lib/runner/clock";
import type { HandStatus } from "@/lib/runner/input";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./hand-runner.module.css";

export type { HudRefs } from "./useRunnerLoop";

const TEXT = defineText({
  ko: {
    hand: { none: "손을 보여 주세요", ready: "", busy: "" } as Record<HandStatus, string>,
    showHand: "손을 보여 주세요",
    timeLeft: "남은 시간",
    distance: "거리",
    zeroScore: "0점",
    zeroBonus: "보너스 0",
    sound: "소리",
  },
  en: {
    hand: { none: "Show your hand", ready: "", busy: "" },
    showHand: "Show your hand",
    timeLeft: "Time left",
    distance: "Distance",
    zeroScore: "0 pts",
    zeroBonus: "Bonus 0",
    sound: "Sound",
  },
});

/**
 * 기록 줄(남은 시간·거리, 점수, 콤보)은 루프가 ref 로 직접 고친다.
 * 손 상태·카운트다운·정지 문구·소리 상태만 React 로 바뀐다.
 */
export function PlayHud({
  mode,
  primaryRef,
  scoreRef,
  comboRef,
  hand,
  phase,
  countS,
  muted,
  onToggleMuted,
  children,
}: {
  mode: RunnerMode;
  /** runner30: 남은 시간 / runnerEndless: 거리 */
  primaryRef: RefObject<HTMLSpanElement | null>;
  scoreRef: RefObject<HTMLParagraphElement | null>;
  comboRef: RefObject<HTMLParagraphElement | null>;
  /** null 이면 손 상태 줄을 비운다 (결과 화면) */
  hand: HandStatus | null;
  /** null 이면 카운트다운·정지 문구를 그리지 않는다 (결과 화면) */
  phase: ClockPhase | null;
  countS: number;
  muted: boolean;
  onToggleMuted: () => void;
  /** 판 도중 연출 (NEW RECORD) */
  children?: ReactNode;
}) {
  const locale = useLocale();
  const t = TEXT[locale];
  const counting = phase === "countdown" || phase === "resuming";
  return (
    <div className={styles.hud}>
      <div className={styles.readout}>
        <p className={styles.clock} aria-label={mode === "runner30" ? t.timeLeft : t.distance}>
          <span ref={primaryRef}>{mode === "runner30" ? "30.0" : "0m"}</span>
        </p>
        <p ref={scoreRef} className={styles.score}>
          {mode === "runner30" ? t.zeroScore : t.zeroBonus}
        </p>
        <p ref={comboRef} className={styles.combo} />
      </div>
      {children}

      <div className={styles.center} aria-live="polite">
        {counting && countS > 0 && (
          <p key={`${phase}-${countS}`} className={styles.count}>
            {countS}
          </p>
        )}
        {phase === "paused" && <p className={styles.paused}>{t.showHand}</p>}
      </div>

      {/* 빈 줄이어도 자리를 차지해 아래가 흔들리지 않는다 */}
      <p className={styles.hand} data-status={hand ?? "busy"} aria-live="polite">
        {hand && phase !== "paused" ? t.hand[hand] : ""}
      </p>
      <div className={styles.tools}>
        <button type="button" className={styles.toggle} aria-pressed={!muted} onClick={onToggleMuted}>
          <kbd>M</kbd> {t.sound}
        </button>
      </div>
    </div>
  );
}
