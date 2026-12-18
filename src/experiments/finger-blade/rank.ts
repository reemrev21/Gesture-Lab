import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import type { FailReason } from "@/lib/rank/client";
import { LIMITS, validateSubmission } from "@/lib/rank/score";
import type { SubmitBody } from "@/lib/rank/types";

/** 서버로 보내는 본문. 점수는 정수로 반올림하고 상한에서 자른다 */
export function toSubmitBody(nick: string, score: number): SubmitBody {
  const s = Math.min(LIMITS.blade.maxScore, Math.max(0, Math.round(score)));
  return { nick, score: s };
}

/** 서버가 받을 점수인지 (0점은 올리지 않는다). 닉네임은 아무 값이나 넣어 점수만 본다 */
export function isRankable(score: number): boolean {
  return validateSubmission("blade", toSubmitBody("x", score)).ok;
}

const TEXT = defineText({
  ko: {
    unreachable: "랭킹 서버에 연결할 수 없어요",
    invalid: (min: number) => `이 기록은 랭킹에 올릴 수 없어요 (${min}점 이상만)`,
  },
  en: {
    unreachable: "Can't reach the leaderboard server",
    invalid: (min: number) => `This score can't go on the leaderboard (${min} ${min === 1 ? "point" : "points"} or more only)`,
  },
});

export function describeFailure(reason: FailReason, locale: Locale = DEFAULT_LOCALE): { message: string; retry: boolean } {
  const t = TEXT[locale];
  if (reason !== "invalid") return { message: t.unreachable, retry: true };
  return { message: t.invalid(LIMITS.blade.minScore), retry: false };
}
