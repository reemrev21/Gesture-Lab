import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import type { LeaderboardEntry, RecordInput } from "@/lib/smash/record";
import type { RunSummary } from "@/lib/smash/run";
import { RULES_VERSION } from "../../lib/smash/damage";

// 브라우저에서 랭킹 API(/api/smash/records)를 부른다. 저장소 모듈(store.ts)은 서버 전용이라 여기서 쓰지 않는다.

export const RECORDS_API = "/api/smash/records";
export const RANKING_ERROR = defineText({ ko: "랭킹 서버에 연결하지 못했어요", en: "Couldn't reach the leaderboard server" });

/** 서버가 오류 문구를 이 언어로 주도록 ?lang= 을 붙인다. 기본 언어(영어)는 붙이지 않는다. */
export function recordsUrl(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? RECORDS_API : `${RECORDS_API}?lang=${locale}`;
}

export interface SubmitResult {
  entry: LeaderboardEntry;
  rank: number;
  entries: LeaderboardEntry[];
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

// 전역 fetch 를 그대로 넘기면 일부 환경에서 this 가 바뀌어 실패하므로 감싸서 쓴다.
const defaultFetch: Fetch = (input, init) => fetch(input, init);

export function toRecordInput(nickname: string, summary: RunSummary): RecordInput {
  return {
    nickname,
    timeMs: summary.timeMs,
    hits: summary.hits,
    bestPowerN: summary.bestPowerN,
    rulesVersion: RULES_VERSION,
  };
}

/** 서버가 준 오류 문구(요청한 언어)를 꺼낸다. 없으면 고정 문구. */
async function errorFrom(res: Response, locale: Locale): Promise<Error> {
  try {
    const body: unknown = await res.json();
    if (body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string") {
      return new Error((body as { error: string }).error);
    }
  } catch {
    // 본문이 JSON 이 아니다
  }
  return new Error(RANKING_ERROR[locale]);
}

const entriesOf = (body: unknown): LeaderboardEntry[] => {
  const list = body && typeof body === "object" ? (body as { entries?: unknown }).entries : undefined;
  return Array.isArray(list) ? (list as LeaderboardEntry[]) : [];
};

/** 현재 규칙 버전의 상위 50개. 실패하면 throw. */
export async function fetchTop(f: Fetch = defaultFetch, locale: Locale = DEFAULT_LOCALE): Promise<LeaderboardEntry[]> {
  let res: Response;
  try {
    res = await f(recordsUrl(locale), { cache: "no-store" });
  } catch {
    throw new Error(RANKING_ERROR[locale]);
  }
  if (!res.ok) throw await errorFrom(res, locale);
  try {
    return entriesOf(await res.json());
  } catch {
    throw new Error(RANKING_ERROR[locale]);
  }
}

/**
 * 기록을 한 번 올린다. 실패하면 throw (호출자가 "다시 시도" 를 보여 준다).
 * 서버가 등록은 했지만 목록 조회에 실패해 빈 목록을 주면 GET 으로 다시 받는다.
 * 그 GET 마저 실패해도 등록은 성공이므로 throw 하지 않고 빈 목록을 돌려준다(다시 보내면 중복 등록된다).
 */
export async function submitRecord(
  input: RecordInput,
  f: Fetch = defaultFetch,
  submitId?: string,
  locale: Locale = DEFAULT_LOCALE,
): Promise<SubmitResult> {
  let res: Response;
  try {
    res = await f(recordsUrl(locale), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(submitId ? { ...input, submitId } : input),
      cache: "no-store",
    });
  } catch {
    throw new Error(RANKING_ERROR[locale]);
  }
  if (!res.ok) throw await errorFrom(res, locale);

  let body: { entry?: LeaderboardEntry; rank?: unknown } | null;
  try {
    body = (await res.json()) as { entry?: LeaderboardEntry; rank?: unknown } | null;
  } catch {
    throw new Error(RANKING_ERROR[locale]);
  }
  if (!body || !body.entry || typeof body.rank !== "number") throw new Error(RANKING_ERROR[locale]);

  let entries = entriesOf(body);
  if (entries.length === 0) {
    try {
      entries = await fetchTop(f, locale);
    } catch {
      entries = [];
    }
  }
  return { entry: body.entry, rank: body.rank, entries };
}
