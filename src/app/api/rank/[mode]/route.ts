import { connection } from "next/server";
import { isRankMode, validateSubmission } from "@/lib/rank/score";
import { getRedis, readTop, submitScore } from "@/lib/rank/store";

/**
 * GET  /api/rank/[mode]  → TopResponse
 * POST /api/rank/[mode]  { nick, ms } | { nick, count, lastInMs } → SubmitResponse
 *
 * 서버로 오는 것은 닉네임과 점수뿐. 랭킹은 요청마다 바뀌므로 둘 다 요청 시점에 실행한다.
 */

type Ctx = { params: Promise<{ mode: string }> };

const unavailable = () => Response.json({ error: "ranking-unavailable" }, { status: 503 });

export async function GET(_req: Request, { params }: Ctx) {
  await connection();
  const { mode } = await params;
  if (!isRankMode(mode)) return Response.json({ error: "unknown-mode" }, { status: 404 });

  const redis = getRedis();
  if (!redis) return unavailable();

  try {
    return Response.json(await readTop(redis, mode));
  } catch (err) {
    console.error("[rank] readTop failed", err);
    return unavailable();
  }
}

export async function POST(req: Request, { params }: Ctx) {
  await connection();
  const { mode } = await params;
  if (!isRankMode(mode)) return Response.json({ error: "unknown-mode" }, { status: 404 });

  const redis = getRedis();
  if (!redis) return unavailable();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid-json" }, { status: 400 });
  }

  const v = validateSubmission(mode, body);
  if (!v.ok) return Response.json({ error: v.error }, { status: 400 });

  try {
    return Response.json(await submitScore(redis, mode, v.nick, v.score));
  } catch (err) {
    console.error("[rank] submitScore failed", err);
    return unavailable();
  }
}
