"use client";

import { useState, type FormEvent } from "react";
import { readNick, submitResult, writeNick, type FailReason } from "@/lib/rank/client";
import { describeScore, normalizeNick } from "@/lib/rank/score";
import { MODE_LABEL, NICK_MAX, type PuzzleMode, type SubmitResponse } from "@/lib/rank/types";
import { type Painting, PAINTING_CREDIT } from "./paintings";
import { describePuzzleFailure, isPuzzleRankable, toPuzzleBody } from "./rank";
import styles from "./masterpiece-puzzle.module.css";

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

/** 완성 뒤 오른쪽 패널: 작품 정보 → 기록 → 닉네임 입력·올리기 → 상위 10 과 내 등수 */
export function Result({
  mode,
  ms,
  painting,
  onRetry,
  onChangeMode,
}: {
  mode: PuzzleMode;
  ms: number;
  painting: Painting;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  // 서버가 받지 않을 기록(너무 빠름, 60분 초과)은 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() =>
    isPuzzleRankable(mode, ms) ? { kind: "enter" } : { kind: "failed", reason: "invalid" },
  );
  const [nick, setNick] = useState(readNick);
  const normalized = normalizeNick(nick);
  const score = Math.round(ms);
  const failure = step.kind === "failed" ? describePuzzleFailure(mode, step.reason) : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!normalized || step.kind === "submitting") return;
    writeNick(normalized);
    setStep({ kind: "submitting" });
    const r = await submitResult(mode, toPuzzleBody(normalized, ms));
    setStep(r.ok ? { kind: "ranked", nick: normalized, data: r.data } : { kind: "failed", reason: r.reason });
  };

  return (
    <aside className={styles.result} aria-label="완성">
      <div className={styles.work}>
        <p className={styles.workTitle}>{painting.title}</p>
        <p className={styles.workMeta}>
          {painting.artist} · {painting.year}
        </p>
        <p className={styles.workOriginal} lang="und">
          {painting.originalTitle}
        </p>
      </div>

      <p className={styles.resultScore}>{describeScore(mode, score)}</p>
      <p className={styles.resultMode}>{MODE_LABEL[mode]}</p>

      {(step.kind === "enter" || step.kind === "submitting") && (
        <form className={styles.enter} onSubmit={submit}>
          <input
            className={styles.nickInput}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={NICK_MAX * 2}
            placeholder="닉네임"
            autoFocus
            autoComplete="nickname"
            enterKeyHint="send"
            disabled={step.kind === "submitting"}
            aria-label="닉네임"
          />
          <button type="submit" className={styles.primary} disabled={!normalized || step.kind === "submitting"}>
            {step.kind === "submitting" ? "올리는 중…" : "랭킹에 올리기"}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setStep({ kind: "skipped" })}>
            건너뛰기
          </button>
          <p className={styles.note}>{nick && !normalized ? `닉네임은 1~${NICK_MAX}자` : ""}</p>
        </form>
      )}

      {step.kind === "ranked" && (
        <>
          <ol className={styles.board}>
            {step.data.top.map((e) => (
              <li key={e.nick} className={e.nick === step.nick ? styles.me : undefined}>
                <span>{e.rank}</span>
                <span className={styles.nick}>{e.nick}</span>
                <span>{describeScore(mode, e.score)}</span>
              </li>
            ))}
          </ol>
          <p className={styles.standing}>
            내 등수 {step.data.rank}위 / 전체 {step.data.total}명
          </p>
          {!step.data.updated && (
            <p className={styles.note}>
              이번 기록 {describeScore(mode, score)} · 내 최고 {describeScore(mode, step.data.best)}
            </p>
          )}
        </>
      )}

      {failure && (
        <>
          <p className={styles.note}>{failure.message}</p>
          {failure.retry && (
            <button type="button" className={styles.secondary} onClick={() => setStep({ kind: "enter" })}>
              다시 올려 보기
            </button>
          )}
        </>
      )}

      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={onRetry}>
          다시 하기
        </button>
        <button type="button" className={styles.secondary} onClick={onChangeMode}>
          <kbd>R</kbd> 조각 수 바꾸기
        </button>
      </div>

      <p className={styles.credit}>
        <a href={painting.commonsUrl} target="_blank" rel="noreferrer">
          {PAINTING_CREDIT}
        </a>
      </p>
    </aside>
  );
}
