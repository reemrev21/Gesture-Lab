import { config } from "@/lib/config";
import type { CardHandState, CardRecord, CardsFrame, CountKey } from "@/lib/gesture/cards";
import { HANDS } from "@/lib/gesture/two-hand";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";

/** 손바닥 뒤집기를 확정하는 기울기(°). commitFacing 0.17 → 약 100° */
export const COMMIT_DEG = Math.round((Math.acos(-config.cards.turn.commitFacing) * 180) / Math.PI);
/** 카드가 따라 돌기 시작하는 기울기(°). startFacing 0.7 → 약 46° */
export const START_DEG = Math.round((Math.acos(config.cards.turn.startFacing) * 180) / Math.PI);

export type HandState = "lost" | "turning" | "swing" | "pinched" | "open" | "other";

const TEXT = defineText({
  ko: {
    reason: { return: "되돌림", slow: "느림", gradual: "완만", diagonal: "비스듬", short: "짧음" },
    swiped: "넘김",
    flip: "뒤집기",
    swipes: "넘김",
    flips: "뒤집기",
    ignored: "무시",
    palm: "손바닥",
    pinch: "집게",
    turnStopped: "돌다 맒",
    turnTooLong: "너무 오래 돌림",
    pinchTilted: "집게 기울어짐",
    pinchWhileTurning: "돌리는 중 집게",
    state: {
      lost: "놓침",
      turning: "돌리는 중",
      swing: "쓸기",
      pinched: "집게",
      open: "편 손",
      other: "주먹 등",
    } as Record<HandState, string>,
    hint: {
      duplicate: "두 손이 같은 손으로 잡혔어요",
      none: "손이 보이지 않아요",
      turning: (deg: number) => `${deg}° 를 넘기면 뒤집혀요`,
      armed: "그대로 손을 돌리면 카드가 따라 돕니다",
      open: "옆으로 쓸거나 손바닥을 뒤집어 보세요",
      closed: "손가락을 모두 펴 보세요",
    },
  },
  en: {
    reason: { return: "Returned", slow: "Slow", gradual: "Gradual", diagonal: "Diagonal", short: "Short" },
    swiped: "Swipe",
    flip: "Flip",
    swipes: "Swipes",
    flips: "Flips",
    ignored: "Ignored",
    palm: "Palm",
    pinch: "Pinch",
    turnStopped: "Turn stopped",
    turnTooLong: "Turned too long",
    pinchTilted: "Pinch tilted",
    pinchWhileTurning: "Pinch while turning",
    state: {
      lost: "Lost",
      turning: "Turning",
      swing: "Swiping",
      pinched: "Pinch",
      open: "Open hand",
      other: "Other",
    },
    hint: {
      duplicate: "Both hands were read as the same hand",
      none: "No hands in view",
      turning: (deg: number) => `Turn past ${deg}° to flip`,
      armed: "Keep turning your hand and the card turns with it",
      open: "Swipe sideways or turn your palm over",
      closed: "Spread all your fingers",
    },
  },
});

/** 판정 표시줄 한 줄. 인정(accepted)은 밝게, 무시는 흐리게 쓴다 */
export function recordLine(r: CardRecord, locale: Locale = DEFAULT_LOCALE): { text: string; accepted: boolean } {
  const t = TEXT[locale];
  if (r.kind === "stroke") {
    if (r.verdict === "swipe") {
      return { text: `${r.dir === "left" ? "←" : "→"} ${t.swiped} ${r.peakSpeed.toFixed(1)} m/s`, accepted: true };
    }
    const reason = t.reason[r.verdict];
    return {
      text: r.verdict === "slow" ? `${t.ignored} · ${reason} ${r.peakSpeed.toFixed(1)} m/s` : `${t.ignored} · ${reason}`,
      accepted: false,
    };
  }
  if (r.kind === "turn") {
    const deg = `${Math.round(r.maxAngle)}°`;
    if (r.verdict === "flip") return { text: `${t.flip} · ${t.palm} ${deg}`, accepted: true };
    return { text: `${t.ignored} · ${r.verdict === "abort" ? t.turnStopped : t.turnTooLong} ${deg}`, accepted: false };
  }
  if (r.verdict === "flip") return { text: `${t.flip} · ${t.pinch}`, accepted: true };
  return { text: `${t.ignored} · ${r.verdict === "tilted" ? t.pinchTilted : t.pinchWhileTurning}`, accepted: false };
}

/** 손 칩과 측정기의 상태 (CSS data-state 에도 쓴다) */
export function handState(h: CardHandState): HandState {
  if (!h.visible) return "lost";
  if (h.phase === "turning") return "turning";
  if (h.phase === "swing") return "swing";
  if (h.pinched) return "pinched";
  if (h.open) return "open";
  return "other";
}

export function stateLabel(state: HandState, locale: Locale = DEFAULT_LOCALE): string {
  return TEXT[locale].state[state];
}

/** 손 칩과 측정기의 상태 글자 */
export function handLabel(h: CardHandState, locale: Locale = DEFAULT_LOCALE): string {
  return stateLabel(handState(h), locale);
}

/** 아래 판 안내 문구. 보이는 손 가운데 가장 앞선 단계를 따른다 */
export function hintFor(f: CardsFrame, locale: Locale = DEFAULT_LOCALE): string {
  const t = TEXT[locale].hint;
  if (f.duplicate) return t.duplicate;
  const seen = HANDS.map((hand) => f[hand]).filter((h) => h.visible);
  if (seen.length === 0) return t.none;
  if (seen.some((h) => h.phase === "turning")) return t.turning(COMMIT_DEG);
  if (seen.some((h) => h.phase === "armed")) return t.armed;
  if (seen.some((h) => h.open)) return t.open;
  return t.closed;
}

export interface CountGroup {
  title: string;
  items: { label: string; value: number }[];
}

/** 아래 판 오른쪽 개수 */
export function countGroups(c: Record<CountKey, number>, locale: Locale = DEFAULT_LOCALE): CountGroup[] {
  const t = TEXT[locale];
  return [
    {
      title: t.swipes,
      items: [
        { label: "←", value: c.swipeLeft },
        { label: "→", value: c.swipeRight },
      ],
    },
    {
      title: t.flips,
      items: [
        { label: t.palm, value: c.flipPalm },
        { label: t.pinch, value: c.flipPinch },
      ],
    },
    {
      title: t.ignored,
      items: [
        { label: t.reason.slow, value: c.slow },
        { label: t.reason.gradual, value: c.gradual },
        { label: t.reason.diagonal, value: c.diagonal },
        { label: t.reason.short, value: c.short },
        { label: t.reason.return, value: c.return },
        { label: t.turnStopped, value: c.turnAbort + c.turnTimeout },
        { label: t.pinch, value: c.pinchIgnored },
      ],
    },
  ];
}
