"use client";

import type { RefObject } from "react";
import { PUZZLE_PIECES, type PuzzleMode } from "@/lib/rank/types";
import { defineText } from "@/lib/i18n";
import { useText } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import type { Rect } from "./layout";
import type { PuzzleHint } from "./loop";
import styles from "./masterpiece-puzzle.module.css";

/** 루프가 내는 안내에 "그림을 못 받음"을 더한다 */
export type HudHint = PuzzleHint | "failed";

const TEXT = defineText({
  ko: {
    hint: {
      loading: "그림을 펼치는 중",
      failed: "그림을 불러오지 못했어요. R 키로 다시 골라 주세요",
      none: "손이 보이지 않아요",
      ready: "집게손으로 조각을 집으면 시작해요",
      playing: "",
    } as Record<HudHint, string>,
    sound: "소리",
  },
  en: {
    hint: {
      loading: "Laying out the painting",
      failed: "Couldn't load the painting. Press R to pick again",
      none: "No hands in view",
      ready: "Pinch a piece to start",
      playing: "",
    },
    sound: "Sound",
  },
});

/** 시계·개수·디버그 줄은 루프가 ref 로 직접 고친다. 안내·소리 상태만 React 로 바뀐다 */
export function PlayHud({
  mode,
  hint,
  bounds,
  timerRef,
  countRef,
  debugRef,
  muted,
  onToggleMuted,
}: {
  mode: PuzzleMode;
  hint: HudHint;
  /** 놀이 영역(px). 그림을 받기 전에는 아직 없다 */
  bounds: Rect | null;
  timerRef?: RefObject<HTMLParagraphElement | null>;
  countRef?: RefObject<HTMLParagraphElement | null>;
  /** D 키 디버그가 켜져 있을 때만 그려진다 */
  debugRef?: RefObject<HTMLParagraphElement | null>;
  muted: boolean;
  onToggleMuted: () => void;
}) {
  const t = useText(TEXT);
  const showDebug = useStatus((s) => s.showDebug);
  return (
    <div className={styles.hud}>
      {bounds && (
        <div
          className={styles.zone}
          style={{ left: bounds.x0, top: bounds.y0, width: bounds.x1 - bounds.x0, height: bounds.y1 - bounds.y0 }}
          aria-hidden
        />
      )}
      <div className={styles.readout}>
        <p ref={timerRef} className={styles.timer}>
          00:00.00
        </p>
        <p ref={countRef} className={styles.count}>
          0 / {PUZZLE_PIECES[mode]}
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
