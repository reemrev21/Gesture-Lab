"use client";

import { useState } from "react";
import { DIFF_LABEL, type Difficulty } from "@/lib/table-tennis/constants";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./table-tennis.module.css";

export interface TTSetup {
  difficulty: Difficulty;
}

const DIFFS: Difficulty[] = ["easy", "normal", "hard"];
const TEXT = defineText({
  ko: {
    title: "제스처 탁구",
    difficulty: "난이도",
    start: "시작",
    note: {
      easy: "느린 공, 회전 거의 없음",
      normal: "공이 조금 빨라지고 회전이 섞여요",
      hard: "빠른 공, 강한 회전, 구석을 노려요",
    } as Record<Difficulty, string>,
  },
  en: {
    title: "Gesture Table Tennis",
    difficulty: "Difficulty",
    start: "Start",
    note: {
      easy: "Slow balls, almost no spin",
      normal: "A bit faster, with some spin",
      hard: "Fast balls, heavy spin, aims for the corners",
    },
  },
});

/** 경기 전 고르기: 난이도. 라켓은 어느 손이든 먼저 보인 손이고, 경기 중에 바꿔 쥘 수 있다 */
export function Setup({ initial, onStart }: { initial: TTSetup; onStart: (s: TTSetup) => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const locale = useLocale();
  const t = TEXT[locale];

  return (
    <div className={styles.setup}>
      <h2 className={styles.setupTitle}>{t.title}</h2>

      <fieldset className={styles.group}>
        <legend>{t.difficulty}</legend>
        <div className={styles.choices}>
          {DIFFS.map((d) => (
            <button key={d} type="button" className={styles.choice} aria-pressed={difficulty === d} onClick={() => setDifficulty(d)}>
              {DIFF_LABEL[locale][d]}
            </button>
          ))}
        </div>
        <p className={styles.note}>{t.note[difficulty]}</p>
      </fieldset>

      <button type="button" className={styles.primary} onClick={() => onStart({ difficulty })} autoFocus>
        {t.start}
      </button>
    </div>
  );
}
