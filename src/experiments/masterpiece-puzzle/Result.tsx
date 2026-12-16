"use client";

import { useState, type FormEvent } from "react";
import { readNick, submitResult, writeNick, type FailReason } from "@/lib/rank/client";
import { describeScore, normalizeNick } from "@/lib/rank/score";
import { MODE_LABEL, NICK_MAX, type PuzzleMode, type SubmitResponse } from "@/lib/rank/types";
import { localizePainting, type Painting, paintingCredit } from "./paintings";
import { describePuzzleFailure, isPuzzleRankable, toPuzzleBody } from "./rank";
import styles from "./masterpiece-puzzle.module.css";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

const TEXT = defineText({
  ko: {
    done: "완성",
    nick: "닉네임",
    submitting: "올리는 중…",
    submit: "랭킹에 올리기",
    skip: "건너뛰기",
    nickRule: (max: number) => `닉네임은 1~${max}자`,
    standing: (rank: number, total: number) => `내 등수 ${rank}위 / 전체 ${total}명`,
    notBest: (now: string, best: string) => `이번 기록 ${now} · 내 최고 ${best}`,
    resubmit: "다시 올려 보기",
    retry: "다시 하기",
    changeCount: "조각 수 바꾸기",
  },
  en: {
    done: "Complete",
    nick: "Nickname",
    submitting: "Submitting…",
    submit: "Submit to leaderboard",
    skip: "Skip",
    nickRule: (max: number) => `Nickname must be 1–${max} characters`,
    standing: (rank: number, total: number) => `You're #${rank} of ${total}`,
    notBest: (now: string, best: string) => `This time ${now} · Your best ${best}`,
    resubmit: "Try submitting again",
    retry: "Play again",
    changeCount: "Change piece count",
  },
});

/** 완성 뒤 오른쪽 패널: 작품 정보 → 기록 → 닉네임 입력·올리기 → 상위 10 과 내 등수 */
export function Result({
  mode,
  ms,
  painting: source,
  onRetry,
  onChangeMode,
}: {
  mode: PuzzleMode;
  ms: number;
  painting: Painting;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  const locale = useLocale();
  const t = TEXT[locale];
  const painting = localizePainting(source, locale);
  // 서버가 받지 않을 기록(너무 빠름, 60분 초과)은 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() =>
    isPuzzleRankable(mode, ms) ? { kind: "enter" } : { kind: "failed", reason: "invalid" },
  );
  const [nick, setNick] = useState(readNick);
  const normalized = normalizeNick(nick);
  const score = Math.round(ms);
  const failure = step.kind === "failed" ? describePuzzleFailure(mode, step.reason, locale) : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!normalized || step.kind === "submitting") return;
    writeNick(normalized);
    setStep({ kind: "submitting" });
    const r = await submitResult(mode, toPuzzleBody(normalized, ms));
    setStep(r.ok ? { kind: "ranked", nick: normalized, data: r.data } : { kind: "failed", reason: r.reason });
  };

  return (
    <aside className={styles.result} aria-label={t.done}>
      <div className={styles.work}>
        <p className={styles.workTitle}>{painting.title}</p>
        <p className={styles.workMeta}>
          {painting.artist} · {painting.year}
        </p>
        {/* 영어 제목이 원제와 같으면 (The Fighting Temeraire) 두 번 쓰지 않는다 */}
        {painting.originalTitle !== painting.title && (
          <p className={styles.workOriginal} lang="und">
            {painting.originalTitle}
          </p>
        )}
      </div>

      <p className={styles.resultScore}>{describeScore(mode, score, locale)}</p>
      <p className={styles.resultMode}>{MODE_LABEL[locale][mode]}</p>

      {(step.kind === "enter" || step.kind === "submitting") && (
        <form className={styles.enter} onSubmit={submit}>
          <input
            className={styles.nickInput}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={NICK_MAX * 2}
            placeholder={t.nick}
            autoFocus
            autoComplete="nickname"
            enterKeyHint="send"
            disabled={step.kind === "submitting"}
            aria-label={t.nick}
          />
          <button type="submit" className={styles.primary} disabled={!normalized || step.kind === "submitting"}>
            {step.kind === "submitting" ? t.submitting : t.submit}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setStep({ kind: "skipped" })}>
            {t.skip}
          </button>
          <p className={styles.note}>{nick && !normalized ? t.nickRule(NICK_MAX) : ""}</p>
        </form>
      )}

      {step.kind === "ranked" && (
        <>
          <ol className={styles.board}>
            {step.data.top.map((e) => (
              <li key={e.nick} className={e.nick === step.nick ? styles.me : undefined}>
                <span>{e.rank}</span>
                <span className={styles.nick}>{e.nick}</span>
                <span>{describeScore(mode, e.score, locale)}</span>
              </li>
            ))}
          </ol>
          <p className={styles.standing}>
            {t.standing(step.data.rank, step.data.total)}
          </p>
          {!step.data.updated && (
            <p className={styles.note}>
              {t.notBest(describeScore(mode, score, locale), describeScore(mode, step.data.best, locale))}
            </p>
          )}
        </>
      )}

      {failure && (
        <>
          <p className={styles.note}>{failure.message}</p>
          {failure.retry && (
            <button type="button" className={styles.secondary} onClick={() => setStep({ kind: "enter" })}>
              {t.resubmit}
            </button>
          )}
        </>
      )}

      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={onRetry}>
          {t.retry}
        </button>
        <button type="button" className={styles.secondary} onClick={onChangeMode}>
          <kbd>R</kbd> {t.changeCount}
        </button>
      </div>

      <p className={styles.credit}>
        <a href={painting.commonsUrl} target="_blank" rel="noreferrer">
          {paintingCredit(locale)}
        </a>
      </p>
    </aside>
  );
}
