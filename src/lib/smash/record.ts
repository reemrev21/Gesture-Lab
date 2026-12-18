import { DEFAULT_PUNCH_OPTIONS, powerFromSpeed } from "../gesture/punch";
import { DEFAULT_LOCALE, defineText, type Locale } from "../i18n";
import { RULES_VERSION } from "./damage";

// 서버(Route Handler)와 클라이언트(전송 전 확인)가 함께 쓴다. window·Node 전용 API 금지.

export const NICKNAME_MAX = 12;
/** 탐욕 최선 플레이가 현재 수치에서 5회 필요하므로, 그보다 하나 낮게 잡은 가벼운 부정 기록 하한이다. 증명된 최솟값이 아니다. */
export const MIN_HITS = 4;
/** 한 손 연속 펀치 최소 간격: 쿨다운 150ms + 30fps 약 2프레임. */
export const MIN_GAP_PER_HAND_MS = 200;
export const MAX_TIME_MS = 1_800_000;
export const MAX_HITS = 2000;
/** 속도 상한(손 추적을 놓친 보너스 포함)에서 나오는 최대 타격력. */
export const MAX_POWER_N = Math.ceil(
  powerFromSpeed(DEFAULT_PUNCH_OPTIONS.maxSpeed * DEFAULT_PUNCH_OPTIONS.lostBonus),
);

export interface RecordInput {
  nickname: string;
  timeMs: number;
  hits: number;
  bestPowerN: number;
  rulesVersion: number;
}

export interface LeaderboardEntry extends RecordInput {
  id: string;
  createdAt: number;
}

/** 판마다 클라이언트가 만드는 멱등 키(소문자 UUID 형식). */
export const SUBMIT_ID_PATTERN = /^[0-9a-f-]{36}$/;

export type Validation = { ok: true; value: RecordInput; submitId?: string } | { ok: false; error: string };

/** 앞뒤 공백 제거·NFC 정규화 후 1~12자(코드 포인트), 제어 문자 금지. 아니면 null. */
export function normalizeNickname(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().normalize("NFC");
  const len = [...s].length;
  if (len < 1 || len > NICKNAME_MAX) return null;
  if (/\p{Cc}/u.test(s)) return null;
  return s;
}

/** 두 손을 번갈아 친다고 보고, 해당 펀치 수에 걸릴 수밖에 없는 최소 시간. */
export function minTimeMs(hits: number): number {
  return Math.max(0, (Math.ceil(hits / 2) - 1) * MIN_GAP_PER_HAND_MS);
}

/** 검증 실패 문구. 서버가 응답에 실어 보내고 클라이언트가 그대로 보여 준다. */
export const RECORD_ERROR = defineText({
  ko: {
    format: "기록 형식이 올바르지 않아요.",
    nickname: `닉네임은 공백 없이 1~${NICKNAME_MAX}자로 적어 주세요.`,
    value: "기록 값이 올바르지 않아요.",
    rules: "게임 규칙이 바뀌었어요. 페이지를 새로고침한 뒤 다시 도전해 주세요.",
    hits: "펀치 횟수가 올바르지 않은 기록이에요.",
    tooLong: "기록 시간이 너무 길어요.",
    tooFast: "사람이 낼 수 없는 속도의 기록이에요.",
    power: "타격력 값이 올바르지 않은 기록이에요.",
  },
  en: {
    format: "The record is malformed.",
    nickname: `Nickname must be 1–${NICKNAME_MAX} characters with no leading or trailing spaces.`,
    value: "The record has invalid values.",
    rules: "The game rules have changed. Reload the page and try again.",
    hits: "The punch count in this record is invalid.",
    tooLong: "The record time is too long.",
    tooFast: "That's faster than humanly possible.",
    power: "The punch power in this record is invalid.",
  },
});

export function validateRecord(body: unknown, locale: Locale = DEFAULT_LOCALE): Validation {
  const t = RECORD_ERROR[locale];
  const fail = (error: string): Validation => ({ ok: false, error });
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail(t.format);
  }
  const b = body as Record<string, unknown>;

  let submitId: string | undefined;
  if (b.submitId !== undefined) {
    if (typeof b.submitId !== "string" || !SUBMIT_ID_PATTERN.test(b.submitId)) return fail(t.format);
    submitId = b.submitId;
  }

  const nickname = normalizeNickname(b.nickname);
  if (nickname === null) return fail(t.nickname);

  const nums: Record<"timeMs" | "hits" | "bestPowerN" | "rulesVersion", number> = {
    timeMs: 0,
    hits: 0,
    bestPowerN: 0,
    rulesVersion: 0,
  };
  for (const key of Object.keys(nums) as Array<keyof typeof nums>) {
    const v = b[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return fail(t.value);
    nums[key] = Math.round(v);
  }
  const { timeMs, hits, bestPowerN, rulesVersion } = nums;

  if (rulesVersion !== RULES_VERSION) return fail(t.rules);
  if (hits < MIN_HITS || hits > MAX_HITS) return fail(t.hits);
  if (timeMs > MAX_TIME_MS) return fail(t.tooLong);
  if (timeMs < minTimeMs(hits)) return fail(t.tooFast);
  if (bestPowerN <= 0 || bestPowerN > MAX_POWER_N) return fail(t.power);

  return { ok: true, value: { nickname, timeMs, hits, bestPowerN, rulesVersion }, ...(submitId ? { submitId } : {}) };
}
