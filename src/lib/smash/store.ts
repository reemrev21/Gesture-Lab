import { Redis } from "@upstash/redis";
import type { LeaderboardEntry, RecordInput } from "./record";

// 서버 전용(Route Handler 에서만 쓴다). 클라이언트 번들에 넣지 않는다.

export interface LeaderboardStore {
  /** rank 는 1부터 센다. */
  /** submitId 가 같으면 한 번만 저장하고 같은 기록을 돌려준다(재시도 중복 방지). */
  add(input: RecordInput, now: number, submitId?: string): Promise<{ entry: LeaderboardEntry; rank: number }>;
  top(rulesVersion: number, limit: number): Promise<LeaderboardEntry[]>;
}

const SUFFIX_RADIX = 36;
const SUFFIX_LEN = 6;
const SUFFIX_RANGE = SUFFIX_RADIX ** SUFFIX_LEN;

/** 시각이 앞에 붙으므로 사전순이 곧 등록순이다. */
export function makeEntryId(now: number, rng: () => number = Math.random): string {
  const n = Math.min(SUFFIX_RANGE - 1, Math.floor(rng() * SUFFIX_RANGE));
  return `${String(now).padStart(13, "0")}-${n.toString(SUFFIX_RADIX).padStart(SUFFIX_LEN, "0")}`;
}

/** production 이면 smash:, 아니면 smash:dev: (운영과 개발 기록이 섞이지 않게). */
export const keyPrefix = (vercelEnv: string | undefined) => (vercelEnv === "production" ? "smash:" : "smash:dev:");
export const boardKey = (rulesVersion: number, vercelEnv: string | undefined) =>
  `${keyPrefix(vercelEnv)}v${rulesVersion}:board`;
export const entryKey = (id: string, vercelEnv: string | undefined) => `${keyPrefix(vercelEnv)}entry:${id}`;
export const submitKey = (submitId: string, vercelEnv: string | undefined) =>
  `${keyPrefix(vercelEnv)}submit:${submitId}`;

const SUBMIT_TTL_SEC = 86400;

function makeEntry(input: RecordInput, now: number): LeaderboardEntry {
  return { ...input, id: makeEntryId(now), createdAt: now };
}

/** (timeMs, id) 오름차순. Redis 정렬 집합과 같은 규칙이다. */
function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function createMemoryStore(): LeaderboardStore {
  const entries: LeaderboardEntry[] = [];
  const submitted = new Map<string, string>();
  const board = (rulesVersion: number) =>
    entries.filter((e) => e.rulesVersion === rulesVersion).sort(compareEntries);
  return {
    async add(input, now, submitId) {
      const prevId = submitId ? submitted.get(submitId) : undefined;
      const prev = prevId ? entries.find((e) => e.id === prevId) : undefined;
      const entry = prev ?? makeEntry(input, now);
      if (!prev) {
        entries.push(entry);
        if (submitId) submitted.set(submitId, entry.id);
      }
      return { entry, rank: board(entry.rulesVersion).findIndex((e) => e.id === entry.id) + 1 };
    },
    async top(rulesVersion, limit) {
      return board(rulesVersion).slice(0, limit);
    },
  };
}

export function createRedisStore(redis: Redis, vercelEnv: string | undefined): LeaderboardStore {
  const rankOf = async (entry: LeaderboardEntry) => {
    const index = await redis.zrank(boardKey(entry.rulesVersion, vercelEnv), entry.id);
    return (index ?? 0) + 1;
  };
  return {
    async add(input, now, submitId) {
      const entry = makeEntry(input, now);
      if (submitId) {
        const claimed = await redis.set(submitKey(submitId, vercelEnv), entry.id, { nx: true, ex: SUBMIT_TTL_SEC });
        if (claimed === null) {
          // 같은 판이 이미 올라갔다: 새로 저장하지 않고 기존 기록을 돌려준다.
          const prevId = await redis.get<string>(submitKey(submitId, vercelEnv));
          const prev = prevId ? await redis.get<LeaderboardEntry>(entryKey(prevId, vercelEnv)) : null;
          if (prev) return { entry: prev, rank: await rankOf(prev) };
          throw new Error("같은 제출이 아직 저장 중이에요");
        }
      }
      try {
        // 클라이언트가 객체를 JSON 으로 직렬화해 저장하고, 읽을 때 되돌린다.
        await redis.set(entryKey(entry.id, vercelEnv), entry);
        await redis.zadd(boardKey(entry.rulesVersion, vercelEnv), { score: entry.timeMs, member: entry.id });
      } catch (error) {
        // 저장에 실패했으면 재시도가 막히지 않게 표식을 거둔다.
        if (submitId) await redis.del(submitKey(submitId, vercelEnv)).catch(() => {});
        throw error;
      }
      return { entry, rank: await rankOf(entry) };
    },
    async top(rulesVersion, limit) {
      if (limit <= 0) return [];
      const ids = await redis.zrange<string[]>(boardKey(rulesVersion, vercelEnv), 0, limit - 1);
      if (ids.length === 0) return [];
      const entries = await redis.mget<(LeaderboardEntry | null)[]>(ids.map((id) => entryKey(id, vercelEnv)));
      return entries.filter((e): e is LeaderboardEntry => e !== null);
    },
  };
}

let store: LeaderboardStore | null = null;

function readRedisEnv(): { url: string; token: string } | null {
  const pairs = [
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
  ];
  for (const [url, token] of pairs) if (url && token) return { url, token };
  return null;
}

/** 모듈 안에 한 번만 만든다. Redis 환경 변수가 없으면 메모리 저장소를 쓰고 한 번 경고한다. */
export function getStore(): LeaderboardStore {
  if (store) return store;
  const env = readRedisEnv();
  if (env) {
    store = createRedisStore(new Redis({ url: env.url, token: env.token }), process.env.VERCEL_ENV);
  } else {
    console.warn("[smash] Redis 환경 변수가 없어 메모리 저장소를 씁니다. 서버가 재시작되면 랭킹이 사라져요.");
    store = createMemoryStore();
  }
  return store;
}

/** 테스트용: 환경 변수를 무시하고 새 메모리 저장소로 바꾼다. 경고하지 않는다. */
export function resetStoreForTests(): void {
  store = createMemoryStore();
}
