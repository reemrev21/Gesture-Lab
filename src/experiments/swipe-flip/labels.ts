import { config } from "@/lib/config";
import type { CardHandState, CardRecord, CardsFrame, CountKey } from "@/lib/gesture/cards";
import { HANDS } from "@/lib/gesture/two-hand";

/** 손바닥 뒤집기를 확정하는 기울기(°). commitFacing 0.17 → 약 100° */
export const COMMIT_DEG = Math.round((Math.acos(-config.cards.turn.commitFacing) * 180) / Math.PI);
/** 카드가 따라 돌기 시작하는 기울기(°). startFacing 0.7 → 약 46° */
export const START_DEG = Math.round((Math.acos(config.cards.turn.startFacing) * 180) / Math.PI);

const STROKE_REASON = {
  return: "되돌림",
  slow: "느림",
  gradual: "완만",
  diagonal: "비스듬",
  short: "짧음",
} as const;

/** 판정 표시줄 한 줄. 인정(accepted)은 밝게, 무시는 흐리게 쓴다 */
export function recordLine(r: CardRecord): { text: string; accepted: boolean } {
  if (r.kind === "stroke") {
    if (r.verdict === "swipe") {
      return { text: `${r.dir === "left" ? "←" : "→"} 넘김 ${r.peakSpeed.toFixed(1)} m/s`, accepted: true };
    }
    const reason = STROKE_REASON[r.verdict];
    return { text: r.verdict === "slow" ? `무시 · ${reason} ${r.peakSpeed.toFixed(1)} m/s` : `무시 · ${reason}`, accepted: false };
  }
  if (r.kind === "turn") {
    const deg = `${Math.round(r.maxAngle)}°`;
    if (r.verdict === "flip") return { text: `뒤집기 · 손바닥 ${deg}`, accepted: true };
    return { text: r.verdict === "abort" ? `무시 · 돌다 맒 ${deg}` : `무시 · 너무 오래 돌림 ${deg}`, accepted: false };
  }
  if (r.verdict === "flip") return { text: "뒤집기 · 집게", accepted: true };
  return { text: r.verdict === "tilted" ? "무시 · 집게 기울어짐" : "무시 · 돌리는 중 집게", accepted: false };
}

export type HandLabel = "놓침" | "돌리는 중" | "쓸기" | "집게" | "편 손" | "주먹 등";

/** 손 칩과 측정기의 상태 글자 */
export function handLabel(h: CardHandState): HandLabel {
  if (!h.visible) return "놓침";
  if (h.phase === "turning") return "돌리는 중";
  if (h.phase === "swing") return "쓸기";
  if (h.pinched) return "집게";
  if (h.open) return "편 손";
  return "주먹 등";
}

/** 아래 판 안내 문구. 보이는 손 가운데 가장 앞선 단계를 따른다 */
export function hintFor(f: CardsFrame): string {
  if (f.duplicate) return "두 손이 같은 손으로 잡혔어요";
  const seen = HANDS.map((hand) => f[hand]).filter((h) => h.visible);
  if (seen.length === 0) return "손이 보이지 않아요";
  if (seen.some((h) => h.phase === "turning")) return `${COMMIT_DEG}° 를 넘기면 뒤집혀요`;
  if (seen.some((h) => h.phase === "armed")) return "그대로 손을 돌리면 카드가 따라 돕니다";
  if (seen.some((h) => h.open)) return "옆으로 쓸거나 손바닥을 뒤집어 보세요";
  return "손가락을 모두 펴 보세요";
}

export interface CountGroup {
  title: string;
  items: { label: string; value: number }[];
}

/** 아래 판 오른쪽 개수 */
export function countGroups(c: Record<CountKey, number>): CountGroup[] {
  return [
    {
      title: "넘김",
      items: [
        { label: "←", value: c.swipeLeft },
        { label: "→", value: c.swipeRight },
      ],
    },
    {
      title: "뒤집기",
      items: [
        { label: "손바닥", value: c.flipPalm },
        { label: "집게", value: c.flipPinch },
      ],
    },
    {
      title: "무시",
      items: [
        { label: "느림", value: c.slow },
        { label: "완만", value: c.gradual },
        { label: "비스듬", value: c.diagonal },
        { label: "짧음", value: c.short },
        { label: "되돌림", value: c.return },
        { label: "돌다 맒", value: c.turnAbort + c.turnTimeout },
        { label: "집게", value: c.pinchIgnored },
      ],
    },
  ];
}
