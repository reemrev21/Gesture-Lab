import { describe, expect, it } from "vitest";
import { DamageGrid, RULES_VERSION, SCREEN_H, SCREEN_W } from "./damage";
import {
  MAX_POWER_N,
  MAX_TIME_MS,
  MIN_HITS,
  minTimeMs,
  normalizeNickname,
  RECORD_ERROR,
  validateRecord,
} from "./record";

const good = { nickname: "철수", timeMs: 12345, hits: 20, bestPowerN: 2100, rulesVersion: RULES_VERSION };

describe("normalizeNickname", () => {
  it.each([
    ["  철수 ", "철수"],
    ["가나다라마바사아자차카타", "가나다라마바사아자차카타"],
    ["👊👊", "👊👊"],
  ])("%j → %j", (raw, out) => expect(normalizeNickname(raw)).toBe(out));
  it.each(["", "   ", "가나다라마바사아자차카타파", "a\u0007b", 42, null])("%j 는 거절", (raw) =>
    expect(normalizeNickname(raw)).toBeNull(),
  );
});

it("minTimeMs: 두 손 번갈아 치기 기준", () => {
  expect(minTimeMs(1)).toBe(0);
  expect(minTimeMs(4)).toBe(200);
  expect(minTimeMs(5)).toBe(400);
});

describe("validateRecord", () => {
  it("정상 기록은 통과하고 닉네임이 정리된다", () =>
    expect(validateRecord({ ...good, nickname: " 철수 ", extra: 1 })).toEqual({ ok: true, value: good }));
  it("수치는 반올림한다", () => {
    const r = validateRecord({ ...good, timeMs: 12345.6 });
    expect(r).toEqual({ ok: true, value: { ...good, timeMs: 12346 } });
  });
  it("문자열 수치는 강제 변환하지 않고 거절한다", () =>
    expect(validateRecord({ ...good, hits: "20" }).ok).toBe(false));
  it.each([
    ["펀치 수 부족", { ...good, hits: MIN_HITS - 1 }],
    ["불가능하게 빠름", { ...good, hits: 20, timeMs: minTimeMs(20) - 1 }],
    ["이전 규칙 버전", { ...good, rulesVersion: RULES_VERSION + 1 }],
    ["타격력 초과", { ...good, bestPowerN: MAX_POWER_N + 1 }],
    ["타격력 0", { ...good, bestPowerN: 0 }],
    ["시간 초과", { ...good, timeMs: MAX_TIME_MS + 1 }],
    ["NaN", { ...good, timeMs: Number.NaN }],
    ["필드 없음", { nickname: "철수" }],
    ["객체 아님", "hello"],
    ["배열", []],
    ["null", null],
    ["대문자 submitId", { ...good, submitId: "0123ABCD-0123-4ABC-8ABC-0123456789AB" }],
    ["짧은 submitId", { ...good, submitId: "abc" }],
    ["문자열 아닌 submitId", { ...good, submitId: 7 }],
  ])("%s → 거절", (_, body) => {
    const r = validateRecord(body);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });
});

it("탐욕 최선 플레이도 MIN_HITS 번 이상 쳐야 무너진다(수치 조정 감시용)", () => {
  // 하한의 증명이 아니라 감시 장치다. 파손 수치를 바꿔 붕괴가 훨씬 쉬워지면 이 테스트가 깨진다.
  // 탐욕 탐색: 매번 25px 격자 위의 모든 점 중 "새로 깨지는 칸 수, 같으면 총 피해"가 가장 큰 곳을 k=1 로 친다.
  // DamageGrid 의 깨짐 카운터는 비공개라 복제할 수 없어, 지금까지 고른 타격을 새 격자에 다시 쳐서 상태를 만든다.
  const STEP = 25;
  const chosen: Array<[number, number]> = [];
  const replay = () => {
    const g = new DamageGrid();
    for (const [x, y] of chosen) g.hit(x, y, 1);
    return g;
  };
  const sum = (hp: Float32Array) => hp.reduce((a, v) => a + Math.max(0, v), 0);
  let grid = replay();
  while (!grid.collapsed && chosen.length < 100) {
    const before = sum(grid.hp);
    let best: [number, number] = [0, 0];
    let bestBroken = -1;
    let bestDmg = -1;
    for (let x = 0; x <= SCREEN_W; x += STEP) {
      for (let y = 0; y <= SCREEN_H; y += STEP) {
        const trial = replay();
        const broken = trial.hit(x, y, 1).newlyBroken.length;
        const dmg = before - sum(trial.hp);
        if (broken > bestBroken || (broken === bestBroken && dmg > bestDmg)) {
          best = [x, y];
          bestBroken = broken;
          bestDmg = dmg;
        }
      }
    }
    chosen.push(best);
    grid = replay();
  }
  expect(grid.collapsed).toBe(true);
  expect(chosen.length).toBeGreaterThanOrEqual(MIN_HITS);
});

describe("submitId", () => {
  const id = "0123abcd-0123-4abc-8abc-0123456789ab";
  it("올바른 형식은 통과하고 결과에 담긴다 (value 에는 섞이지 않는다)", () => {
    const r = validateRecord({ ...good, submitId: id });
    expect(r).toMatchObject({ ok: true, submitId: id });
    if (r.ok) expect(r.value).toEqual(good);
  });
  it("없으면 지금처럼 통과한다 (하위 호환)", () => {
    const r = validateRecord(good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.submitId).toBeUndefined();
  });
});

describe("오류 문구 언어", () => {
  it("기본은 한국어", () =>
    expect(validateRecord({ ...good, nickname: "" })).toEqual({ ok: false, error: RECORD_ERROR.ko.nickname }));
  it("en 이면 영어", () => {
    expect(validateRecord({ ...good, nickname: "" }, "en")).toEqual({ ok: false, error: RECORD_ERROR.en.nickname });
    expect(validateRecord({ ...good, hits: 20, timeMs: 0 }, "en")).toEqual({
      ok: false,
      error: "That's faster than humanly possible.",
    });
  });
  it("영어 문구에는 한글이 없다", () => {
    for (const msg of Object.values(RECORD_ERROR.en)) expect(msg).not.toMatch(/[가-힣]/);
  });
});
