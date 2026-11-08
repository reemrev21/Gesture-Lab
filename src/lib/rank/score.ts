import { NICK_MAX, RANK_MODES, type RankMode } from "./types";

/**
 * 점수 부호화·제출 검증. 서버(Route Handler)와 클라이언트가 같이 쓴다. 순수 함수만.
 */

export const LIMITS = {
  time10: { minMs: 3_000, maxMs: 600_000 },
  count30: { minCount: 1, maxCount: 40, maxLastInMs: 30_000 },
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

/** body 는 JSON.parse 결과 무엇이든 (객체가 아니어도) 받는다 */
export function validateSubmission(mode: RankMode, body: unknown): Validated {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, error: "invalid-body" };
  const b = body as Record<string, unknown>;

  const nick = normalizeNick(b.nick);
  if (nick === null) return { ok: false, error: "invalid-nick" };

  if (mode === "time10") {
    const { minMs, maxMs } = LIMITS.time10;
    if (!isIntegerIn(b.ms, minMs, maxMs)) return { ok: false, error: "invalid-score" };
    return { ok: true, nick, score: b.ms };
  }

  const { minCount, maxCount, maxLastInMs } = LIMITS.count30;
  if (!isIntegerIn(b.count, minCount, maxCount)) return { ok: false, error: "invalid-score" };
  if (!isIntegerIn(b.lastInMs, 0, maxLastInMs)) return { ok: false, error: "invalid-score" };
  return { ok: true, nick, score: encodeCount30(b.count, b.lastInMs) };
}

/** 화면용: time10 "23.41초", count30 "14알" */
export function describeScore(mode: RankMode, score: number): string {
  if (mode === "time10") return `${(score / 1000).toFixed(2)}초`;
  return `${decodeCount30(score).count}알`;
}
