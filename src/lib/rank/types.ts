/** 랭킹 방식. 클라이언트·API·저장소가 같은 이름을 쓴다 */
export type RankMode = "time10" | "count30";

export const RANK_MODES: readonly RankMode[] = ["time10", "count30"];

export const MODE_LABEL: Record<RankMode, string> = {
  time10: "10알 타임어택",
  count30: "30초 챌린지",
};

/** 닉네임 최대 길이 (코드 포인트 기준) */
export const NICK_MAX = 12;

export interface RankEntry {
  rank: number;
  nick: string;
  /** time10: ms, count30: encodeCount30 결과 */
  score: number;
}

export interface TopResponse {
  mode: RankMode;
  total: number;
  top: RankEntry[];
}

export type SubmitBody = { nick: string; ms: number } | { nick: string; count: number; lastInMs: number };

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
