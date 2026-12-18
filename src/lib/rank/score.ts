import { DEFAULT_LOCALE, INTL_LOCALE, type Locale } from "../i18n";
import { isPuzzleMode, isRunnerMode, NICK_MAX, PUZZLE_PIECES, RANK_MODES, type BeanMode, type PuzzleMode, type RankMode } from "./types";

/**
 * 점수 부호화·제출 검증. 서버(Route Handler)와 클라이언트가 같이 쓴다. 순수 함수만.
 */

export const LIMITS = {
  time10: { minMs: 3_000, maxMs: 600_000 },
  count30: { minCount: 1, maxCount: 40, maxLastInMs: 30_000 },
  /** 명화 퍼즐: 조각 하나에 1초도 안 걸린 기록과 60분을 넘긴 기록은 받지 않는다 */
  puzzle: { msPerPiece: 1_000, maxMs: 3_600_000 },
  /** 핑거 블레이드: 점수 정수 */
  blade: { minScore: 1, maxScore: 9_999 },
  /** 핸드 러너 30초 챌린지: 점수 정수 */
  runner30: { minScore: 1, maxScore: 40_000 },
  /** 핸드 러너 무한 러닝: 거리(m) 정수 */
  runnerEndless: { minScore: 1, maxScore: 100_000 },
} as const;

const COUNT_UNIT = 1_000_000;

export function isRankMode(v: string): v is RankMode {
  return (RANK_MODES as readonly string[]).includes(v);
}

/** 개수가 우선, 같은 개수면 마지막 콩이 빨리 들어간 쪽이 큰 점수 */
export function encodeCount30(count: number, lastInMs: number): number {
  return count * COUNT_UNIT + (LIMITS.count30.maxLastInMs - lastInMs);
}

export function decodeCount30(score: number): { count: number; lastInMs: number } {
  const count = Math.floor(score / COUNT_UNIT);
  return { count, lastInMs: LIMITS.count30.maxLastInMs - (score - count * COUNT_UNIT) };
}

/** 앞뒤 공백 제거, 연속 공백→하나, 제어 문자(\p{C}) 제거. 코드 포인트 1~NICK_MAX 자가 아니면 null */
export function normalizeNick(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const nick = raw
    .replace(/\p{C}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const length = [...nick].length;
  return length >= 1 && length <= NICK_MAX ? nick : null;
}

export type Validated = { ok: true; nick: string; score: number } | { ok: false; error: string };

function isIntegerIn(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= min && v <= max;
}

function timeRange(mode: BeanMode | PuzzleMode): { minMs: number; maxMs: number } {
  if (!isPuzzleMode(mode)) return LIMITS.time10;
  return { minMs: PUZZLE_PIECES[mode] * LIMITS.puzzle.msPerPiece, maxMs: LIMITS.puzzle.maxMs };
}

/** body 는 JSON.parse 결과 무엇이든 (객체가 아니어도) 받는다 */
export function validateSubmission(mode: RankMode, body: unknown): Validated {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, error: "invalid-body" };
  const b = body as Record<string, unknown>;

  const nick = normalizeNick(b.nick);
  if (nick === null) return { ok: false, error: "invalid-nick" };

  // 핸드 러너: 두 방식 모두 { nick, score }. 아래 시간/개수 분기로 흘러가지 않게 먼저 거른다
  if (isRunnerMode(mode)) {
    const { minScore, maxScore } = LIMITS[mode];
    if (!isIntegerIn(b.score, minScore, maxScore)) return { ok: false, error: "invalid-score" };
    return { ok: true, nick, score: b.score };
  }

  if (mode === "blade") {
    const { minScore, maxScore } = LIMITS.blade;
    if (!isIntegerIn(b.score, minScore, maxScore)) return { ok: false, error: "invalid-score" };
    return { ok: true, nick, score: b.score };
  }

  // count30 이 아니면 모두 시간 기록(ms). 범위만 방식마다 다르다
  if (mode !== "count30") {
    const { minMs, maxMs } = timeRange(mode);
    if (!isIntegerIn(b.ms, minMs, maxMs)) return { ok: false, error: "invalid-score" };
    return { ok: true, nick, score: b.ms };
  }

  const { minCount, maxCount, maxLastInMs } = LIMITS.count30;
  if (!isIntegerIn(b.count, minCount, maxCount)) return { ok: false, error: "invalid-score" };
  if (!isIntegerIn(b.lastInMs, 0, maxLastInMs)) return { ok: false, error: "invalid-score" };
  return { ok: true, nick, score: encodeCount30(b.count, b.lastInMs) };
}

/** 60초 미만 "48.20초", 이상 "3분 12.37초" (초는 두 자리). 영어는 "48.20s", "3m 12.37s" */
export function formatDuration(ms: number, locale: Locale = DEFAULT_LOCALE): string {
  const centis = Math.max(0, Math.round(ms / 10));
  const minutes = Math.floor(centis / 6000);
  const seconds = ((centis % 6000) / 100).toFixed(2);
  if (locale === "en") return minutes === 0 ? `${seconds}s` : `${minutes}m ${seconds.padStart(5, "0")}s`;
  return minutes === 0 ? `${seconds}초` : `${minutes}분 ${seconds.padStart(5, "0")}초`;
}

/**
 * 화면용: time10 "23.41초", count30 "14알", 퍼즐 "3분 12.37초", blade "1,234점", runner30 "12,850점", runnerEndless "2,450m".
 * 영어: "23.41s", "14 beans", "3m 12.37s", "1,234 pts", "12,850 pts", "2,450 m"
 */
export function describeScore(mode: RankMode, score: number, locale: Locale = DEFAULT_LOCALE): string {
  const n = (v: number) => v.toLocaleString(INTL_LOCALE[locale]);
  const en = locale === "en";
  if (mode === "runner30" || mode === "blade") return en ? `${n(score)} pts` : `${n(score)}점`;
  if (mode === "runnerEndless") return en ? `${n(score)} m` : `${n(score)}m`;
  if (mode === "time10") return en ? `${(score / 1000).toFixed(2)}s` : `${(score / 1000).toFixed(2)}초`;
  if (isPuzzleMode(mode)) return formatDuration(score, locale);
  const count = decodeCount30(score).count;
  return en ? `${count} ${count === 1 ? "bean" : "beans"}` : `${count}알`;
}
