"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DEFAULT_LOCALE, defineText, INTL_LOCALE, type Locale } from "@/lib/i18n";
import { useLocale, useText } from "@/lib/i18n/react";
import { NICKNAME_MAX, normalizeNickname, type LeaderboardEntry } from "@/lib/smash/record";
import type { RunSummary } from "@/lib/smash/run";
import { RANKING_ERROR, fetchTop } from "./records-client";
import styles from "./monitor-smash.module.css";

export const NICKNAME_STORAGE_KEY = "monitor-smash:nickname";

const TEXT = defineText({
  ko: {
    seconds: (s: string) => `${s}초`,
    title: "모니터를 다 부쉈어요",
    punches: "펀치",
    hits: (n: string) => `${n}번`,
    bestPower: "최고 타격력",
    nickname: "닉네임",
    nicknamePlaceholder: `1~${NICKNAME_MAX}자`,
    sending: "올리는 중…",
    sent: "등록했어요",
    retry: "다시 시도",
    submit: "랭킹에 올리기",
    submitFailed: "등록하지 못했어요.",
    nicknameHint: `닉네임은 앞뒤 공백 없이 1~${NICKNAME_MAX}자로 적어 주세요.`,
    placed: (rank: string) => `${rank}위로 올렸어요.`,
    replay: "다시 하기",
    board: "랭킹",
    top: "상위 50",
    boardFailed: "랭킹을 불러오지 못했어요.",
    boardLoading: "랭킹을 불러오는 중…",
    boardEmpty: "아직 기록이 없어요. 첫 기록을 올려 보세요.",
    rank: "순위",
    time: "기록",
    myRank: (rank: string) => `내 기록: ${rank}위`,
  },
  en: {
    seconds: (s: string) => `${s}s`,
    title: "Monitor destroyed",
    punches: "Punches",
    hits: (n: string) => n,
    bestPower: "Hardest punch",
    nickname: "Nickname",
    nicknamePlaceholder: `1–${NICKNAME_MAX} characters`,
    sending: "Submitting…",
    sent: "Submitted",
    retry: "Try again",
    submit: "Submit to leaderboard",
    submitFailed: "Couldn't submit.",
    nicknameHint: `Nickname must be 1–${NICKNAME_MAX} characters with no leading or trailing spaces.`,
    placed: (rank: string) => `You placed #${rank}.`,
    replay: "Play again",
    board: "Leaderboard",
    top: "Top 50",
    boardFailed: "Couldn't load the leaderboard.",
    boardLoading: "Loading leaderboard…",
    boardEmpty: "No records yet. Be the first!",
    rank: "Rank",
    time: "Time",
    myRank: (rank: string) => `Your rank: #${rank}`,
  },
});

const secFmt = {
  ko: new Intl.NumberFormat(INTL_LOCALE.ko, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  en: new Intl.NumberFormat(INTL_LOCALE.en, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
};

/** 기록 시간 표기: `12.34초` (영어는 `12.34s`) */
export function formatSeconds(ms: number, locale: Locale = DEFAULT_LOCALE): string {
  return TEXT[locale].seconds(secFmt[locale].format(Number.isFinite(ms) ? Math.max(0, ms) / 1000 : 0));
}

function readNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_STORAGE_KEY, nickname);
  } catch {
    // 저장소가 막혀 있으면 이번 판만 쓴다
  }
}

export interface ResultPanelProps {
  summary: RunSummary;
  onSubmit(nickname: string, submitId: string): Promise<{ rank: number; entries: LeaderboardEntry[]; entry: LeaderboardEntry }>;
  onReplay(): void;
}

type Submit =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "error"; message: string }
  | { kind: "done"; rank: number; entry: LeaderboardEntry };

