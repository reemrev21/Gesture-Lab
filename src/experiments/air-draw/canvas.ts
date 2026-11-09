import type { Size } from "@/lib/gesture/types";
import type { Stroke } from "./strokes";

/** 지우개는 펜보다 굵게 지운다 */
const ERASER_SCALE = 3;

/**
 * DPR 에 맞춰 비트맵 크기를 맞추고 CSS px 단위 변환을 건다. 크기가 바뀌었으면 true.
 * 비트맵 크기를 바꾸면 내용이 지워지므로, 같은 크기면 건드리지 않는다 (DebugOverlay 와 같은 방식)
 */
export function fitCanvas(canvas: HTMLCanvasElement, viewport: Size): boolean {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(viewport.width * dpr);
  const h = Math.round(viewport.height * dpr);
  let changed = false;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    changed = true;
  }
  canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return changed;
}

/** 점 1개(또는 모두 같은 자리)면 지름 width 의 점, 아니면 둥근 끝·둥근 이음 폴리라인. eraser 는 destination-out, 굵기 ×3 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const { points } = stroke;
  if (points.length === 0) return;
  const eraser = stroke.tool === "eraser";
  const width = eraser ? stroke.width * ERASER_SCALE : stroke.width;

  ctx.save();
  ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
  // destination-out 은 칠한 색과 상관없이 알파만 본다
  ctx.fillStyle = stroke.color;
  ctx.strokeStyle = stroke.color;

  // 점이 모두 같은 자리면(손끝을 가만히 둔 경우) 길이 0 폴리라인이라 브라우저에 따라 안 그려질 수 있어 점으로 찍는다
  const first = points[0];
  const dot = points.every((p) => p.x === first.x && p.y === first.y);
  if (dot) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, width / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

/** 화면 전체를 지우고 선을 순서대로 다시 그린다. 지우개 선도 순서대로 다시 적용된다 */
export function redrawAll(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], viewport: Size): void {
  ctx.clearRect(0, 0, viewport.width, viewport.height);
  for (const stroke of strokes) drawStroke(ctx, stroke);
}
