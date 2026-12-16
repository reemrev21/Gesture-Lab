"use client";

import { useState, type FormEvent } from "react";
import { defineText } from "@/lib/i18n";
import { describeScore, encodeCount30, normalizeNick } from "@/lib/rank/score";
import { MODE_LABEL, NICK_MAX, type BeanMode, type SubmitResponse } from "@/lib/rank/types";
import type { GameResult } from "./game";
import { describeFailure, isRankable, NICK_STORAGE_KEY, submitResult, toSubmitBody, type FailReason } from "./rank-client";
import styles from "./bean-transfer.module.css";
import { useLocale, useText } from "@/lib/i18n/react";

const TEXT = defineText({
  ko: {
    nickname: "닉네임",
    sending: "올리는 중…",
    submit: "랭킹에 올리기",
    skip: "건너뛰기",
    nickHint: `닉네임은 1~${NICK_MAX}자`,
    standing: (rank: number, total: number) => `내 등수 ${rank}위 / 전체 ${total}명`,
    notBest: (now: string, best: string) => `이번 기록 ${now} · 내 최고 ${best}`,
    resend: "다시 올려 보기",
    replay: "다시 하기",
    changeMode: "방식 바꾸기",
  },
  en: {
    nickname: "Nickname",
    sending: "Submitting…",
    submit: "Submit to leaderboard",
    skip: "Skip",
    nickHint: `Nickname must be 1–${NICK_MAX} characters`,
    standing: (rank: number, total: number) => `You're #${rank} of ${total} ${total === 1 ? "player" : "players"}`,
    notBest: (now: string, best: string) => `This run ${now} · Your best ${best}`,
    resend: "Try submitting again",
    replay: "Play again",
    changeMode: "Change mode",
  },
});

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

function readNick(): string {
  try {
    return localStorage.getItem(NICK_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeNick(nick: string): void {
  try {
    localStorage.setItem(NICK_STORAGE_KEY, nick);
  } catch {
    // 저장소가 막혀 있으면 이번만 입력한다
  }
}

/** 서버에 보내는 값과 같은 정수 점수 (time10: ms, count30: encodeCount30) */
function scoreOf(result: GameResult): number {
  return result.mode === "time10" ? Math.round(result.ms) : encodeCount30(result.count, Math.round(result.lastInMs));
}

/** 한 판 결과: 큰 숫자 → 닉네임 입력·올리기 → 상위 10 과 내 등수 */
export function Result({
  mode,
  result,
  onRetry,
  onChangeMode,
}: {
  mode: BeanMode;
  result: GameResult;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  const locale = useLocale();
  const t = useText(TEXT);
  // 서버가 받지 않을 기록(0알, 10분 초과)은 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() => (isRankable(mode, result) ? { kind: "enter" } : { kind: "failed", reason: "invalid" }));
  const [nick, setNick] = useState(readNick);
  const normalized = normalizeNick(nick);
  const score = scoreOf(result);
  const failure = step.kind === "failed" ? describeFailure(mode, step.reason, locale) : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!normalized || step.kind === "submitting") return;
    writeNick(normalized);
    setStep({ kind: "submitting" });
    const r = await submitResult(mode, toSubmitBody(normalized, result));
    setStep(r.ok ? { kind: "ranked", nick: normalized, data: r.data } : { kind: "failed", reason: r.reason });
  };

  return (
    <div className={styles.result}>
      <p className={styles.resultScore}>{describeScore(mode, score, locale)}</p>
      <p className={styles.resultMode}>{MODE_LABEL[locale][mode]}</p>

      {(step.kind === "enter" || step.kind === "submitting") && (
        <form className={styles.enter} onSubmit={submit}>
          <input
            className={styles.nickInput}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={NICK_MAX * 2}
            placeholder={t.nickname}
            autoFocus
            autoComplete="nickname"
            enterKeyHint="send"
            disabled={step.kind === "submitting"}
            aria-label={t.nickname}
          />
          <button type="submit" className={styles.primary} disabled={!normalized || step.kind === "submitting"}>
            {step.kind === "submitting" ? t.sending : t.submit}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setStep({ kind: "skipped" })}>
            {t.skip}
          </button>
          <p className={styles.note}>{nick && !normalized ? t.nickHint : ""}</p>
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
              {t.resend}
            </button>
          )}
        </>
      )}

      <div className={styles.resultActions}>
        <button type="button" className={styles.primary} onClick={onRetry}>
          {t.replay}
        </button>
        <button type="button" className={styles.secondary} onClick={onChangeMode}>
          <kbd>R</kbd> {t.changeMode}
        </button>
      </div>
    </div>
  );
}
