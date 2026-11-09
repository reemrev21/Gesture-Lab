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

/** 실패를 화면에 어떻게 보일지. invalid 는 다시 보내도 같은 400 이므로 재시도가 없다 */
export function describeFailure(mode: BeanMode, reason: FailReason): { message: string; retry: boolean } {
  if (reason !== "invalid") return { message: "랭킹 서버에 연결할 수 없어요", retry: true };
  const range =
    mode === "time10"
      ? `${LIMITS.time10.minMs / 1000}초~${LIMITS.time10.maxMs / 60_000}분 안의 기록만`
      : `${LIMITS.count30.minCount}알 이상만`;
  return { message: `이 기록은 랭킹에 올릴 수 없어요 (${range})`, retry: false };
}
