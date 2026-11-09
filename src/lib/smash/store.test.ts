import { describe, expect, it, vi } from "vitest";
import type { RecordInput } from "./record";
import type { Redis } from "@upstash/redis";
import {
  boardKey,
  createMemoryStore,
  createRedisStore,
  entryKey,
  getStore,
  makeEntryId,
  resetStoreForTests,
  submitKey,
} from "./store";

const rec = (nickname: string, timeMs: number, rulesVersion = 1): RecordInput => ({
  nickname,
  timeMs,
  hits: 10,
  bestPowerN: 1500,
  rulesVersion,
});

describe("메모리 저장소", () => {
  it("시간 오름차순, 같은 시간이면 먼저 등록한 기록이 위", async () => {
    const s = createMemoryStore();
    await s.add(rec("B", 9000), 2);
    await s.add(rec("A", 5000), 3);
    await s.add(rec("C", 9000), 4);
    expect((await s.top(1, 50)).map((e) => e.nickname)).toEqual(["A", "B", "C"]);
  });

  it("add 는 1부터 센 순위를 돌려준다", async () => {
    const s = createMemoryStore();
    expect((await s.add(rec("A", 5000), 1)).rank).toBe(1);
    expect((await s.add(rec("B", 7000), 2)).rank).toBe(2);
    expect((await s.add(rec("C", 3000), 3)).rank).toBe(1);
  });

  it("add 는 만든 기록(id, createdAt)을 돌려준다", async () => {
    const s = createMemoryStore();
    const { entry } = await s.add(rec("A", 5000), 42);
    expect(entry).toMatchObject({ ...rec("A", 5000), createdAt: 42 });
    expect(entry.id).toMatch(/^0{11}42-[0-9a-z]{6}$/);
  });

  it("같은 닉네임도 모두 남는다", async () => {
    const s = createMemoryStore();
    await s.add(rec("철수", 5000), 1);
    await s.add(rec("철수", 6000), 2);
    expect(await s.top(1, 50)).toHaveLength(2);
  });

  it("다른 규칙 버전은 보이지 않는다", async () => {
    const s = createMemoryStore();
    await s.add(rec("A", 5000, 1), 1);
    await s.add(rec("B", 1000, 2), 2);
    expect((await s.top(1, 50)).map((e) => e.nickname)).toEqual(["A"]);
    expect((await s.add(rec("C", 9000, 2), 3)).rank).toBe(2);
  });

  it("50위 밖 기록은 top 에 없지만 순위는 받는다", async () => {
    const s = createMemoryStore();
    let last = 0;
    for (let i = 0; i < 51; i++) last = (await s.add(rec(`P${i}`, 1000 + i), i + 1)).rank;
    expect(last).toBe(51);
    expect(await s.top(1, 50)).toHaveLength(50);
  });

  it("저장소끼리 기록을 공유하지 않는다", async () => {
    const a = createMemoryStore();
    const b = createMemoryStore();
    await a.add(rec("A", 5000), 1);
    expect(await b.top(1, 50)).toEqual([]);
  });
});

describe("makeEntryId", () => {
  it("시각 순서대로 정렬된다", () => {
    expect(makeEntryId(5, () => 0.5) < makeEntryId(40, () => 0.1)).toBe(true);
    expect(makeEntryId(5, () => 0.5)).toMatch(/^0{12}5-[0-9a-z]{6}$/);
  });

  it("rng 가 1 에 가까워도 6자리를 지킨다", () => {
    expect(makeEntryId(1, () => 0.9999999999)).toMatch(/^0{12}1-[0-9a-z]{6}$/);
    expect(makeEntryId(1, () => 0)).toMatch(/^0{12}1-0{6}$/);
  });
});

