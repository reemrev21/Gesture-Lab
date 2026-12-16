"use client";

import { useEffect } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import labStyles from "@/components/lab/lab.module.css";
import { CURSOR_ANCHOR_CHOICES } from "@/lib/cursor";
import { useStatus } from "@/lib/status-store";
import styles from "./anchor-picker.module.css";

/** 커서 기준점 고르기. 버튼이나 1·2·3 키로 바꾸면 커서가 그 점을 따라간다. */
export function AnchorPicker() {
  const current = useStatus((s) => s.cursorAnchor);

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
    <div className={styles.picker} role="group" aria-label="커서 기준점">
      <span className={styles.label}>기준점</span>
      {CURSOR_ANCHOR_CHOICES.map(({ anchor, label }, i) => (
        <button
          key={anchor}
          type="button"
          className={labStyles.toggle}
          aria-pressed={current === anchor}
          onClick={() => useStatus.getState().setCursorAnchor(anchor)}
        >
          <kbd>{i + 1}</kbd> {label}
        </button>
      ))}
    </div>
  );
}
