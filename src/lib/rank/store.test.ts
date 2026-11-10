import type { Redis } from "@upstash/redis";
import { describe, expect, it } from "vitest";
import { rankKey, redisOptions, submitScore } from "./store";

describe("rankKey", () => {
  it("production 이면 bean:rank:<mode>", () => {
    expect(rankKey("time10", "production")).toBe("bean:rank:time10");
    expect(rankKey("count30", "production")).toBe("bean:rank:count30");
  });

  it("그 외(undefined·preview·development)는 bean:dev:rank:<mode>", () => {
    expect(rankKey("time10", undefined)).toBe("bean:dev:rank:time10");
    expect(rankKey("time10", "preview")).toBe("bean:dev:rank:time10");
    expect(rankKey("count30", "development")).toBe("bean:dev:rank:count30");
  });
});

describe("redisOptions", () => {
  it("Marketplace 변수(KV_REST_API_*)로 만들고 자동 역직렬화를 끈다 — 닉 '1e3' 이 숫자 1000 으로 바뀌지 않게", () => {
    expect(redisOptions({ KV_REST_API_URL: "https://u", KV_REST_API_TOKEN: "t" })).toEqual({
      url: "https://u",
      token: "t",
      automaticDeserialization: false,
    });
  });

  it("Upstash 콘솔 변수(UPSTASH_REDIS_REST_*)도 받는다", () => {
    expect(redisOptions({ UPSTASH_REDIS_REST_URL: "https://v", UPSTASH_REDIS_REST_TOKEN: "w" })).toMatchObject({
      url: "https://v",
      token: "w",
    });
  });

  it("url 이나 token 이 없으면 null", () => {
    expect(redisOptions({})).toBeNull();
    expect(redisOptions({ KV_REST_API_URL: "https://u" })).toBeNull();
  });
});

/**
 * 자동 역직렬화를 끈 Upstash 클라이언트처럼 행동하는 가짜: 정수 응답(zadd·zrank·zcard)은 숫자,
 * 문자열 응답(zscore, zrange withScores 의 member·score)은 전부 문자열로 돌려준다.
 * members 는 점수 오름차순.
 */
function fakeRedis(members: Array<[nick: string, score: number]>): Redis {
  const indexOf = (m: string) => members.findIndex(([n]) => n === m);
  return {
    zadd: async () => 0,
    zscore: async (_k: string, m: string) => (indexOf(m) < 0 ? null : String(members[indexOf(m)][1])),
    zrank: async (_k: string, m: string) => (indexOf(m) < 0 ? null : indexOf(m)),
    zrevrank: async (_k: string, m: string) => (indexOf(m) < 0 ? null : members.length - 1 - indexOf(m)),
    zrange: async (_k: string, _a: number, _b: number, opts?: { rev?: boolean }) =>
      (opts?.rev ? [...members].reverse() : members).flatMap(([n, s]) => [n, String(s)]),
    zcard: async () => members.length,
  } as unknown as Redis;
}

describe("submitScore", () => {
  it("zscore 가 문자열로 와도 best 는 숫자고 updated 는 이번 점수와 비교한다 (time10, 작을수록 좋음)", async () => {
    const res = await submitScore(fakeRedis([["1e3", 5000], ["철수", 8000]]), "time10", "1e3", 5000);
    expect(res).toEqual({
      mode: "time10",
      rank: 1,
      total: 2,
      best: 5000,
      updated: true,
      top: [
        { rank: 1, nick: "1e3", score: 5000 },
        { rank: 2, nick: "철수", score: 8000 },
      ],
    });
  });

  it("count30 은 클수록 좋으니 zrevrank 와 rev zrange 를 쓰고, 최고가 아니면 updated: false", async () => {
    const res = await submitScore(fakeRedis([["영희", 3_000_000], ["철수", 14_000_000]]), "count30", "영희", 2_000_000);
    expect(res).toEqual({
      mode: "count30",
      rank: 2,
      total: 2,
      best: 3_000_000,
      updated: false,
      top: [
        { rank: 1, nick: "철수", score: 14_000_000 },
        { rank: 2, nick: "영희", score: 3_000_000 },
      ],
    });
  });
});

describe("rankKey (명화 퍼즐)", () => {
  it("퍼즐 키는 puzzle: 로 시작하고 콩 키는 그대로다", () => {
    expect(rankKey("puzzle16", "production")).toBe("puzzle:rank:puzzle16");
    expect(rankKey("puzzle16", "preview")).toBe("puzzle:dev:rank:puzzle16");
    expect(rankKey("time10", "production")).toBe("bean:rank:time10");
    expect(rankKey("count30", undefined)).toBe("bean:dev:rank:count30");
  });
});

describe("submitScore (명화 퍼즐)", () => {
  it("퍼즐 기록은 시간이라 작을수록 위다 (zrank, 정순 zrange)", async () => {
    const res = await submitScore(fakeRedis([["영희", 40_000], ["철수", 90_000]]), "puzzle9", "철수", 90_000);
    expect(res.rank).toBe(2);
    expect(res.top.map((e) => e.nick)).toEqual(["영희", "철수"]);
  });
});

describe("rankKey (핑거 블레이드)", () => {
  it("blade 는 방식 이름 없이 blade:rank / blade:dev:rank", () => {
    expect(rankKey("blade", "production")).toBe("blade:rank");
    expect(rankKey("blade", "preview")).toBe("blade:dev:rank");
    expect(rankKey("blade", undefined)).toBe("blade:dev:rank");
  });
});

describe("submitScore (핑거 블레이드)", () => {
  it("점수는 클수록 위다 (zrevrank, 역순 zrange)", async () => {
    const res = await submitScore(fakeRedis([["영희", 40], ["철수", 120]]), "blade", "영희", 40);
    expect(res.rank).toBe(2);
    expect(res.top.map((e) => e.nick)).toEqual(["철수", "영희"]);
  });
});

describe("핸드 러너 (runner)", () => {
  it("키는 runner:rank:<mode> / runner:dev:rank:<mode>", () => {
    expect(rankKey("runner30", "production")).toBe("runner:rank:runner30");
    expect(rankKey("runnerEndless", "preview")).toBe("runner:dev:rank:runnerEndless");
    expect(rankKey("runner30", undefined)).toBe("runner:dev:rank:runner30");
  });

  it("클수록 좋다: 더 큰 기록이 1등 (zrevrank, 역순 zrange)", async () => {
    for (const mode of ["runner30", "runnerEndless"] as const) {
      const res = await submitScore(fakeRedis([["영희", 900], ["철수", 2450]]), mode, "철수", 2450);
      expect(res.rank).toBe(1);
      expect(res.updated).toBe(true);
      expect(res.top.map((e) => e.nick)).toEqual(["철수", "영희"]);
    }
  });
});
