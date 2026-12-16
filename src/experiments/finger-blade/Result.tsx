"use client";

import { useState, type FormEvent } from "react";
import type { GameResult } from "@/lib/blade/game";
import { defineText } from "@/lib/i18n";
import { useLocale, useText } from "@/lib/i18n/react";
import { readNick, submitResult, writeNick, type FailReason } from "@/lib/rank/client";
import { describeScore, normalizeNick } from "@/lib/rank/score";
import { NICK_MAX, type SubmitResponse } from "@/lib/rank/types";
import { isTouchFirst } from "./device";
import { describeFailure, isRankable, toSubmitBody } from "./rank";
import styles from "./finger-blade.module.css";

const TEXT = defineText({
  ko: {
    fruits: "벤 과일",
    fruitCount: (n: number) => `${n}개`,
    maxCombo: "최고 콤보",
    fevers: "피버",
    feverCount: (n: number) => `${n}번`,
    nickname: "닉네임",
    sending: "올리는 중…",
    submit: "랭킹에 올리기",
    skip: "건너뛰기",
    nickHint: `닉네임은 1~${NICK_MAX}자`,
    standing: (rank: number, total: number) => `내 등수 ${rank}위 / 전체 ${total}명`,
    notBest: (now: string, best: string) => `이번 기록 ${now} · 내 최고 ${best}`,
    resend: "다시 올려 보기",
    replay: "다시 하기",
  },
  en: {
    fruits: "Fruit sliced",
    fruitCount: (n: number) => `${n}`,
    maxCombo: "Best combo",
    fevers: "Fevers",
    feverCount: (n: number) => `${n}`,
    nickname: "Nickname",
    sending: "Submitting…",
    submit: "Submit to leaderboard",
    skip: "Skip",
    nickHint: `Nickname must be 1–${NICK_MAX} characters`,
    standing: (rank: number, total: number) => `You're #${rank} of ${total} ${total === 1 ? "player" : "players"}`,
    notBest: (now: string, best: string) => `This run ${now} · Your best ${best}`,
    resend: "Try submitting again",
    replay: "Play again",
  },
});

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

/** 한 판 결과: 점수·기록 → 닉네임 입력·올리기 → 상위 10 과 내 등수 */
export function Result({ result, onRetry }: { result: GameResult; onRetry: () => void }) {
  const locale = useLocale();
  const t = useText(TEXT);
  // 0점은 서버가 받지 않으므로 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() => (isRankable(result.score) ? { kind: "enter" } : { kind: "failed", reason: "invalid" }));
  const [nick, setNick] = useState(readNick);
  // 폰에서 바로 포커스하면 키보드가 올라와 점수를 가린다. 입력칸을 눌렀을 때만 띄운다
  const [autoFocus] = useState(() => !isTouchFirst());
  const normalized = normalizeNick(nick);
  const failure = step.kind === "failed" ? describeFailure(step.reason, locale) : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!normalized || step.kind === "submitting") return;
    writeNick(normalized);
    setStep({ kind: "submitting" });
    const r = await submitResult("blade", toSubmitBody(normalized, result.score));
    setStep(r.ok ? { kind: "ranked", nick: normalized, data: r.data } : { kind: "failed", reason: r.reason });
  };

  return (
    <div className={styles.result}>
      <p className={styles.resultScore}>{describeScore("blade", result.score, locale)}</p>
      <dl className={styles.stats}>
        <div>
          <dt>{t.fruits}</dt>
          <dd>{t.fruitCount(result.fruits)}</dd>
        </div>
        <div>
          <dt>{t.maxCombo}</dt>
          <dd>{result.maxCombo}</dd>
        </div>
        <div>
          <dt>{t.fevers}</dt>
          <dd>{t.feverCount(result.fevers)}</dd>
        </div>
      </dl>

      {(step.kind === "enter" || step.kind === "submitting") && (
        <form className={styles.enter} onSubmit={submit}>
          <input
            className={styles.nickInput}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={NICK_MAX * 2}
            placeholder={t.nickname}
            autoFocus={autoFocus}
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
                <span>{describeScore("blade", e.score, locale)}</span>
              </li>
            ))}
          </ol>
          <p className={styles.standing}>
            {t.standing(step.data.rank, step.data.total)}
          </p>
          {!step.data.updated && (
            <p className={styles.note}>
              {t.notBest(describeScore("blade", result.score, locale), describeScore("blade", step.data.best, locale))}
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
          <kbd>R</kbd> {t.replay}
        </button>
      </div>
    </div>
  );
}
