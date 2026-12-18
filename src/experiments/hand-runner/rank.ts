import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import type { FailReason } from "@/lib/rank/client";
import { describeScore, LIMITS, validateSubmission } from "@/lib/rank/score";
import type { RunnerMode, SubmitBody } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";

/** 서버로 보내는 본문. 대표 기록(점수 또는 거리)을 정수로 만들고 상한에서 자른다 */
export function toSubmitBody(nick: string, result: RunnerResult): SubmitBody {
  const value = Number.isFinite(result.value) ? Math.round(result.value) : 0;
  return { nick, score: Math.min(LIMITS[result.mode].maxScore, Math.max(0, value)) };
}

/** 서버가 받을 기록인지 (0 은 올리지 않는다). 닉네임은 아무 값이나 넣어 기록만 본다 */
export function isRankable(result: RunnerResult): boolean {
  return validateSubmission(result.mode, toSubmitBody("x", result)).ok;
}

const TEXT = defineText({
  ko: {
    offline: "랭킹 서버에 연결할 수 없어요",
    invalid: (min: string) => `이 기록은 랭킹에 올릴 수 없어요 (${min} 이상만)`,
  },
  en: {
    offline: "Can't reach the leaderboard server",
    invalid: (min: string) => `This score can't go on the leaderboard (${min} or more only)`,
  },
});

export function describeFailure(mode: RunnerMode, reason: FailReason, locale: Locale = DEFAULT_LOCALE): { message: string; retry: boolean } {
  const t = TEXT[locale];
  if (reason !== "invalid") return { message: t.offline, retry: true };
  return { message: t.invalid(describeScore(mode, LIMITS[mode].minScore, locale)), retry: false };
}
