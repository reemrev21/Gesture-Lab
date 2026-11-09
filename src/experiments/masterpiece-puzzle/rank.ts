import type { FailReason } from "@/lib/rank/client";
import { LIMITS, validateSubmission } from "@/lib/rank/score";
import { PUZZLE_PIECES, type PuzzleMode } from "@/lib/rank/types";

/** 게임 시계는 performance.now() 라 소수가 나온다. 서버는 정수만 받으므로 반올림 */
export function toPuzzleBody(nick: string, ms: number): { nick: string; ms: number } {
  return { nick, ms: Math.round(ms) };
}

/** 서버 검증(LIMITS.puzzle)을 통과할 기록인지. 아니면 닉네임을 묻지 않는다 */
export function isPuzzleRankable(mode: PuzzleMode, ms: number): boolean {
  return validateSubmission(mode, toPuzzleBody("-", ms)).ok;
}

/** 실패를 화면에 어떻게 보일지. invalid 는 다시 보내도 같은 400 이므로 재시도가 없다 */
export function describePuzzleFailure(mode: PuzzleMode, reason: FailReason): { message: string; retry: boolean } {
  if (reason !== "invalid") return { message: "랭킹 서버에 연결할 수 없어요", retry: true };
  const minS = (PUZZLE_PIECES[mode] * LIMITS.puzzle.msPerPiece) / 1000;
  const maxMin = LIMITS.puzzle.maxMs / 60_000;
  return { message: `이 기록은 랭킹에 올릴 수 없어요 (${minS}초~${maxMin}분 안의 기록만)`, retry: false };
}
