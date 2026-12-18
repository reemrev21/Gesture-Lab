import { describe, expect, it } from "vitest";
import { decodeCount30, describeScore, encodeCount30, isRankMode, LIMITS, normalizeNick, validateSubmission } from "./score";

describe("count30 점수 부호화", () => {
  it("encode/decode 가 왕복한다", () => {
    expect(encodeCount30(14, 25_300)).toBe(14_004_700);
    expect(decodeCount30(14_004_700)).toEqual({ count: 14, lastInMs: 25_300 });
  });

  it("개수가 같으면 빨리 채운 쪽이 큰 점수", () => {
    expect(encodeCount30(14, 20_000)).toBeGreaterThan(encodeCount30(14, 29_000));
    // 개수가 하나 많으면 아무리 늦어도 더 큰 점수
    expect(encodeCount30(15, 30_000)).toBeGreaterThan(encodeCount30(14, 0));
  });
});

describe("normalizeNick", () => {
  it("공백 정리", () => {
    expect(normalizeNick("  철수   김 ")).toBe("철수 김");
  });

  it("제어 문자 제거", () => {
    expect(normalizeNick("a\u0007b")).toBe("ab");
  });

  it("빈 문자열·공백만·문자열 아님 → null", () => {
    expect(normalizeNick("")).toBeNull();
    expect(normalizeNick("   ")).toBeNull();
    expect(normalizeNick("\u0007")).toBeNull();
    expect(normalizeNick(123)).toBeNull();
    expect(normalizeNick(null)).toBeNull();
    expect(normalizeNick(undefined)).toBeNull();
    expect(normalizeNick(["a"])).toBeNull();
  });

  it("코드 포인트 12자는 통과, 13자는 null", () => {
    expect(normalizeNick("😀".repeat(12))).toBe("😀".repeat(12));
    expect(normalizeNick("😀".repeat(13))).toBeNull();
    expect(normalizeNick("가".repeat(12))).toBe("가".repeat(12));
    expect(normalizeNick("가".repeat(13))).toBeNull();
  });
});

describe("validateSubmission", () => {
  it("time10: 3000·600000 경계 통과, 2999·600001 거절", () => {
    expect(validateSubmission("time10", { nick: "a", ms: LIMITS.time10.minMs })).toEqual({ ok: true, nick: "a", score: 3000 });
    expect(validateSubmission("time10", { nick: "a", ms: LIMITS.time10.maxMs })).toEqual({ ok: true, nick: "a", score: 600_000 });
    expect(validateSubmission("time10", { nick: "a", ms: 2999 }).ok).toBe(false);
    expect(validateSubmission("time10", { nick: "a", ms: 600_001 }).ok).toBe(false);
    expect(validateSubmission("time10", { nick: "a", ms: 1234.5 }).ok).toBe(false);
  });

  it("count30: count 1·40 통과, 0·41 거절, lastInMs 30001 거절, 음수 거절", () => {
    expect(validateSubmission("count30", { nick: "a", count: 1, lastInMs: 30_000 })).toEqual({
      ok: true,
      nick: "a",
      score: encodeCount30(1, 30_000),
    });
    expect(validateSubmission("count30", { nick: "a", count: 40, lastInMs: 0 })).toEqual({
      ok: true,
      nick: "a",
      score: encodeCount30(40, 0),
    });
    expect(validateSubmission("count30", { nick: "a", count: 0, lastInMs: 0 }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: 41, lastInMs: 0 }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: 5, lastInMs: 30_001 }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: 5, lastInMs: -1 }).ok).toBe(false);
  });

  it("body 가 배열·null·문자열·숫자 문자열이면 ok:false", () => {
    expect(validateSubmission("time10", ["x"]).ok).toBe(false);
    expect(validateSubmission("time10", null).ok).toBe(false);
    expect(validateSubmission("time10", "x").ok).toBe(false);
    expect(validateSubmission("time10", { nick: "a", ms: "123" }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: "5", lastInMs: 100 }).ok).toBe(false);
    expect(validateSubmission("time10", { nick: "", ms: 5000 }).ok).toBe(false);
    expect(validateSubmission("time10", { ms: 5000 }).ok).toBe(false);
  });

  it("NaN·Infinity 거절", () => {
    expect(validateSubmission("time10", { nick: "a", ms: Number.NaN }).ok).toBe(false);
    expect(validateSubmission("time10", { nick: "a", ms: Number.POSITIVE_INFINITY }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: Number.NaN, lastInMs: 0 }).ok).toBe(false);
    expect(validateSubmission("count30", { nick: "a", count: 3, lastInMs: Number.POSITIVE_INFINITY }).ok).toBe(false);
  });
});

describe("describeScore / isRankMode", () => {
  it("영어로는 단위를 영어로 쓴다", () => {
    expect(describeScore("time10", 23_410, "en")).toBe("23.41s");
    expect(describeScore("count30", encodeCount30(14, 25_300), "en")).toBe("14 beans");
    expect(describeScore("count30", encodeCount30(1, 25_300), "en")).toBe("1 bean");
    expect(describeScore("puzzle25", 192_370, "en")).toBe("3m 12.37s");
    expect(describeScore("blade", 1234, "en")).toBe("1,234 pts");
    expect(describeScore("runnerEndless", 2450, "en")).toBe("2,450 m");
  });

  it("describeScore", () => {
    expect(describeScore("time10", 23_410, "ko")).toBe("23.41초");
    expect(describeScore("count30", encodeCount30(14, 25_300), "ko")).toBe("14알");
  });

  it("isRankMode", () => {
    expect(isRankMode("time10")).toBe(true);
    expect(isRankMode("count30")).toBe(true);
    expect(isRankMode("count20")).toBe(false);
    expect(isRankMode("")).toBe(false);
  });
});

