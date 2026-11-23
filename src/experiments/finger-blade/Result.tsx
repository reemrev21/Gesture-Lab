"use client";

import { useState, type FormEvent } from "react";
import type { GameResult } from "@/lib/blade/game";
import { readNick, submitResult, writeNick, type FailReason } from "@/lib/rank/client";
import { describeScore, normalizeNick } from "@/lib/rank/score";
import { NICK_MAX, type SubmitResponse } from "@/lib/rank/types";
import { isTouchFirst } from "./device";
import { describeFailure, isRankable, toSubmitBody } from "./rank";
import styles from "./finger-blade.module.css";

type Step =
  | { kind: "enter" }
  | { kind: "submitting" }
  | { kind: "ranked"; nick: string; data: SubmitResponse }
  | { kind: "failed"; reason: FailReason }
  | { kind: "skipped" };

/** 한 판 결과: 점수·기록 → 닉네임 입력·올리기 → 상위 10 과 내 등수 */
export function Result({ result, onRetry }: { result: GameResult; onRetry: () => void }) {
  // 0점은 서버가 받지 않으므로 닉네임을 묻지 않고 바로 안내한다
  const [step, setStep] = useState<Step>(() => (isRankable(result.score) ? { kind: "enter" } : { kind: "failed", reason: "invalid" }));
  const [nick, setNick] = useState(readNick);
  // 폰에서 바로 포커스하면 키보드가 올라와 점수를 가린다. 입력칸을 눌렀을 때만 띄운다
  const [autoFocus] = useState(() => !isTouchFirst());
  const normalized = normalizeNick(nick);
  const failure = step.kind === "failed" ? describeFailure(step.reason) : null;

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
      <p className={styles.resultScore}>{describeScore("blade", result.score)}</p>
      <dl className={styles.stats}>
        <div>
          <dt>벤 과일</dt>
          <dd>{result.fruits}개</dd>
        </div>
        <div>
          <dt>최고 콤보</dt>
          <dd>{result.maxCombo}</dd>
        </div>
        <div>
          <dt>피버</dt>
          <dd>{result.fevers}번</dd>
        </div>
      </dl>

      {(step.kind === "enter" || step.kind === "submitting") && (
        <form className={styles.enter} onSubmit={submit}>
          <input
            className={styles.nickInput}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            maxLength={NICK_MAX * 2}
            placeholder="닉네임"
            autoFocus={autoFocus}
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
                <span>{describeScore("blade", e.score)}</span>
              </li>
            ))}
          </ol>
          <p className={styles.standing}>
            내 등수 {step.data.rank}위 / 전체 {step.data.total}명
          </p>
          {!step.data.updated && (
            <p className={styles.note}>
              이번 기록 {describeScore("blade", result.score)} · 내 최고 {describeScore("blade", step.data.best)}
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
      </div>
    </div>
  );
}
