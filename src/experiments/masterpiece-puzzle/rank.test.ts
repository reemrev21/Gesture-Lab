import { describe, expect, it } from "vitest";
import { describePuzzleFailure, isPuzzleRankable, toPuzzleBody } from "./rank";

describe("명화 퍼즐 랭킹", () => {
  it("조각 수 × 1초보다 짧으면 랭킹에 올리지 않는다", () => {
    expect(isPuzzleRankable("puzzle16", 15_999)).toBe(false);
    expect(isPuzzleRankable("puzzle16", 16_000)).toBe(true);
    expect(isPuzzleRankable("puzzle9", 3_600_001)).toBe(false);
  });

  it("소수 ms 도 반올림한 값으로 판정한다 (서버와 같게)", () => {
    expect(isPuzzleRankable("puzzle9", 8_999.6)).toBe(true);
    expect(isPuzzleRankable("puzzle9", 8_999.4)).toBe(false);
  });

  it("invalid 안내는 조각 수에 맞는 범위를 말하고 재시도가 없다", () => {
    expect(describePuzzleFailure("puzzle25", "invalid", "ko")).toEqual({
      message: "이 기록은 랭킹에 올릴 수 없어요 (25초~60분 안의 기록만)",
      retry: false,
    });
  });

  it("연결 실패는 다시 올려 볼 수 있다", () => {
    expect(describePuzzleFailure("puzzle9", "network", "ko")).toEqual({ message: "랭킹 서버에 연결할 수 없어요", retry: true });
    expect(describePuzzleFailure("puzzle9", "unavailable", "ko").retry).toBe(true);
  });

  it("영어 안내", () => {
    expect(describePuzzleFailure("puzzle25", "invalid", "en")).toEqual({
      message: "This time can't go on the leaderboard (only times from 25 s to 60 min count)",
      retry: false,
    });
    expect(describePuzzleFailure("puzzle9", "network", "en").message).toBe("Can't reach the leaderboard server");
  });

  it("toPuzzleBody 는 ms 를 정수로 반올림한다", () => {
    expect(toPuzzleBody("a", 12_345.6)).toEqual({ nick: "a", ms: 12_346 });
  });
});
