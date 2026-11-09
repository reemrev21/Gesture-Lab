import type { RankMode, SubmitBody, SubmitResponse, TopResponse } from "./types";

/** 랭킹 API 호출 (콩 옮기기·명화 퍼즐 공용). 서버로 가는 것은 닉네임과 점수뿐 */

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

/** 마지막으로 쓴 닉네임. 저장소가 막혀 있으면 "" */
export function readNick(): string {
  try {
    return localStorage.getItem(NICK_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeNick(nick: string): void {
  try {
    localStorage.setItem(NICK_STORAGE_KEY, nick);
  } catch {
    // 저장소가 막혀 있으면 이번만 입력한다
  }
}
