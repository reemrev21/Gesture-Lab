import { describe, expect, it } from "vitest";
import { validateSubmission } from "@/lib/rank/score";
import type { RunnerMode } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";
import { describeFailure, isRankable, toSubmitBody } from "./rank";

function result(mode: RunnerMode, value: number): RunnerResult {
  return {
    mode,
    value,
    score: mode === "runner30" ? value : 1200,
    distanceM: mode === "runner30" ? 405 : value,
    maxCombo: 7,
    tally: { dodged: 9, opened: 3, crashed: 1 },
    newRecord: false,
    firstRecord: false,
  };
}

describe("핸드 러너 랭킹 본문", () => {
  it("toSubmitBody 는 { nick, score: value } 이고 서버 검증을 통과한다", () => {
    const body = toSubmitBody("영희", result("runner30", 12850));
    expect(body).toEqual({ nick: "영희", score: 12850 });
    expect(validateSubmission("runner30", body)).toEqual({ ok: true, nick: "영희", score: 12850 });
    // 무한 러닝은 보너스 점수가 아니라 거리를 보낸다
    expect(toSubmitBody("철수", result("runnerEndless", 2450))).toEqual({ nick: "철수", score: 2450 });
  });

  it("무한 러닝 거리 123456 은 100000 으로, 챌린지 점수 50000 은 40000 으로 자른다", () => {
    expect(toSubmitBody("a", result("runnerEndless", 123_456))).toEqual({ nick: "a", score: 100_000 });
    expect(toSubmitBody("a", result("runner30", 50_000))).toEqual({ nick: "a", score: 40_000 });
    expect(isRankable(result("runnerEndless", 123_456))).toBe(true);
  });

  it("정수가 아니거나 음수인 값도 서버가 받는 정수로 만든다", () => {
    expect(toSubmitBody("a", result("runner30", 10.6))).toEqual({ nick: "a", score: 11 });
    expect(toSubmitBody("a", result("runner30", -40))).toEqual({ nick: "a", score: 0 });
    expect(toSubmitBody("a", result("runner30", Number.NaN))).toEqual({ nick: "a", score: 0 });
  });

  it("value 0 은 isRankable false, 1 은 true", () => {
    expect(isRankable(result("runner30", 0))).toBe(false);
    expect(isRankable(result("runner30", 1))).toBe(true);
    expect(isRankable(result("runnerEndless", 0))).toBe(false);
    expect(isRankable(result("runnerEndless", 1))).toBe(true);
  });

  it("describeFailure: invalid 는 재시도 없음 + 방식별 문구, 그 밖은 '랭킹 서버에 연결할 수 없어요' + 재시도", () => {
    const challenge = describeFailure("runner30", "invalid", "ko");
    const endless = describeFailure("runnerEndless", "invalid", "ko");
    expect(challenge.retry).toBe(false);
    expect(endless.retry).toBe(false);
    expect(challenge.message).toContain("1점");
    expect(endless.message).toContain("1m");
    for (const reason of ["network", "unavailable"] as const) {
      expect(describeFailure("runner30", reason, "ko")).toEqual({ message: "랭킹 서버에 연결할 수 없어요", retry: true });
    }
  });

  it("describeFailure 영어", () => {
    expect(describeFailure("runner30", "invalid", "en").message).toContain("1 pts");
    expect(describeFailure("runnerEndless", "invalid", "en").message).toContain("1 m");
    expect(describeFailure("runner30", "network", "en")).toEqual({ message: "Can't reach the leaderboard server", retry: true });
  });
});
