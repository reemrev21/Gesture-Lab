import { defineText } from "../i18n";

/** 랭킹 방식. 클라이언트·API·저장소가 같은 이름을 쓴다 */
export type BeanMode = "time10" | "count30";
/** 명화 퍼즐: 조각 수별 완성 시간(ms, 작을수록 좋음) */
export type PuzzleMode = "puzzle9" | "puzzle16" | "puzzle25" | "puzzle36";
/** 핑거 블레이드: 점수(클수록 좋음). 방식이 하나뿐이다 */
export type BladeMode = "blade";
/** 핸드 러너: 30초 챌린지는 점수, 무한 러닝은 거리(m). 둘 다 클수록 좋음 */
export type RunnerMode = "runner30" | "runnerEndless";
export type RankMode = BeanMode | PuzzleMode | BladeMode | RunnerMode;

export const PUZZLE_MODES: readonly PuzzleMode[] = ["puzzle9", "puzzle16", "puzzle25", "puzzle36"];

export const RUNNER_MODES: readonly RunnerMode[] = ["runner30", "runnerEndless"];

export const RANK_MODES: readonly RankMode[] = ["time10", "count30", ...PUZZLE_MODES, "blade", ...RUNNER_MODES];

export const PUZZLE_PIECES: Record<PuzzleMode, number> = { puzzle9: 9, puzzle16: 16, puzzle25: 25, puzzle36: 36 };

export const MODE_LABEL = defineText<Record<RankMode, string>>({
  ko: {
    time10: "10알 타임어택",
    count30: "30초 챌린지",
    puzzle9: "9조각",
    puzzle16: "16조각",
    puzzle25: "25조각",
    puzzle36: "36조각",
    blade: "핑거 블레이드",
    runner30: "30초 챌린지",
    runnerEndless: "무한 러닝",
  },
  en: {
    time10: "10-Bean Time Attack",
    count30: "30-Second Challenge",
    puzzle9: "9 pieces",
    puzzle16: "16 pieces",
    puzzle25: "25 pieces",
    puzzle36: "36 pieces",
    blade: "Finger Blade",
    runner30: "30-Second Challenge",
    runnerEndless: "Endless Run",
  },
});

export function isPuzzleMode(mode: RankMode): mode is PuzzleMode {
  return (PUZZLE_MODES as readonly string[]).includes(mode);
}

export function isRunnerMode(mode: RankMode): mode is RunnerMode {
  return (RUNNER_MODES as readonly string[]).includes(mode);
}

/** 닉네임 최대 길이 (코드 포인트 기준) */
export const NICK_MAX = 12;

export interface RankEntry {
  rank: number;
  nick: string;
  /** time10·퍼즐: ms, count30: encodeCount30 결과 */
  score: number;
}

export interface TopResponse {
  mode: RankMode;
  total: number;
  top: RankEntry[];
}

export type SubmitBody =
  | { nick: string; ms: number }
  | { nick: string; count: number; lastInMs: number }
  /** 핑거 블레이드: 점수 */
  | { nick: string; score: number };

export interface SubmitResponse {
  mode: RankMode;
  rank: number;
  total: number;
  /** 저장된 내 최고 점수 */
  best: number;
  /** 이번 기록이 내 최고라 갱신됐는지 */
  updated: boolean;
  top: RankEntry[];
}
