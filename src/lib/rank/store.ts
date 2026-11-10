import { Redis, type RedisConfigNodejs } from "@upstash/redis";
import { isPuzzleMode, isRunnerMode, type RankEntry, type RankMode, type SubmitResponse, type TopResponse } from "./types";

/**
 * Upstash Redis sorted set 하나에 방식별 랭킹을 둔다. member = 닉네임, score = 기록.
 * time10·퍼즐은 작을수록 좋고(zadd lt, zrank), count30·blade·핸드 러너는 클수록 좋다(zadd gt, zrevrank).
 */

const TOP_N = 10;

/**
 * production 이면 <game>:rank:<mode>, 아니면 <game>:dev:rank:<mode>.
 * game 은 콩 옮기기 bean, 명화 퍼즐 puzzle, 핸드 러너 runner. 콩 키는 처음 정한 그대로 둔다.
 */
export function rankKey(mode: RankMode, vercelEnv: string | undefined): string {
  // 핑거 블레이드는 방식이 하나라 이름을 붙이지 않는다: blade:rank / blade:dev:rank
  if (mode === "blade") return vercelEnv === "production" ? "blade:rank" : "blade:dev:rank";
  const game = isRunnerMode(mode) ? "runner" : isPuzzleMode(mode) ? "puzzle" : "bean";
  return vercelEnv === "production" ? `${game}:rank:${mode}` : `${game}:dev:rank:${mode}`;
}

/**
 * 환경 변수 → 클라이언트 옵션. url 이나 token 이 없으면 null.
 * Vercel Marketplace 의 "Upstash for Redis" 는 KV_REST_API_URL/TOKEN 으로 넣어 준다 (`vercel env ls` 로 확인).
 * Upstash 콘솔에서 직접 만든 DB 는 UPSTASH_REDIS_REST_URL/TOKEN 이므로 둘 다 받는다.
 *
 * 자동 역직렬화는 끈다. 켜 두면 응답 문자열마다 JSON.parse 를 해서 "1e3"·"1.50"·"[1,2]" 같은 닉네임이
 * 1000·1.5·배열로 바뀌어 top 10 에 다르게 보이고 내 줄 강조도 빗나간다. 끄면 zscore 와
 * zrange 의 점수가 문자열로 오므로 아래에서 Number() 로 받는다.
 */
export function redisOptions(env: Record<string, string | undefined>): RedisConfigNodejs | null {
  const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url, token, automaticDeserialization: false };
}

/** 모듈 최상위에서 만들지 않는다 (빌드 시 env 가 없어도 안전) */
export function getRedis(): Redis | null {
  const opts = redisOptions(process.env);
  return opts && new Redis(opts);
}

const lowerIsBetter = (mode: RankMode) => mode !== "count30" && mode !== "blade" && !isRunnerMode(mode);

/** zrange withScores 는 [member, score, member, score, …] 로 온다 */
function toEntries(flat: unknown[]): RankEntry[] {
  const entries: RankEntry[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) {
    entries.push({ rank: entries.length + 1, nick: String(flat[i]), score: Number(flat[i + 1]) });
  }
  return entries;
}

/** 상위 10, total = ZCARD */
export async function readTop(redis: Redis, mode: RankMode): Promise<TopResponse> {
  const key = rankKey(mode, process.env.VERCEL_ENV);
  const [flat, total] = await Promise.all([
    redis.zrange<unknown[]>(key, 0, TOP_N - 1, { withScores: true, rev: !lowerIsBetter(mode) }),
    redis.zcard(key),
  ]);
  return { mode, total, top: toEntries(flat) };
}

/** 닉네임당 최고 기록만 남긴다. 새 member 는 lt/gt 와 무관하게 들어간다 */
export async function submitScore(redis: Redis, mode: RankMode, nick: string, score: number): Promise<SubmitResponse> {
  const key = rankKey(mode, process.env.VERCEL_ENV);
  const lower = lowerIsBetter(mode);

  await redis.zadd(key, lower ? { lt: true } : { gt: true }, { score, member: nick });

  const [best, rankIdx, { total, top }] = await Promise.all([
    redis.zscore(key, nick),
    lower ? redis.zrank(key, nick) : redis.zrevrank(key, nick),
    readTop(redis, mode),
  ]);
  // 자동 역직렬화를 껐으므로 zscore 는 "5000" 처럼 문자열로 온다
  const savedBest = best === null ? score : Number(best);

  return {
    mode,
    rank: (rankIdx ?? 0) + 1,
    total,
    best: savedBest,
    updated: savedBest === score,
    top,
  };
}
