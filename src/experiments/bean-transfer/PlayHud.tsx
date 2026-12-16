"use client";

import type { RefObject } from "react";
import { defineText } from "@/lib/i18n";
import { useLocale, useText } from "@/lib/i18n/react";
import type { BeanMode } from "@/lib/rank/types";
import { useStatus } from "@/lib/status-store";
import type { Layout } from "./layout";
import { beanCount, type HandHint } from "./loop";
import styles from "./bean-transfer.module.css";

const TEXT = defineText({
  ko: {
    hint: { none: "손이 보이지 않아요", ready: "집게손으로 콩을 집으면 시작해요", playing: "" } satisfies Record<HandHint, string>,
    sound: "소리",
  },
  en: {
    hint: { none: "Can't see your hand", ready: "Pinch a bean to start", playing: "" },
    sound: "Sound",
  },
});

/** 시계·개수·디버그 줄은 루프가 ref 로 직접 고친다. 힌트·소리 상태만 React 로 바뀐다 */
export function PlayHud({
  mode,
  bounds,
  zoneRef,
  hint,
  timerRef,
  countRef,
  debugRef,
  muted,
  onToggleMuted,
}: {
  mode: BeanMode;
  hint: HandHint;
  /** 놀이 영역(px). 흐린 테두리로 그리고, 집기 링이 변에 닿으면 루프가 ref 로 밝힌다 */
  bounds: Layout["bounds"];
  zoneRef: RefObject<HTMLDivElement | null>;
  timerRef: RefObject<HTMLParagraphElement | null>;
  countRef: RefObject<HTMLParagraphElement | null>;
  /** D 키 디버그가 켜져 있을 때만 그려진다 */
  debugRef: RefObject<HTMLParagraphElement | null>;
  muted: boolean;
  onToggleMuted: () => void;
}) {
  const showDebug = useStatus((s) => s.showDebug);
  const locale = useLocale();
  const t = useText(TEXT);
  return (
    <div className={styles.hud}>
      <div
        ref={zoneRef}
        className={styles.zone}
        style={{ left: bounds.x0, top: bounds.y0, width: bounds.x1 - bounds.x0, height: bounds.y1 - bounds.y0 }}
        aria-hidden
      />
      <div className={styles.readout}>
        <p ref={timerRef} className={styles.timer}>
          {mode === "time10" ? "00:00.00" : "00:30.00"}
        </p>
        <p ref={countRef} className={styles.count}>
          {mode === "time10" ? "0 / 10" : beanCount(0, locale)}
        </p>
      </div>
      {/* 빈 줄이어도 자리를 차지해 아래가 흔들리지 않는다 */}
      <p className={styles.hint} aria-live="polite">
        {t.hint[hint]}
      </p>
      {showDebug && <p ref={debugRef} className={styles.debug} />}
      <div className={styles.tools}>
        <button type="button" className={styles.toggle} aria-pressed={!muted} onClick={onToggleMuted}>
          <kbd>M</kbd> {t.sound}
        </button>
      </div>
    </div>
  );
}