describe("getStore / resetStoreForTests", () => {
  it("reset 뒤 getStore 는 경고 없이 동작하는 메모리 저장소다", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    resetStoreForTests();
    const s = getStore();
    expect(getStore()).toBe(s);
    await s.add(rec("A", 5000), 1);
    expect((await s.top(1, 50)).map((e) => e.nickname)).toEqual(["A"]);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("reset 하면 기록이 비워진다", async () => {
    resetStoreForTests();
    await getStore().add(rec("A", 5000), 1);
    resetStoreForTests();
    expect(await getStore().top(1, 50)).toEqual([]);
  });
});

describe("저장소 키 (운영/개발 분리)", () => {
  it("production 이면 smash:", () => {
    expect(boardKey(1, "production")).toBe("smash:v1:board");
    expect(entryKey("x", "production")).toBe("smash:entry:x");
    expect(submitKey("s", "production")).toBe("smash:submit:s");
  });
  it.each([undefined, "preview", "development"])("%s 이면 smash:dev:", (env) => {
    expect(boardKey(1, env)).toBe("smash:dev:v1:board");
    expect(entryKey("x", env)).toBe("smash:dev:entry:x");
    expect(submitKey("s", env)).toBe("smash:dev:submit:s");
  });
});

const SID = "0123abcd-0123-4abc-8abc-0123456789ab";

describe("멱등 제출 (메모리)", () => {
  it("같은 submitId 두 번이면 1건만 저장되고 같은 entry 를 돌려준다", async () => {
    const s = createMemoryStore();
    const a = await s.add(rec("A", 5000), 1, SID);
    const b = await s.add(rec("A", 5000), 2, SID);
    expect(b.entry).toEqual(a.entry);
    expect(b.rank).toBe(a.rank);
    expect(await s.top(1, 50)).toHaveLength(1);
  });
  it("submitId 가 다르거나 없으면 따로 저장된다", async () => {
    const s = createMemoryStore();
    await s.add(rec("A", 5000), 1, SID);
    await s.add(rec("A", 5000), 2, "11111111-1111-4111-8111-111111111111");
    await s.add(rec("A", 5000), 3);
    expect(await s.top(1, 50)).toHaveLength(3);
  });
});

/** 필요한 메서드만 가진 가짜 Redis. 호출한 키를 기록한다. */
function fakeRedis() {
  const kv = new Map<string, unknown>();
  const zset = new Map<string, Map<string, number>>();
  const log: string[] = [];
  const redis = {
    async set(key: string, value: unknown, opts?: { nx?: boolean; ex?: number }) {
      log.push(`set ${key}${opts?.nx ? " nx" : ""}${opts?.ex ? ` ex${opts.ex}` : ""}`);
      if (opts?.nx && kv.has(key)) return null;
      kv.set(key, value);
      return "OK";
    },
    async get(key: string) {
      return kv.get(key) ?? null;
    },
    async del(key: string) {
      log.push(`del ${key}`);
      return kv.delete(key) ? 1 : 0;
    },
    async zadd(key: string, m: { score: number; member: string }) {
      log.push(`zadd ${key}`);
      if (!zset.has(key)) zset.set(key, new Map());
      zset.get(key)!.set(m.member, m.score);
      return 1;
    },
    async zrank(key: string, member: string) {
      const sorted = [...(zset.get(key) ?? [])].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1));
      const i = sorted.findIndex(([id]) => id === member);
      return i < 0 ? null : i;
    },
    async zrange(key: string, start: number, stop: number) {
      const sorted = [...(zset.get(key) ?? [])].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1));
      return sorted.slice(start, stop + 1).map(([id]) => id);
    },
    async mget(...args: Array<string | string[]>) {
      return args.flat().map((k) => kv.get(k) ?? null);
    },
  };
  return { redis: redis as unknown as Redis, kv, log };
}

describe("Redis 저장소 (가짜 redis)", () => {
  it("개발 환경에서는 smash:dev: 키만 쓴다", async () => {
    const { redis, log } = fakeRedis();
    const s = createRedisStore(redis, undefined);
    await s.add(rec("A", 5000), 1, SID);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l.split(" ")[1].startsWith("smash:dev:"))).toBe(true);
    expect(log).toContain(`set smash:dev:submit:${SID} nx ex86400`);
  });

  it("production 에서는 smash: 키를 쓴다", async () => {
    const { redis, log } = fakeRedis();
    await createRedisStore(redis, "production").add(rec("A", 5000), 1, SID);
    expect(log.every((l) => /^\w+ smash:(?!dev:)/.test(l))).toBe(true);
  });

  it("같은 submitId 두 번이면 1건만 저장되고 같은 entry 와 순위를 돌려준다", async () => {
    const { redis } = fakeRedis();
    const s = createRedisStore(redis, "production");
    await s.add(rec("B", 3000), 1);
    const a = await s.add(rec("A", 5000), 2, SID);
    const b = await s.add(rec("A", 5000), 3, SID);
    expect(b.entry).toEqual(a.entry);
    expect(b.rank).toBe(2);
    expect(await s.top(1, 50)).toHaveLength(2);
  });

  it("submitId 없이도 예전처럼 저장된다", async () => {
    const { redis } = fakeRedis();
    const s = createRedisStore(redis, "production");
    expect((await s.add(rec("A", 5000), 1)).rank).toBe(1);
    expect(await s.top(1, 50)).toHaveLength(1);
  });

  it("저장이 실패하면 표식을 거둬 재시도할 수 있다", async () => {
    const { redis, kv } = fakeRedis();
    const realZadd = redis.zadd.bind(redis);
    (redis as unknown as { zadd: unknown }).zadd = async () => {
      throw new Error("boom");
    };
    const s = createRedisStore(redis, "production");
    await expect(s.add(rec("A", 5000), 1, SID)).rejects.toThrow("boom");
    expect(kv.has(`smash:submit:${SID}`)).toBe(false);
    (redis as unknown as { zadd: unknown }).zadd = realZadd;
    expect((await s.add(rec("A", 5000), 2, SID)).rank).toBe(1);
  });
});