/** 판이 끝난 뒤: 기록 → 닉네임 등록 → 상위 50 랭킹 */
export function ResultPanel({ summary, onSubmit, onReplay }: ResultPanelProps) {
  const locale = useLocale();
  const t = useText(TEXT);
  const numFmt = new Intl.NumberFormat(INTL_LOCALE[locale]);
  const [nickname, setNickname] = useState(readNickname);
  const [submit, setSubmit] = useState<Submit>({ kind: "idle" });
  /** null 이면 아직 불러오는 중 */
  const [board, setBoard] = useState<LeaderboardEntry[] | null>(null);
  const [boardFailed, setBoardFailed] = useState(false);
  // 상태 갱신은 다음 렌더에야 버튼을 끄므로, 연타는 ref 로 바로 막는다.
  const sendingRef = useRef(false);
  const doneRef = useRef(false);
  // 판마다 한 번 만든다. 재시도에도 같은 값을 보내 서버가 중복 등록을 막는다. 다시 하기는 새 판이라 패널이 다시 만들어진다.
  const submitIdRef = useRef<string | null>(null);

  // 결과 화면이 열리면 지금 랭킹을 미리 보여 준다. 등록 응답이 먼저 오면 그것을 쓴다.
  useEffect(() => {
    let alive = true;
    fetchTop(undefined, locale)
      .then((entries) => {
        if (alive && !doneRef.current) setBoard(entries);
      })
      .catch(() => {
        if (alive && !doneRef.current) setBoardFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [locale]);

  const normalized = normalizeNickname(nickname);
  const sending = submit.kind === "sending";
  const done = submit.kind === "done";

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (normalized === null || sendingRef.current || doneRef.current) return;
    sendingRef.current = true;
    writeNickname(normalized);
    setSubmit({ kind: "sending" });
    try {
      submitIdRef.current ??= crypto.randomUUID();
      const r = await onSubmit(normalized, submitIdRef.current);
      // 같은 판은 한 번만 올린다: 성공한 뒤에는 버튼을 다시 켜지 않는다.
      doneRef.current = true;
      setBoard(r.entries);
      setBoardFailed(r.entries.length === 0);
      setSubmit({ kind: "done", rank: r.rank, entry: r.entry });
    } catch (err) {
      setSubmit({ kind: "error", message: err instanceof Error && err.message ? err.message : RANKING_ERROR[locale] });
    } finally {
      sendingRef.current = false;
    }
  };

  const myId = done ? submit.entry.id : null;
  const meInBoard = myId !== null && (board ?? []).some((row) => row.id === myId);
  const showHint = nickname.trim() !== "" && normalized === null;

  return (
    <div className={styles.result} role="dialog" aria-modal="false" aria-labelledby="smash-result-title">
      <div className={styles.card}>
        <section className={styles.summary}>
          <p id="smash-result-title" className={styles.eyebrow}>
            {t.title}
          </p>
          <p className={styles.time}>{formatSeconds(summary.timeMs, locale)}</p>
          <dl className={styles.stats}>
            <div>
              <dt>{t.punches}</dt>
              <dd>{t.hits(numFmt.format(summary.hits))}</dd>
            </div>
            <div>
              <dt>{t.bestPower}</dt>
              <dd>{numFmt.format(Math.round(summary.bestPowerN))} N</dd>
            </div>
          </dl>

          <form className={styles.form} onSubmit={send}>
            <label className={styles.eyebrow} htmlFor="smash-nickname">
              {t.nickname}
            </label>
            <div className={styles.field}>
              {/* maxLength 는 UTF-16 단위로 세므로 쓰지 않는다. 길이는 normalizeNickname(코드 포인트)으로 확인한다. */}
              <input
                id="smash-nickname"
                className={styles.input}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={t.nicknamePlaceholder}
                autoComplete="nickname"
                enterKeyHint="send"
                spellCheck={false}
                disabled={sending || done}
              />
              <button type="submit" className={styles.primary} disabled={normalized === null || sending || done}>
                {sending ? t.sending : done ? t.sent : submit.kind === "error" ? t.retry : t.submit}
              </button>
            </div>
            {submit.kind === "error" ? (
              <p className={styles.error} role="alert">
                {t.submitFailed} {submit.message}
              </p>
            ) : (
              <p className={styles.note}>
                {showHint ? t.nicknameHint : done ? t.placed(numFmt.format(submit.rank)) : ""}
              </p>
            )}
          </form>

          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={onReplay}>
              {t.replay}
            </button>
          </div>
        </section>

        <section className={styles.boardBox} aria-label={t.board}>
          <p className={styles.boardTitle}>
            {t.board} <small>{t.top}</small>
          </p>
          <div className={styles.boardScroll}>
            {board === null ? (
              <p className={styles.note}>{boardFailed ? t.boardFailed : t.boardLoading}</p>
            ) : board.length === 0 ? (
              <p className={styles.note}>{boardFailed ? t.boardFailed : t.boardEmpty}</p>
            ) : (
              <table className={styles.board}>
                <thead>
                  <tr>
                    <th className={styles.num}>{t.rank}</th>
                    <th>{t.nickname}</th>
                    <th className={styles.num}>{t.time}</th>
                    <th className={styles.num}>{t.punches}</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((row, i) => (
                    <tr key={row.id} data-me={row.id === myId || undefined}>
                      <td className={styles.num}>{i + 1}</td>
                      <td className={styles.nick}>
                        <bdi>{row.nickname}</bdi>
                      </td>
                      <td className={styles.num}>{formatSeconds(row.timeMs, locale)}</td>
                      <td className={styles.num}>{numFmt.format(row.hits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {done && !meInBoard && <p className={styles.myRank}>{t.myRank(numFmt.format(submit.rank))}</p>}
        </section>
      </div>
    </div>
  );
}