describe("명화 퍼즐 방식", () => {
  it("퍼즐 방식은 조각 수 × 1초 이상 60분 이하의 정수 ms 만 받는다", () => {
    expect(validateSubmission("puzzle9", { nick: "a", ms: 9_000 })).toEqual({ ok: true, nick: "a", score: 9_000 });
    expect(validateSubmission("puzzle9", { nick: "a", ms: 8_999 }).ok).toBe(false);
    expect(validateSubmission("puzzle36", { nick: "a", ms: 35_999 }).ok).toBe(false);
    expect(validateSubmission("puzzle36", { nick: "a", ms: 3_600_000 }).ok).toBe(true);
    expect(validateSubmission("puzzle36", { nick: "a", ms: 3_600_001 }).ok).toBe(false);
    expect(validateSubmission("puzzle16", { nick: "a", ms: 20_000.5 }).ok).toBe(false);
    expect(validateSubmission("puzzle16", { nick: "a", count: 3, lastInMs: 0 }).ok).toBe(false);
  });

  it("퍼즐 기록은 분·초로 읽는다", () => {
    expect(describeScore("puzzle9", 48_200, "ko")).toBe("48.20초");
    expect(describeScore("puzzle25", 192_370, "ko")).toBe("3분 12.37초");
    expect(describeScore("puzzle25", 61_050, "ko")).toBe("1분 01.05초");
  });

  it("콩 방식 표기는 그대로다", () => {
    expect(describeScore("time10", 23_410, "ko")).toBe("23.41초");
    expect(describeScore("time10", 75_000, "ko")).toBe("75.00초");
  });

  it("isRankMode 는 퍼즐 방식을 받는다", () => {
    expect(isRankMode("puzzle25")).toBe(true);
    expect(isRankMode("puzzle10")).toBe(false);
  });
});

describe("핑거 블레이드 (blade)", () => {
  it("isRankMode 가 blade 를 받는다", () => {
    expect(isRankMode("blade")).toBe(true);
  });

  it("점수는 정수 1~9999 만 받는다", () => {
    expect(validateSubmission("blade", { nick: "철수", score: 1 })).toEqual({ ok: true, nick: "철수", score: 1 });
    expect(validateSubmission("blade", { nick: "철수", score: LIMITS.blade.maxScore })).toMatchObject({ ok: true });
    for (const score of [0, 10_000, 1.5, "12", Number.NaN, null]) {
      expect(validateSubmission("blade", { nick: "철수", score })).toEqual({ ok: false, error: "invalid-score" });
    }
  });

  it("닉네임 규칙은 다른 방식과 같다", () => {
    expect(validateSubmission("blade", { nick: " ", score: 5 })).toEqual({ ok: false, error: "invalid-nick" });
  });

  it("describeScore 는 천 단위 쉼표와 '점'", () => {
    expect(describeScore("blade", 1234, "ko")).toBe("1,234점");
    expect(describeScore("blade", 7, "ko")).toBe("7점");
  });
});

describe("핸드 러너 (runner)", () => {
  it("isRankMode 가 두 방식을 받는다", () => {
    expect(isRankMode("runner30")).toBe(true);
    expect(isRankMode("runnerEndless")).toBe(true);
  });

  it("runner30 은 1~40000 정수 점수만", () => {
    expect(validateSubmission("runner30", { nick: "a", score: 12850 })).toEqual({ ok: true, nick: "a", score: 12850 });
    expect(validateSubmission("runner30", { nick: "a", score: 40000 })).toMatchObject({ ok: true });
    for (const score of [0, 40001, 1.5, "100"]) {
      expect(validateSubmission("runner30", { nick: "a", score })).toEqual({ ok: false, error: "invalid-score" });
    }
  });

  it("runnerEndless 는 1~100000 정수 거리만", () => {
    expect(validateSubmission("runnerEndless", { nick: "a", score: 2450 })).toEqual({ ok: true, nick: "a", score: 2450 });
    expect(validateSubmission("runnerEndless", { nick: "a", score: 100000 })).toMatchObject({ ok: true });
    for (const score of [0, 100001, 2.5]) {
      expect(validateSubmission("runnerEndless", { nick: "a", score })).toEqual({ ok: false, error: "invalid-score" });
    }
  });

  it("콩 옮기기 본문({ms}, {count})은 받지 않는다", () => {
    expect(validateSubmission("runner30", { nick: "a", ms: 5000 }).ok).toBe(false);
    expect(validateSubmission("runnerEndless", { nick: "a", count: 3, lastInMs: 10 }).ok).toBe(false);
  });

  it("describeScore: 챌린지는 점, 무한은 m", () => {
    expect(describeScore("runner30", 12850, "ko")).toBe("12,850점");
    expect(describeScore("runnerEndless", 2450, "ko")).toBe("2,450m");
  });
});
