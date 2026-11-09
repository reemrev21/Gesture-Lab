import { connection } from "next/server";
import { RULES_VERSION } from "../../../../lib/smash/damage";
import { validateRecord, type LeaderboardEntry } from "../../../../lib/smash/record";
import { getStore, type LeaderboardStore } from "../../../../lib/smash/store";

const TOP_LIMIT = 50;
const HEADERS = { "Cache-Control": "no-store" };
const STORE_ERROR = "랭킹 서버에 연결하지 못했어요";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

function storeFailure(error: unknown) {
  // 비밀 값이 섞이지 않도록 메시지만 남긴다.
  console.error("[smash] 랭킹 저장소 오류:", error instanceof Error ? error.message : "알 수 없는 오류");
  return json({ error: STORE_ERROR }, 503);
}

export async function GET() {
  // 메모리 저장소는 네트워크를 타지 않아 빌드 때 미리 그려질 수 있다. 요청 때만 실행하게 막는다.
  await connection();
  try {
    return json({ entries: await getStore().top(RULES_VERSION, TOP_LIMIT) });
  } catch (error) {
    return storeFailure(error);
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "기록 형식이 올바르지 않아요." }, 400);
  }
  const result = validateRecord(body);
  if (!result.ok) return json({ error: result.error }, 400);

  let store: LeaderboardStore;
  let added: Awaited<ReturnType<LeaderboardStore["add"]>>;
  try {
    store = getStore();
    added = await store.add(result.value, Date.now(), result.submitId);
  } catch (error) {
    return storeFailure(error);
  }
  const { entry, rank } = added;

  // 기록은 이미 저장됐다. 여기서 503 을 주면 클라이언트가 다시 보내 같은 기록이 두 번 올라가므로,
  // 목록 조회만 실패했을 때는 빈 목록으로 성공을 알리고 클라이언트가 GET 으로 다시 받게 한다.
  let entries: LeaderboardEntry[] = [];
  try {
    entries = await store.top(RULES_VERSION, TOP_LIMIT);
  } catch (error) {
    console.error("[smash] 등록 뒤 랭킹 조회 실패:", error instanceof Error ? error.message : "알 수 없는 오류");
  }
  return json({ entry, rank, entries });
}
