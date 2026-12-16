"use client";

import type { Player } from "@/lib/table-tennis/rules";
import { SPIN_LABEL, type ShotKind } from "@/lib/table-tennis/shot";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./table-tennis.module.css";

export interface MatchResult {
  winner: Player;
  score: Record<Player, number>;
  longestRally: number;
  fastestKmh: number;
  kinds: Record<ShotKind, number>;
}

const TEXT = defineText({
  ko: {
    won: "이겼어요!",
    lost: "졌어요",
    longestRally: "가장 긴 랠리",
    rally: (n: number) => `${n}번`,
    fastest: "가장 빠른 공",
    retry: "다시 하기",
    change: "설정 바꾸기",
  },
  en: {
    won: "You won!",
    lost: "You lost",
    longestRally: "Longest rally",
    rally: (n: number) => `${n} ${n === 1 ? "hit" : "hits"}`,
    fastest: "Fastest ball",
    retry: "Play again",
    change: "Change settings",
  },
});

const KIND_ORDER: ShotKind[] = ["topspin", "backspin", "sidespin", "drive", "block"];

/** 경기 결과: 승패·점수·기록, 다시 하기(같은 설정)·설정 바꾸기 */
export function Result({ result, onRetry, onChange }: { result: MatchResult; onRetry: () => void; onChange: () => void }) {
  const won = result.winner === "player";
  const locale = useLocale();
  const t = TEXT[locale];
  return (
    <div className={styles.result}>
      <p className={styles.resultTitle} data-won={won ? "" : undefined}>
        {won ? t.won : t.lost}
      </p>
      <p className={styles.resultScore}>
        {result.score.player} : {result.score.opp}
      </p>
      <dl className={styles.stats}>
        <div>
          <dt>{t.longestRally}</dt>
          <dd>{t.rally(result.longestRally)}</dd>
        </div>
        <div>
          <dt>{t.fastest}</dt>
          <dd>{Math.round(result.fastestKmh)} km/h</dd>
        </div>
      </dl>
      <dl className={styles.kinds}>
        {KIND_ORDER.map((k) => (
          <div key={k}>
            <dt>{SPIN_LABEL[locale][k]}</dt>
            <dd>{result.kinds[k]}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={onRetry} autoFocus>
          <kbd>R</kbd> {t.retry}
        </button>
        <button type="button" className={styles.secondary} onClick={onChange}>
          {t.change}
        </button>
      </div>
    </div>
  );
}
