import type { Vec2 } from "@/lib/gesture/types";

/** 가리키기로 고를 수 있는 화면 대상 (문·회랑 끝 빛·진열대) */

export type TargetId = "door:dome" | "door:corridor" | "advance" | `pedestal:${number}`;

export interface ScreenTarget {
  id: TargetId;
  /** DwellTracker 용 정수 (targetKey) */
  key: number;
  /** 뷰포트 px */
  x: number;
  y: number;
  r: number;
}

/** door:dome 100, door:corridor 101, advance 200, pedestal:i → i */
export function targetKey(id: TargetId): number {
  if (id === "door:dome") return 100;
  if (id === "door:corridor") return 101;
  if (id === "advance") return 200;
  return Number(id.slice("pedestal:".length));
}

/** 손끝을 품은 대상(반지름은 최소 minPickPx) 중 중심이 가장 가까운 것 */
export function hitTarget(tip: Vec2, targets: readonly ScreenTarget[], minPickPx: number): ScreenTarget | null {
  let best: ScreenTarget | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(tip.x - t.x, tip.y - t.y);
    if (d <= Math.max(t.r, minPickPx) && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}
