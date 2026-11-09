"use client";

import type { RefObject } from "react";
import type { BeanMode } from "@/lib/rank/types";
import { useStatus } from "@/lib/status-store";
import type { HandHint } from "./loop";
import styles from "./bean-transfer.module.css";

const HINT: Record<HandHint, string> = {
  none: "손이 보이지 않아요",
  ready: "집게손으로 콩을 집으면 시작해요",
  playing: "",
};

/** 시계·개수·디버그 줄은 루프가 ref 로 직접 고친다. 힌트·소리 상태만 React 로 바뀐다 */
export function PlayHud({
  mode,
  hint,
  timerRef,
  countRef,
  debugRef,
  muted,
  onToggleMuted,
}: {
  mode: BeanMode;
  hint: HandHint;
  timerRef: RefObject<HTMLParagraphElement | null>;
  countRef: RefObject<HTMLParagraphElement | null>;
  /** D 키 디버그가 켜져 있을 때만 그려진다 */
  debugRef: RefObject<HTMLParagraphElement | null>;
  muted: boolean;
  onToggleMuted: () => void;
}) {
  const showDebug = useStatus((s) => s.showDebug);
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
      {showDebug && <p ref={debugRef} className={styles.debug} />}
      <div className={styles.tools}>
        <button type="button" className={styles.toggle} aria-pressed={!muted} onClick={onToggleMuted}>
          <kbd>M</kbd> 소리
        </button>
      </div>
    </div>
  );
}
