"use client";

import type { RefObject } from "react";
import type { RankMode } from "@/lib/rank/types";
import type { HandHint } from "./loop";
import styles from "./bean-transfer.module.css";

const HINT: Record<HandHint, string> = {
  none: "손이 보이지 않아요",
  ready: "집게손으로 콩을 집으면 시작해요",
  playing: "",
};

/** 시계·개수는 루프가 ref 로 직접 고친다. 힌트·소리 상태만 React 로 바뀐다 */
export function PlayHud({
  mode,
  hint,
  timerRef,
  countRef,
  muted,
  onToggleMuted,
}: {
  mode: RankMode;
  hint: HandHint;
  timerRef: RefObject<HTMLParagraphElement | null>;
  countRef: RefObject<HTMLParagraphElement | null>;
  muted: boolean;
  onToggleMuted: () => void;
}) {
  return (
    <div className={styles.hud}>
      <div className={styles.readout}>
        <p ref={timerRef} className={styles.timer}>
          {mode === "time10" ? "00:00.00" : "00:30.00"}
        </p>
        <p ref={countRef} className={styles.count}>
          {mode === "time10" ? "0 / 10" : "0알"}
        </p>
      </div>
      {/* 빈 줄이어도 자리를 차지해 아래가 흔들리지 않는다 */}
      <p className={styles.hint} aria-live="polite">
        {HINT[hint]}
      </p>
      <div className={styles.tools}>
        <button type="button" className={styles.toggle} aria-pressed={!muted} onClick={onToggleMuted}>
          <kbd>M</kbd> 소리
        </button>
      </div>
    </div>
  );
}
