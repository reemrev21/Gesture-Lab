"use client";

import { useEffect } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { defineText } from "@/lib/i18n";
import { MODE_LABEL, type BeanMode } from "@/lib/rank/types";
import styles from "./bean-transfer.module.css";
import { useLocale, useText } from "@/lib/i18n/react";

const MODES: { mode: BeanMode; key: string }[] = [
  { mode: "time10", key: "1" },
  { mode: "count30", key: "2" },
];

const TEXT = defineText({
  ko: {
    pick: "방식을 고르세요",
    blurb: { time10: "10알을 가장 빨리", count30: "30초 안에 가장 많이" } satisfies Record<BeanMode, string>,
  },
  en: {
    pick: "Choose a mode",
    blurb: { time10: "Move 10 beans, fastest wins", count30: "Most beans in 30 seconds" },
  },
});

/** 방식 고르기: 카드 두 장. 클릭 또는 숫자 키 1·2 */
export function ModeSelect({ onSelect }: { onSelect: (mode: BeanMode) => void }) {
  const locale = useLocale();
  const t = useText(TEXT);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const hit = MODES.find((m) => m.key === e.key);
      if (hit) onSelect(hit.mode);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSelect]);

  return (
    <div className={styles.select}>
      <p className={styles.selectLabel}>{t.pick}</p>
      <div className={styles.cards}>
        {MODES.map((m) => (
          <button key={m.mode} type="button" className={styles.card} onClick={() => onSelect(m.mode)}>
            <kbd>{m.key}</kbd>
            <strong>{MODE_LABEL[locale][m.mode]}</strong>
            <span>{t.blurb[m.mode]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
