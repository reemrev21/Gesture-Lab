import { LIMITS, validateSubmission } from "@/lib/rank/score";
import type { RankMode, SubmitBody, SubmitResponse, TopResponse } from "@/lib/rank/types";
import type { GameResult } from "./game";

/** 랭킹 API 호출. 서버로 가는 것은 닉네임과 점수뿐 */

export type FailReason = "unavailable" | "invalid" | "network";
export type RankFetch<T> = { ok: true; data: T } | { ok: false; reason: FailReason };

export const NICK_STORAGE_KEY = "gesture-lab:nick";

/** 503(또는 그 밖의 5xx)→unavailable, 4xx→invalid, 예외·본문 오류→network */
async function request<T>(url: string, init?: RequestInit): Promise<RankFetch<T>> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    return { ok: false, reason: "network" };
  }
  if (res.ok) {
    try {
      return { ok: true, data: (await res.json()) as T };
    } catch {
      return { ok: false, reason: "network" };
    }
  }
  if (res.status >= 400 && res.status < 500) return { ok: false, reason: "invalid" };
  return { ok: false, reason: "unavailable" };
}

export function fetchTop(mode: RankMode): Promise<RankFetch<TopResponse>> {
  return request<TopResponse>(`/api/rank/${mode}`, { cache: "no-store" });
}

export function submitResult(mode: RankMode, body: SubmitBody): Promise<RankFetch<SubmitResponse>> {
  return request<SubmitResponse>(`/api/rank/${mode}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** 게임 시계는 performance.now() 라 소수가 나온다. 서버는 정수만 받으므로 반올림 */
export function toSubmitBody(nick: string, result: GameResult): SubmitBody {
  return result.mode === "time10"
    ? { nick, ms: Math.round(result.ms) }
    : { nick, count: result.count, lastInMs: Math.round(result.lastInMs) };
}

/** 서버 검증(LIMITS)을 통과할 결과인지. 닉네임은 따로 받으므로 자리값을 넣는다. 아니면 닉네임을 묻지 않는다 */
export function isRankable(mode: RankMode, result: GameResult): boolean {
  return validateSubmission(mode, toSubmitBody("-", result)).ok;
}

/** 실패를 화면에 어떻게 보일지. invalid 는 다시 보내도 같은 400 이므로 재시도가 없다 */
export function describeFailure(mode: RankMode, reason: FailReason): { message: string; retry: boolean } {
  if (reason !== "invalid") return { message: "랭킹 서버에 연결할 수 없어요", retry: true };
  const range =
    mode === "time10"
      ? `${LIMITS.time10.minMs / 1000}초~${LIMITS.time10.maxMs / 60_000}분 안의 기록만`
      : `${LIMITS.count30.minCount}알 이상만`;
  return { message: `이 기록은 랭킹에 올릴 수 없어요 (${range})`, retry: false };
}
