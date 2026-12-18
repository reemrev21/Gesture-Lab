import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import { LIMITS, validateSubmission } from "@/lib/rank/score";
import type { FailReason } from "@/lib/rank/client";
import type { BeanMode, SubmitBody } from "@/lib/rank/types";
import type { GameResult } from "./game";

/** 랭킹 API 호출은 공용 모듈에 있다. 기존 import 가 그대로 동작하도록 다시 내보낸다 */
export { fetchTop, NICK_STORAGE_KEY, submitResult, type FailReason, type RankFetch } from "@/lib/rank/client";

/** 게임 시계는 performance.now() 라 소수가 나온다. 서버는 정수만 받으므로 반올림 */
export function toSubmitBody(nick: string, result: GameResult): SubmitBody {
  return result.mode === "time10"
    ? { nick, ms: Math.round(result.ms) }
    : { nick, count: result.count, lastInMs: Math.round(result.lastInMs) };
}

/** 서버 검증(LIMITS)을 통과할 결과인지. 닉네임은 따로 받으므로 자리값을 넣는다. 아니면 닉네임을 묻지 않는다 */
export function isRankable(mode: BeanMode, result: GameResult): boolean {
  return validateSubmission(mode, toSubmitBody("-", result)).ok;
}

const TEXT = defineText({
  ko: {
    unreachable: "랭킹 서버에 연결할 수 없어요",
    time10Range: (minS: number, maxMin: number) => `${minS}초~${maxMin}분 안의 기록만`,
    count30Range: (min: number) => `${min}알 이상만`,
    invalid: (range: string) => `이 기록은 랭킹에 올릴 수 없어요 (${range})`,
  },
  en: {
    unreachable: "Can't reach the leaderboard server",
    time10Range: (minS: number, maxMin: number) => `only times between ${minS}s and ${maxMin} min`,
    count30Range: (min: number) => `${min} ${min === 1 ? "bean" : "beans"} or more only`,
    invalid: (range: string) => `This score can't go on the leaderboard (${range})`,
  },
});

/** 실패를 화면에 어떻게 보일지. invalid 는 다시 보내도 같은 400 이므로 재시도가 없다 */
export function describeFailure(mode: BeanMode, reason: FailReason, locale: Locale = DEFAULT_LOCALE): { message: string; retry: boolean } {
  const t = TEXT[locale];
  if (reason !== "invalid") return { message: t.unreachable, retry: true };
  const range =
    mode === "time10"
      ? t.time10Range(LIMITS.time10.minMs / 1000, LIMITS.time10.maxMs / 60_000)
      : t.count30Range(LIMITS.count30.minCount);
  return { message: t.invalid(range), retry: false };
}
