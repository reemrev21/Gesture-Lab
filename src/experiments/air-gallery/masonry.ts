import type { Size, Vec2 } from "@/lib/gesture/types";
import type { Rect } from "./view";

/** 원래 비율 그대로 세로 기둥에 쌓는다. 순서대로 가장 낮은 기둥(같으면 왼쪽)에 놓는다 */
export function layoutMasonry(
  items: readonly Size[],
  o: { columns: number; columnWidth: number; gap: number },
): { rects: Rect[]; size: Size } {
  const heights = Array.from({ length: o.columns }, () => 0);
  const rects = items.map((it) => {
    let col = 0;
    for (let c = 1; c < o.columns; c++) if (heights[c] < heights[col]) col = c;
    const h = (o.columnWidth * it.height) / it.width;
    const r = { x: col * (o.columnWidth + o.gap), y: heights[col], width: o.columnWidth, height: h };
    heights[col] += h + o.gap;
    return r;
  });
  return {
    rects,
    size: {
      width: o.columns * o.columnWidth + (o.columns - 1) * o.gap,
      height: Math.max(0, ...heights.map((h) => h - o.gap)),
    },
  };
}

/** 내용 좌표 p 에 있는 칸 번호. 틈새면 -1 */
export function itemAt(rects: readonly Rect[], p: Vec2): number {
  return rects.findIndex((r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height);
}
