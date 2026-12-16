"use client";

import { useState, type FormEvent } from "react";
import { readNick, submitResult, writeNick, type FailReason } from "@/lib/rank/client";
import { describeScore, normalizeNick } from "@/lib/rank/score";
import { MODE_LABEL, NICK_MAX, type SubmitResponse } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";
import { describeFailure, isRankable, toSubmitBody } from "./rank";
import { RecordBurst } from "./RecordBurst";
import { downloadShareImage, shareCard } from "./share-image";
import styles from "./hand-runner.module.css";
import { defineText, INTL_LOCALE } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";

const TEXT = defineText({
  ko: {
    first: "첫 기록",
    bonus: "보너스 점수",
    maxCombo: "최대 콤보",
    tally: (dodged: number, opened: number, crashed: number) => `피하기 ${dodged} · 열기 ${opened} · 충돌 ${crashed}`,
    nick: "닉네임",
    submitting: "올리는 중…",
    submit: "랭킹에 올리기",
    skip: "건너뛰기",
    nickRule: (max: number) => `닉네임은 1~${max}자`,
    standing: (rank: number, total: number) => `내 등수 ${rank}위 / 전체 ${total}명`,
    notBest: (now: string, best: string) => `이번 기록 ${now} · 내 최고 ${best}`,
    resubmit: "다시 올려 보기",
    retry: "다시 하기",
    saveImage: "이미지 저장",
    changeMode: "방식 바꾸기",
  },
  en: {
    first: "FIRST RECORD",
    bonus: "Bonus points",
    maxCombo: "Max combo",
    tally: (dodged: number, opened: number, crashed: number) => `Dodged ${dodged} · Opened ${opened} · Crashed ${crashed}`,
    nick: "Nickname",
    submitting: "Submitting…",
    submit: "Submit to leaderboard",
    skip: "Skip",
    nickRule: (max: number) => `Nickname must be 1–${max} characters`,
    standing: (rank: number, total: number) => `You're #${rank} of ${total}`,
    notBest: (now: string, best: string) => `This run ${now} · Your best ${best}`,
    resubmit: "Try submitting again",
    retry: "Play again",
    saveImage: "Save image",
    changeMode: "Change mode",
  },
});

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

/** 한 판 결과: 기록·집계 → 닉네임 입력·올리기 → 상위 10 과 내 등수. 결과 이미지는 내려받기만 한다 */
export function Result({
  result,
  onRetry,
  onChangeMode,
}: {
  result: RunnerResult;
  onRetry: () => void;
  onChangeMode: () => void;
}) {
  const locale = useLocale();
  const t = TEXT[locale];
  const { mode } = result;
  // 0 은 서버가 받지 않으므로 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() => (isRankable(result) ? { kind: "enter" } : { kind: "failed", reason: "invalid" }));
  const [nick, setNick] = useState(readNick);
  const normalized = normalizeNick(nick);
  const failure = step.kind === "failed" ? describeFailure(mode, step.reason, locale) : null;
  const badge = result.newRecord ? "NEW RECORD" : result.firstRecord ? t.first : null;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!normalized || step.kind === "submitting") return;
    writeNick(normalized);
    setStep({ kind: "submitting" });
    const r = await submitResult(mode, toSubmitBody(normalized, result));
    setStep(r.ok ? { kind: "ranked", nick: normalized, data: r.data } : { kind: "failed", reason: r.reason });
  };

  /** 랭킹에 올린 뒤에는 그 닉네임을 넣고, 아니면 닉네임 없이 만든다 */
  const saveImage = () => {
    const card = shareCard(result, step.kind === "ranked" ? step.nick : null, new Date(), locale);
    downloadShareImage(card, `hand-runner-${mode}-${result.value}.png`);
  };

  return (
    <div className={styles.result}>
      <p className={styles.resultMode}>{MODE_LABEL[locale][mode]}</p>
      {badge && <RecordBurst label={badge} at="result" />}
      <p className={styles.resultScore}>{describeScore(mode, result.value, locale)}</p>
      <dl className={styles.stats}>
        {mode === "runnerEndless" && (
          <div>
            <dt>{t.bonus}</dt>
            <dd>{result.score.toLocaleString(INTL_LOCALE[locale])}</dd>
          </div>
        )}
        <div>
          <dt>{t.maxCombo}</dt>
          <dd>{result.maxCombo}</dd>
        </div>
      </dl>
      <p className={styles.tally}>
        {t.tally(result.tally.dodged, result.tally.opened, result.tally.crashed)}
      </p>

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
              {t.notBest(describeScore(mode, result.value, locale), describeScore(mode, step.data.best, locale))}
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
          <kbd>R</kbd> {t.retry}
        </button>
        <button type="button" className={styles.secondary} onClick={saveImage}>
          {t.saveImage}
        </button>
        <button type="button" className={styles.secondary} onClick={onChangeMode}>
          {t.changeMode}
        </button>
      </div>
    </div>
  );
}
