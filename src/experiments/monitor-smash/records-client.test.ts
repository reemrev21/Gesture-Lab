import { describe, expect, it } from "vitest";
import { RULES_VERSION } from "../../lib/smash/damage";
import type { LeaderboardEntry } from "../../lib/smash/record";
import { RANKING_ERROR, RECORDS_API, fetchTop, submitRecord, toRecordInput } from "./records-client";

const entry: LeaderboardEntry = {
  id: "0000000000001-000000",
  nickname: "철수",
  timeMs: 12345,
  hits: 20,
  bestPowerN: 2100,
  rulesVersion: RULES_VERSION,
  createdAt: 1,
};

const input = toRecordInput("철수", { timeMs: 12345, hits: 20, bestPowerN: 2100 });

interface Call {
  url: string;
  method: string;
}

/** 순서대로 응답을 돌려주고 호출을 기록하는 가짜 fetch. 함수가 throw 하면 네트워크 오류로 본다. */
function fakeFetch(responses: Array<() => Response>) {
  const calls: Call[] = [];
  const f = async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    const next = responses.shift();
    if (!next) throw new Error("응답 없음");
    return next();
  };
  return { f, calls };
}

const ok = (body: unknown) => () => Response.json(body);
const fail = (status: number, body: unknown) => () => Response.json(body, { status });
const offline = () => {
  throw new TypeError("Failed to fetch");
};

describe("toRecordInput", () => {
  it("현재 규칙 버전을 붙인다", () => {
    expect(input).toEqual({ nickname: "철수", timeMs: 12345, hits: 20, bestPowerN: 2100, rulesVersion: RULES_VERSION });
  });
});

describe("submitRecord", () => {
  it("성공하면 POST 한 번으로 순위와 목록을 돌려준다", async () => {
    const { f, calls } = fakeFetch([ok({ entry, rank: 1, entries: [entry] })]);
    const r = await submitRecord(input, f);
    expect(r).toEqual({ entry, rank: 1, entries: [entry] });
    expect(calls).toEqual([{ url: RECORDS_API, method: "POST" }]);
  });

  it("등록됐지만 목록이 비어 오면 GET 으로 다시 받는다", async () => {
    const { f, calls } = fakeFetch([ok({ entry, rank: 1, entries: [] }), ok({ entries: [entry] })]);
    const r = await submitRecord(input, f);
    expect(r.entries).toEqual([entry]);
    expect(calls.map((c) => c.method)).toEqual(["POST", "GET"]);
  });

  it("다시 받는 GET 이 실패해도 등록은 성공으로 끝난다 (다시 보내지 않게)", async () => {
    const { f, calls } = fakeFetch([ok({ entry, rank: 7, entries: [] }), fail(503, { error: RANKING_ERROR.ko })]);
    const r = await submitRecord(input, f);
    expect(r).toEqual({ entry, rank: 7, entries: [] });
    expect(calls).toHaveLength(2);
  });

  it("서버 오류는 서버 문구로 throw", async () => {
    const { f } = fakeFetch([fail(400, { error: "사람이 낼 수 없는 속도의 기록이에요." })]);
    await expect(submitRecord(input, f)).rejects.toThrow("사람이 낼 수 없는 속도의 기록이에요.");
  });

  it("네트워크가 끊기면 고정 문구로 throw", async () => {
    const { f } = fakeFetch([offline]);
    await expect(submitRecord(input, f, undefined, "ko")).rejects.toThrow(RANKING_ERROR.ko);
  });

  it("JSON 이 아닌 오류 응답도 고정 문구로 throw", async () => {
    const { f } = fakeFetch([() => new Response("bad gateway", { status: 502 })]);
    await expect(submitRecord(input, f, undefined, "ko")).rejects.toThrow(RANKING_ERROR.ko);
  });
});

describe("submitRecord 본문", () => {
  it("submitId 를 요청 본문에 실어 보낸다", async () => {
    let sent = "";
    const f = async (_u: string, init?: RequestInit) => {
      sent = String(init?.body);
      return Response.json({ entry, rank: 1, entries: [entry] });
    };
    await submitRecord(input, f, "0123abcd-0123-4abc-8abc-0123456789ab");
    expect(JSON.parse(sent)).toEqual({ ...input, submitId: "0123abcd-0123-4abc-8abc-0123456789ab" });
  });

  it("200 본문이 깨지면 한국어 오류", async () => {
    const { f } = fakeFetch([() => new Response("<html>oops", { status: 200 })]);
    await expect(submitRecord(input, f, undefined, "ko")).rejects.toThrow(RANKING_ERROR.ko);
  });
});

describe("fetchTop", () => {
  it("200 본문이 깨지면 한국어 오류", async () => {
    const { f } = fakeFetch([() => new Response("<html>oops", { status: 200 })]);
    await expect(fetchTop(f, "ko")).rejects.toThrow(RANKING_ERROR.ko);
  });

  it("목록을 돌려준다", async () => {
    const { f, calls } = fakeFetch([ok({ entries: [entry] })]);
    expect(await fetchTop(f)).toEqual([entry]);
    expect(calls).toEqual([{ url: RECORDS_API, method: "GET" }]);
  });

  it("실패하면 throw", async () => {
    const { f } = fakeFetch([fail(503, { error: RANKING_ERROR.ko })]);
    await expect(fetchTop(f)).rejects.toThrow(RANKING_ERROR.ko);
  });
});

describe("언어", () => {
  it("en(기본)이면 ?lang 을 붙이지 않는다", async () => {
    const { f, calls } = fakeFetch([ok({ entry, rank: 1, entries: [] }), ok({ entries: [entry] })]);
    await submitRecord(input, f, undefined, "en");
    expect(calls).toEqual([
      { url: RECORDS_API, method: "POST" },
      { url: RECORDS_API, method: "GET" },
    ]);
  });

  it("ko 면 ?lang=ko 를 붙여 서버가 한국어 문구를 주게 한다", async () => {
    const { f, calls } = fakeFetch([ok({ entry, rank: 1, entries: [] }), ok({ entries: [entry] })]);
    await submitRecord(input, f, undefined, "ko");
    expect(calls).toEqual([
      { url: `${RECORDS_API}?lang=ko`, method: "POST" },
      { url: `${RECORDS_API}?lang=ko`, method: "GET" },
    ]);
  });

  it("네트워크가 끊기면 영어 고정 문구로 throw", async () => {
    const { f } = fakeFetch([offline]);
    await expect(fetchTop(f, "en")).rejects.toThrow(RANKING_ERROR.en);
    expect(RANKING_ERROR.en).not.toMatch(/[가-힣]/);
  });
});
