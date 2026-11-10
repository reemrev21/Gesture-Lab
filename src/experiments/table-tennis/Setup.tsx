"use client";

import { useState } from "react";
import type { Hand } from "@/lib/gesture/two-hand";
import { DIFF_LABEL, type Difficulty } from "@/lib/table-tennis/constants";
import styles from "./table-tennis.module.css";

export interface TTSetup {
  hand: Hand;
  difficulty: Difficulty;
}

export const HAND_LABEL: Record<Hand, string> = { Right: "오른손", Left: "왼손" };
const HANDS: Hand[] = ["Right", "Left"];
const DIFFS: Difficulty[] = ["easy", "normal", "hard"];
const DIFF_NOTE: Record<Difficulty, string> = {
  easy: "느린 공, 회전 거의 없음",
  normal: "공이 조금 빨라지고 회전이 섞여요",
  hard: "빠른 공, 강한 회전, 구석을 노려요",
};

/** 경기 전 고르기: 라켓 쥘 손과 난이도 */
export function Setup({ initial, onStart }: { initial: TTSetup; onStart: (s: TTSetup) => void }) {
  const [hand, setHand] = useState<Hand>(initial.hand);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);

  return (
    <div className={styles.setup}>
      <h2 className={styles.setupTitle}>제스처 탁구</h2>

      <fieldset className={styles.group}>
        <legend>라켓 쥘 손</legend>
        <div className={styles.choices}>
          {HANDS.map((h) => (
            <button key={h} type="button" className={styles.choice} aria-pressed={hand === h} onClick={() => setHand(h)}>
              {HAND_LABEL[h]}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>난이도</legend>
        <div className={styles.choices}>
          {DIFFS.map((d) => (
            <button key={d} type="button" className={styles.choice} aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>
              {DIFF_LABEL[d]}
            </button>
          ))}
        </div>
        <p className={styles.note}>{DIFF_NOTE[difficulty]}</p>
      </fieldset>

      <button type="button" className={styles.primary} onClick={() => onStart({ hand, difficulty })} autoFocus>
        시작
      </button>
    </div>
  );
}
