import { beforeEach, describe, expect, it } from "vitest";
import { RULES_VERSION } from "../../../../lib/smash/damage";
import { getStore, resetStoreForTests } from "../../../../lib/smash/store";
import { POST } from "./route";

beforeEach(() => resetStoreForTests());

const post = (body: unknown) =>
  POST(
    new Request("http://x/api/smash/records", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const valid = { nickname: "철수", timeMs: 12345, hits: 20, bestPowerN: 2100, rulesVersion: RULES_VERSION };

describe("POST /api/smash/records", () => {
  it("정상 기록은 순위와 목록을 돌려준다", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.rank).toBe(1);
    expect(json.entry.nickname).toBe("철수");
    expect(json.entries[0].nickname).toBe("철수");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("검증 실패는 400 과 한국어 오류", async () => {
    const res = await post({ ...valid, nickname: "" });
    expect(res.status).toBe(400);
    expect(typeof (await res.json()).error).toBe("string");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("JSON 이 아니면 400", async () => {
    const res = await post("{oops");
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("저장소 예외는 503 과 고정 문구", async () => {
    const store = getStore();
    const original = store.add;
    store.add = async () => {
      throw new Error("boom");
    };
    const err = console.error;
    console.error = () => {};
    try {
      const res = await post(valid);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "랭킹 서버에 연결하지 못했어요" });
      expect(res.headers.get("cache-control")).toContain("no-store");
    } finally {
      console.error = err;
      store.add = original;
    }
  });

  it("등록 뒤 목록 조회만 실패하면 200 과 빈 목록 (재시도로 중복 등록되지 않게)", async () => {
    const store = getStore();
    const original = store.top;
    store.top = async () => {
      throw new Error("boom");
    };
    const err = console.error;
    console.error = () => {};
    try {
      const res = await post(valid);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.rank).toBe(1);
      expect(json.entry.nickname).toBe("철수");
      expect(json.entries).toEqual([]);
      expect(res.headers.get("cache-control")).toContain("no-store");
    } finally {
      console.error = err;
      store.top = original;
    }
    // 기록은 한 번만 저장되어 있다.
    expect(await getStore().top(RULES_VERSION, 50)).toHaveLength(1);
  });

  it("같은 submitId 두 번 POST → 랭킹 1건", async () => {
    const body = { ...valid, submitId: "0123abcd-0123-4abc-8abc-0123456789ab" };
    const first = await (await post(body)).json();
    const res = await post(body);
    expect(res.status).toBe(200);
    const second = await res.json();
    expect(second.entry).toEqual(first.entry);
    expect(second.entries).toHaveLength(1);
    expect(await getStore().top(RULES_VERSION, 50)).toHaveLength(1);
  });

  it("잘못된 submitId 는 400", async () => {
    const res = await post({ ...valid, submitId: "nope" });
    expect(res.status).toBe(400);
  });
});
