"use client";

import { useEffect, useState } from "react";
import { isTypingTarget } from "@/components/lab/keys";
import { describeScore } from "@/lib/rank/score";
import { MODE_LABEL, type RunnerMode } from "@/lib/rank/types";
import { LOOKS, type RunnerLook } from "@/lib/runner/look";
import { readBest } from "@/lib/runner/records";
import styles from "./hand-runner.module.css";

const MODES: { mode: RunnerMode; key: string; blurb: string; bestLabel: string }[] = [
  { mode: "runner30", key: "1", blurb: "30초 동안 최고 점수", bestLabel: "BEST SCORE" },
  { mode: "runnerEndless", key: "2", blurb: "부딪힐 때까지 최장 거리", bestLabel: "BEST DISTANCE" },
];

/** 방식 고르기: 카드 두 장(클릭 또는 숫자 키 1·2)과 이 브라우저의 내 최고 기록, 그 아래 그래픽 단계(G 로 넘김) */
export function ModeSelect({
  onSelect,
  onPractice,
  look,
  onLook,
}: {
  onSelect: (mode: RunnerMode) => void;
  onPractice?: () => void;
  look: RunnerLook;
  onLook: (look: RunnerLook) => void;
}) {
  // 이 화면이 뜰 때마다 새로 읽는다 (방금 끝낸 판의 기록이 보이게)
  const [best] = useState(() => MODES.map((m) => readBest(m.mode)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const hit = MODES.find((m) => m.key === e.key);
      if (hit) onSelect(hit.mode);
      else if (e.key.toLowerCase() === "g") onLook(LOOKS[(LOOKS.findIndex((l) => l.look === look) + 1) % LOOKS.length].look);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSelect, onLook, look]);

  return (
    <div className={styles.select}>
      <p className={styles.selectLabel}>방식을 고르세요</p>
      <div className={styles.cards}>
        {MODES.map((m, i) => (
          <button key={m.mode} type="button" className={styles.card} onClick={() => onSelect(m.mode)}>
            <kbd>{m.key}</kbd>
            <strong>{MODE_LABEL[m.mode]}</strong>
            <span>{m.blurb}</span>
            <span className={styles.best}>
              <em>{m.bestLabel}</em>
              {best[i] === null ? "기록 없음" : describeScore(m.mode, best[i])}
            </span>
          </button>
        ))}
      </div>
      <div className={styles.looks} role="radiogroup" aria-label="그래픽">
        <span className={styles.looksLabel}>
          그래픽 <kbd>G</kbd>
        </span>
        {LOOKS.map((l) => (
          <button
            key={l.look}
            type="button"
            role="radio"
            aria-checked={l.look === look}
            className={styles.look}
            data-on={l.look === look ? "1" : "0"}
            onClick={() => onLook(l.look)}
          >
            <strong>{l.label}</strong>
            <span>{l.blurb}</span>
          </button>
        ))}
      </div>
      {onPractice && (
        <button type="button" className={styles.secondary} onClick={onPractice}>
          연습 다시 하기
        </button>
      )}
    </div>
  );
}
