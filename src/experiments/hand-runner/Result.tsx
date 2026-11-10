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
  const { mode } = result;
  // 0 은 서버가 받지 않으므로 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() => (isRankable(result) ? { kind: "enter" } : { kind: "failed", reason: "invalid" }));
  const [nick, setNick] = useState(readNick);
  const normalized = normalizeNick(nick);
  const failure = step.kind === "failed" ? describeFailure(mode, step.reason) : null;
  const badge = result.newRecord ? "NEW RECORD" : result.firstRecord ? "첫 기록" : null;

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
    const card = shareCard(result, step.kind === "ranked" ? step.nick : null, new Date());
    downloadShareImage(card, `hand-runner-${mode}-${result.value}.png`);
  };

  return (
    <div className={styles.result}>
      <p className={styles.resultMode}>{MODE_LABEL[mode]}</p>
      {badge && <RecordBurst label={badge} at="result" />}
      <p className={styles.resultScore}>{describeScore(mode, result.value)}</p>
      <dl className={styles.stats}>
        {mode === "runnerEndless" && (
          <div>
            <dt>보너스 점수</dt>
            <dd>{result.score.toLocaleString("ko-KR")}</dd>
          </div>
        )}
        <div>
          <dt>최대 콤보</dt>
          <dd>{result.maxCombo}</dd>
        </div>
      </dl>
      <p className={styles.tally}>
        피하기 {result.tally.dodged} · 열기 {result.tally.opened} · 충돌 {result.tally.crashed}
      </p>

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
              이번 기록 {describeScore(mode, result.value)} · 내 최고 {describeScore(mode, step.data.best)}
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
          <kbd>R</kbd> 다시 하기
        </button>
        <button type="button" className={styles.secondary} onClick={saveImage}>
          이미지 저장
        </button>
        <button type="button" className={styles.secondary} onClick={onChangeMode}>
          방식 바꾸기
        </button>
      </div>
    </div>
  );
}
