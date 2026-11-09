"use client";

import { useEffect } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { MODE_LABEL, type BeanMode } from "@/lib/rank/types";
import styles from "./bean-transfer.module.css";

const MODES: { mode: BeanMode; key: string; blurb: string }[] = [
  { mode: "time10", key: "1", blurb: "10알을 가장 빨리" },
  { mode: "count30", key: "2", blurb: "30초 안에 가장 많이" },
];

/** 방식 고르기: 카드 두 장. 클릭 또는 숫자 키 1·2 */
export function ModeSelect({ onSelect }: { onSelect: (mode: BeanMode) => void }) {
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
      <p className={styles.selectLabel}>방식을 고르세요</p>
      <div className={styles.cards}>
        {MODES.map((m) => (
          <button key={m.mode} type="button" className={styles.card} onClick={() => onSelect(m.mode)}>
            <kbd>{m.key}</kbd>
            <strong>{MODE_LABEL[m.mode]}</strong>
            <span>{m.blurb}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
