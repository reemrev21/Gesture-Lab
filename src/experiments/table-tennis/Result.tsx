"use client";

import type { Player } from "@/lib/table-tennis/rules";
import { SPIN_LABEL, type ShotKind } from "@/lib/table-tennis/shot";
import styles from "./table-tennis.module.css";

export interface MatchResult {
  winner: Player;
  score: Record<Player, number>;
  longestRally: number;
  fastestKmh: number;
  kinds: Record<ShotKind, number>;
}

const KIND_ORDER: ShotKind[] = ["topspin", "backspin", "sidespin", "drive", "block"];

/** 경기 결과: 승패·점수·기록, 다시 하기(같은 설정)·설정 바꾸기 */
export function Result({ result, onRetry, onChange }: { result: MatchResult; onRetry: () => void; onChange: () => void }) {
  const won = result.winner === "player";
  return (
    <div className={styles.result}>
      <p className={styles.resultTitle} data-won={won ? "" : undefined}>
        {won ? "이겼어요!" : "졌어요"}
      </p>
      <p className={styles.resultScore}>
        {result.score.player} : {result.score.opp}
      </p>
      <dl className={styles.stats}>
        <div>
          <dt>가장 긴 랠리</dt>
          <dd>{result.longestRally}번</dd>
        </div>
        <div>
          <dt>가장 빠른 공</dt>
          <dd>{Math.round(result.fastestKmh)} km/h</dd>
        </div>
      </dl>
      <dl className={styles.kinds}>
        {KIND_ORDER.map((k) => (
          <div key={k}>
            <dt>{SPIN_LABEL[k]}</dt>
            <dd>{result.kinds[k]}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={onRetry} autoFocus>
          <kbd>R</kbd> 다시 하기
        </button>
        <button type="button" className={styles.secondary} onClick={onChange}>
          설정 바꾸기
        </button>
      </div>
    </div>
  );
}
