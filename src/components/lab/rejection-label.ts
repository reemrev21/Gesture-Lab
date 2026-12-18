import type { PunchRejection } from "@/lib/gesture/punch";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";

/** 무시된 스윙을 HUD 에 보여 주는 시간(초). 지나면 숨겨서 "지금 한 동작"만 보이게 한다. */
export const REJECTION_SHOW_S = 4;

const TEXT = defineText({
  ko: {
    reason: { slow: "느림", gradual: "완만함", retract: "거두기" } as Record<PunchRejection["reason"], string>,
    entry: "진입",
    now: "방금",
    ago: (s: number) => `${s}초 전`,
  },
  en: {
    reason: { slow: "slow", gradual: "gradual", retract: "retract" },
    entry: "entry",
    now: "just now",
    ago: (s: number) => `${s}s ago`,
  },
});

/**
 * HUD 한 줄. 예: "완만함 2.4 m/s · 9 m/s² · 방금", 막 들어온 손이면 "느림·진입 2.3 m/s · 2 m/s² · 3초 전".
 * 거두기는 펀치마다 생기는 정상 동작이라 보여 주지 않는다.
 * @param ageS 이 거부를 처음 본 뒤 지난 시간(초)
 */
export function formatRejection(r: PunchRejection | null, ageS: number, locale: Locale = DEFAULT_LOCALE): string | null {
  const t = TEXT[locale];
  if (!r || r.reason === "retract" || ageS >= REJECTION_SHOW_S) return null;
  const label = r.entry ? `${t.reason[r.reason]}·${t.entry}` : t.reason[r.reason];
  const age = ageS < 1 ? t.now : t.ago(Math.floor(ageS));
  return `${label} ${r.peakSpeed.toFixed(1)} m/s · ${r.accel.toFixed(0)} m/s² · ${age}`;
}
