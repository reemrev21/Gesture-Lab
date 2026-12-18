import { afterEach, describe, expect, it, vi } from "vitest";
import { describeFailure, fetchTop, isRankable, submitResult, toSubmitBody } from "./rank-client";

function stubFetch(impl: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  const spy = vi.fn(impl);
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => vi.unstubAllGlobals());

describe("toSubmitBody", () => {
  it("time10 은 ms 를 정수로 반올림한다 (performance.now 는 소수)", () => {
    expect(toSubmitBody("철수", { mode: "time10", ms: 12345.6 })).toEqual({ nick: "철수", ms: 12346 });
  });

  it("count30 은 count 와 정수 lastInMs", () => {
    expect(toSubmitBody("철수", { mode: "count30", count: 14, lastInMs: 25_300.4 })).toEqual({
      nick: "철수",
      count: 14,
      lastInMs: 25_300,
    });
  });
});

describe("fetchTop", () => {
  it("200 이면 ok 와 본문", async () => {
    const data = { mode: "time10", total: 0, top: [] };
    const spy = stubFetch(() => Response.json(data));
    expect(await fetchTop("time10")).toEqual({ ok: true, data });
    expect(spy.mock.calls[0][0]).toBe("/api/rank/time10");
  });

  it("503 → unavailable", async () => {
    stubFetch(() => Response.json({ error: "ranking-unavailable" }, { status: 503 }));
    expect(await fetchTop("time10")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("4xx → invalid", async () => {
    stubFetch(() => Response.json({ error: "unknown-mode" }, { status: 404 }));
    expect(await fetchTop("count30")).toEqual({ ok: false, reason: "invalid" });
  });

  it("그 밖의 5xx → unavailable", async () => {
    stubFetch(() => new Response("boom", { status: 500 }));
    expect(await fetchTop("count30")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("fetch 가 던지면 network", async () => {
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(await fetchTop("time10")).toEqual({ ok: false, reason: "network" });
  });

  it("200 인데 JSON 이 아니면 network", async () => {
    stubFetch(() => new Response("<html>", { status: 200 }));
    expect(await fetchTop("time10")).toEqual({ ok: false, reason: "network" });
  });
});

describe("submitResult", () => {
  it("JSON 으로 POST 하고 응답을 돌려준다", async () => {
    const data = { mode: "time10", rank: 1, total: 1, best: 12346, updated: true, top: [] };
    const spy = stubFetch(() => Response.json(data));
    expect(await submitResult("time10", { nick: "철수", ms: 12346 })).toEqual({ ok: true, data });
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("/api/rank/time10");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ nick: "철수", ms: 12346 });
  });

  it("400 → invalid", async () => {
    stubFetch(() => Response.json({ error: "invalid-nick" }, { status: 400 }));
    expect(await submitResult("time10", { nick: "", ms: 5000 })).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("isRankable", () => {
  it("time10 은 3초~10분 안의 기록만 서버 검증을 통과한다", () => {
    expect(isRankable("time10", { mode: "time10", ms: 2_999.4 })).toBe(false);
    expect(isRankable("time10", { mode: "time10", ms: 3_000.2 })).toBe(true);
    expect(isRankable("time10", { mode: "time10", ms: 600_000 })).toBe(true);
    expect(isRankable("time10", { mode: "time10", ms: 600_001 })).toBe(false);
  });

  it("count30 은 0알이면 올릴 수 없다 (서버 minCount 1)", () => {
    expect(isRankable("count30", { mode: "count30", count: 0, lastInMs: 0 })).toBe(false);
    expect(isRankable("count30", { mode: "count30", count: 1, lastInMs: 29_999.9 })).toBe(true);
  });
});

describe("describeFailure", () => {
  it("invalid 는 기록 범위를 알려 주고 재시도가 없다 — 다시 보내도 같은 400 이므로", () => {
    expect(describeFailure("time10", "invalid", "ko")).toEqual({
      message: "이 기록은 랭킹에 올릴 수 없어요 (3초~10분 안의 기록만)",
      retry: false,
    });
    expect(describeFailure("count30", "invalid", "ko")).toEqual({
      message: "이 기록은 랭킹에 올릴 수 없어요 (1알 이상만)",
      retry: false,
    });
  });

  it("network·unavailable 은 연결 문구와 재시도", () => {
    expect(describeFailure("time10", "network", "ko")).toEqual({ message: "랭킹 서버에 연결할 수 없어요", retry: true });
    expect(describeFailure("count30", "unavailable", "ko")).toEqual({ message: "랭킹 서버에 연결할 수 없어요", retry: true });
  });

  it("영어", () => {
    expect(describeFailure("time10", "invalid", "en")).toEqual({
      message: "This score can't go on the leaderboard (only times between 3s and 10 min)",
      retry: false,
    });
    expect(describeFailure("count30", "invalid", "en").message).toBe(
      "This score can't go on the leaderboard (1 bean or more only)",
    );
    expect(describeFailure("time10", "network", "en")).toEqual({ message: "Can't reach the leaderboard server", retry: true });
  });
});
