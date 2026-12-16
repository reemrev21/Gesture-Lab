import { describe, expect, it } from "vitest";
import { validateSubmission } from "@/lib/rank/score";
import { describeFailure, isRankable, toSubmitBody } from "./rank";

describe("핑거 블레이드 랭킹 본문", () => {
  it("점수를 정수로 보내고 서버 검증을 통과한다", () => {
    const body = toSubmitBody("영희", 42.4);
    expect(body).toEqual({ nick: "영희", score: 42 });
    expect(validateSubmission("blade", body)).toEqual({ ok: true, nick: "영희", score: 42 });
  });

  it("0점은 올리지 않고, 상한을 넘으면 상한으로 자른다", () => {
    expect(isRankable(0)).toBe(false);
    expect(isRankable(1)).toBe(true);
    expect(toSubmitBody("a", 123_456)).toEqual({ nick: "a", score: 9_999 });
    expect(isRankable(123_456)).toBe(true);
  });

  it("서버 거절은 다시 올리기 없음, 연결 실패는 다시 올리기", () => {
    expect(describeFailure("invalid").retry).toBe(false);
    expect(describeFailure("network").retry).toBe(true);
    expect(describeFailure("unavailable").retry).toBe(true);
    expect(describeFailure("network", "en").message).toBe("Can't reach the leaderboard server");
    expect(describeFailure("invalid", "en").message).toMatch(/^This score can't go on the leaderboard \(\d+ points? or more only\)$/);
  });
});
