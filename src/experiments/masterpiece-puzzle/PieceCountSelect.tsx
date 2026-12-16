"use client";

import { useEffect } from "react";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { MODE_LABEL, type PuzzleMode } from "@/lib/rank/types";
import styles from "./masterpiece-puzzle.module.css";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";

const COUNTS: { mode: PuzzleMode; key: string }[] = [
  { mode: "puzzle9", key: "1" },
  { mode: "puzzle16", key: "2" },
  { mode: "puzzle25", key: "3" },
  { mode: "puzzle36", key: "4" },
];

const TEXT = defineText({
  ko: {
    label: "조각 수를 고르세요. 그림은 판마다 새로 골라져요",
    blurb: {
      puzzle9: "처음이라면 여기서",
      puzzle16: "그림이 조금씩 보여요",
      puzzle25: "붓질을 따라 맞춰요",
      puzzle36: "끝까지 가 보고 싶다면",
    } as Record<PuzzleMode, string>,
  },
  en: {
    label: "Pick a piece count. Each round brings a new painting",
    blurb: {
      puzzle9: "Start here",
      puzzle16: "The picture starts to show",
      puzzle25: "Follow the brushstrokes",
      puzzle36: "Go all the way",
    },
  },
});

/** 조각 수 고르기: 카드 네 장. 클릭 또는 숫자 키 1~4 */
export function PieceCountSelect({ onSelect }: { onSelect: (mode: PuzzleMode) => void }) {
  const locale = useLocale();
  const t = TEXT[locale];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      const hit = COUNTS.find((c) => c.key === key);
      if (hit) onSelect(hit.mode);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSelect]);

  return (
    <div className={styles.select}>
      <p className={styles.selectLabel}>{t.label}</p>
      <div className={styles.cards}>
        {COUNTS.map((c) => (
          <button key={c.mode} type="button" className={styles.card} onClick={() => onSelect(c.mode)}>
            <kbd>{c.key}</kbd>
            <strong>{MODE_LABEL[locale][c.mode]}</strong>
            <span>{t.blurb[c.mode]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
