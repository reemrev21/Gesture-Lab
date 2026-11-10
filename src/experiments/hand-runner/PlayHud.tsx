"use client";

import type { ReactNode, RefObject } from "react";
import type { RunnerMode } from "@/lib/rank/types";
import type { ClockPhase } from "@/lib/runner/clock";
import type { HandStatus } from "@/lib/runner/input";
import styles from "./hand-runner.module.css";

export type { HudRefs } from "./useRunnerLoop";

const HAND: Record<HandStatus, string> = {
  none: "손을 보여 주세요",
  ready: "뒤집기 준비됨",
  back: "손바닥을 다시 보여 주세요",
  busy: "",
};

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
  const counting = phase === "countdown" || phase === "resuming";
  return (
    <div className={styles.hud}>
      <div className={styles.readout}>
        <p className={styles.clock} aria-label={mode === "runner30" ? "남은 시간" : "거리"}>
          <span ref={primaryRef}>{mode === "runner30" ? "30.0" : "0m"}</span>
        </p>
        <p ref={scoreRef} className={styles.score}>
          {mode === "runner30" ? "0점" : "보너스 0"}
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
        {phase === "paused" && <p className={styles.paused}>손을 보여 주세요</p>}
      </div>

      {/* 빈 줄이어도 자리를 차지해 아래가 흔들리지 않는다 */}
      <p className={styles.hand} data-status={hand ?? "busy"} aria-live="polite">
        {hand && phase !== "paused" ? HAND[hand] : ""}
      </p>
      <div className={styles.tools}>
        <button type="button" className={styles.toggle} aria-pressed={!muted} onClick={onToggleMuted}>
          <kbd>M</kbd> 소리
        </button>
      </div>
    </div>
  );
}
