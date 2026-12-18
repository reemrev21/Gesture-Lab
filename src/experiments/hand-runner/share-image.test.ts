import { describe, expect, it } from "vitest";
import type { RunnerMode } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";
import { shareCard } from "./share-image";

function result(mode: RunnerMode, over: Partial<RunnerResult> = {}): RunnerResult {
  return {
    mode,
    value: mode === "runner30" ? 12850 : 2450,
    score: mode === "runner30" ? 12850 : 3400,
    distanceM: mode === "runner30" ? 405 : 2450,
    maxCombo: 14,
    tally: { dodged: 21, opened: 6, crashed: 2 },
    newRecord: false,
    firstRecord: false,
    ...over,
  };
}

const DATE = new Date(2026, 10, 10, 9, 30);

describe("shareCard", () => {
  it("챌린지: mode '30초 챌린지', record '12,850점', 보너스 줄 없음", () => {
    const card = shareCard(result("runner30"), null, DATE, "ko");
    expect(card.title).toBe("Hand Runner");
    expect(card.mode).toBe("30초 챌린지");
    expect(card.record).toBe("12,850점");
    expect(card.lines).toEqual(["최대 콤보 14", "피하기 21 · 열기 6 · 충돌 2"]);
  });

  it("무한: record '2,450m', 보너스 점수 줄 있음", () => {
    const card = shareCard(result("runnerEndless"), null, DATE, "ko");
    expect(card.mode).toBe("무한 러닝");
    expect(card.record).toBe("2,450m");
    expect(card.lines).toEqual(["최대 콤보 14", "피하기 21 · 열기 6 · 충돌 2", "보너스 3,400점"]);
  });

  it("닉네임 null 이면 닉네임 줄이 없고, 있으면 마지막 줄", () => {
    expect(shareCard(result("runner30"), null, DATE).lines).toHaveLength(2);
    expect(shareCard(result("runner30"), "", DATE).lines).toHaveLength(2);
    expect(shareCard(result("runner30"), "영희", DATE).lines.at(-1)).toBe("영희");
  });

  it("badge: newRecord → 'NEW RECORD', firstRecord → '첫 기록', 둘 다 아니면 null", () => {
    expect(shareCard(result("runner30", { newRecord: true }), null, DATE, "ko").badge).toBe("NEW RECORD");
    expect(shareCard(result("runner30", { firstRecord: true }), null, DATE, "ko").badge).toBe("첫 기록");
    expect(shareCard(result("runner30"), null, DATE, "ko").badge).toBeNull();
  });

  it("footer 는 'Gesture Lab · 022 Hand Runner · 2026.11.10'", () => {
    expect(shareCard(result("runner30"), null, DATE, "ko").footer).toBe("Gesture Lab · 022 Hand Runner · 2026.11.10");
    expect(shareCard(result("runner30"), null, new Date(2027, 0, 5), "ko").footer).toBe("Gesture Lab · 022 Hand Runner · 2027.01.05");
  });

  it("영어: 글·뱃지·날짜를 영어로", () => {
    const card = shareCard(result("runnerEndless", { firstRecord: true }), null, DATE, "en");
    expect(card.locale).toBe("en");
    expect(card.mode).toBe("Endless Run");
    expect(card.record).toBe("2,450 m");
    expect(card.lines).toEqual(["Max combo 14", "Dodged 21 · Opened 6 · Crashed 2", "Bonus 3,400 pts"]);
    expect(card.badge).toBe("FIRST RECORD");
    expect(card.footer).toBe("Gesture Lab · 022 Hand Runner · Nov 10, 2026");
  });
});
