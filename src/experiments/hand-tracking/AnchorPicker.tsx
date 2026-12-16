"use client";

import { useEffect } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import labStyles from "@/components/lab/lab.module.css";
import { CURSOR_ANCHOR_CHOICES } from "@/lib/cursor";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import styles from "./anchor-picker.module.css";

const TEXT = defineText({
  ko: { group: "커서 기준점", label: "기준점" },
  en: { group: "Cursor anchor", label: "Anchor" },
});

/** 커서 기준점 고르기. 버튼이나 1·2·3 키로 바꾸면 커서가 그 점을 따라간다. */
export function AnchorPicker() {
  const current = useStatus((s) => s.cursorAnchor);
  const locale = useLocale();
  const t = TEXT[locale];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const choice = CURSOR_ANCHOR_CHOICES[Number(e.key) - 1];
      if (choice) useStatus.getState().setCursorAnchor(choice.anchor);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={styles.picker} role="group" aria-label={t.group}>
      <span className={styles.label}>{t.label}</span>
      {CURSOR_ANCHOR_CHOICES.map(({ anchor, label }, i) => (
        <button
          key={anchor}
          type="button"
          className={labStyles.toggle}
          aria-pressed={current === anchor}
          onClick={() => useStatus.getState().setCursorAnchor(anchor)}
        >
          <kbd>{i + 1}</kbd> {label[locale]}
        </button>
      ))}
    </div>
  );
}
