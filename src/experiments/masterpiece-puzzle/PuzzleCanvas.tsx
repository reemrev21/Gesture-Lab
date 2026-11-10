"use client";

import { useEffect, useRef } from "react";
import { frame } from "@/lib/frame";
import { HANDS } from "@/lib/gesture/two-hand";
import { type Piece, pieceScale, type PuzzleGame } from "./game";
import type { PuzzleLayout } from "./layout";
import type { PuzzleLoopState } from "./loop";
import { type PathCmd, piecePath } from "./pieces";

/**
 * 명화 퍼즐 장면. 고정 위치 전체 화면 Canvas 2D 한 장.
 * 조각 그림은 배치(layout)가 바뀔 때만 오프스크린 캔버스에 한 번 굽고, 매 프레임은 drawImage 만 한다.
 * 모든 위치는 매 프레임 game(뮤터블)을 읽는다 (React 리렌더 0회).
 */

/** 판 위 희미한 원본의 불투명도 (설계 출발점 20~30%) */
const GUIDE_ALPHA = 0.25;
/** 든 조각 확대 배율 */
const HELD_SCALE = 1.06;
/** 끼운 직후 테두리가 빛나는 시간(ms) */
const SNAP_FLASH_MS = 400;
/** 완성: 또렷한 원본이 이음매를 덮는 시간, 판이 한 번 밝게 빛나는 시간(ms). 결과 패널은 CSS 에서 이 뒤에 뜬다 */
const FINISH_FADE_MS = 300;
const FINISH_FLASH_MS = 800;
/** 집기 고리 반지름(px): 벌림 / 쥠 */
const RING_OPEN = 20;
const RING_CLOSED = 11;

export function toPath2D(cmds: readonly PathCmd[], dx: number, dy: number): Path2D {
  const path = new Path2D();
  for (const c of cmds) {
    if (c.op === "C") path.bezierCurveTo(c.x1 + dx, c.y1 + dy, c.x2 + dx, c.y2 + dy, c.x + dx, c.y + dy);
    else if (c.op === "M") path.moveTo(c.x + dx, c.y + dy);
    else path.lineTo(c.x + dx, c.y + dy);
  }
  path.closePath();
  return path;
}

interface Baked {
  layout: PuzzleLayout;
  dpr: number;
  /** 몸통 밖 홈 여유(px). 비트맵은 (w + 2m) × (h + 2m) */
  margin: number;
  bitmaps: HTMLCanvasElement[];
  /** 비트맵 좌상단 기준 조각 외곽선 (반짝임용) */
  outlines: Path2D[];
}

/** 조각마다 그림을 잘라 굽는다. 그림은 판(4:3)에 맞춰 늘린다 */
function bake(game: PuzzleGame, image: HTMLImageElement, dpr: number): Baked {
  const { board, cell, grabMargin: m } = game.layout;
  const bw = board.x1 - board.x0;
  const bh = board.y1 - board.y0;
  const outlines: Path2D[] = [];
  const bitmaps = game.pieces.map((p) => {
    const outline = toPath2D(piecePath(p.tabs, cell.w, cell.h), m, m);
    outlines.push(outline);
    const c = document.createElement("canvas");
    c.width = Math.ceil((cell.w + 2 * m) * dpr);
    c.height = Math.ceil((cell.h + 2 * m) * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return c;
    ctx.scale(dpr, dpr);
    ctx.save();
    ctx.clip(outline);
    ctx.drawImage(image, m - p.col * cell.w, m - p.row * cell.h, bw, bh);
    ctx.restore();
    // 조각끼리 겹쳐도 경계가 보이게 얇은 테두리
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
    ctx.stroke(outline);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
    ctx.lineWidth = 0.5;
    ctx.stroke(outline);
    return c;
  });
  return { layout: game.layout, dpr, margin: m, bitmaps, outlines };
}

export function PuzzleCanvas({
  game,
  image,
  loop,
}: {
  game: PuzzleGame;
  image: HTMLImageElement;
  loop: PuzzleLoopState;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let baked: Baked | null = null;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cw = Math.round(vw * dpr);
      const ch = Math.round(vh * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      // 배치나 화면 배율이 바뀌면 다시 굽는다
      if (!baked || baked.layout !== game.layout || baked.dpr !== dpr) baked = bake(game, image, dpr);

      const now = performance.now();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, vw, vh);
      drawBoard(ctx, game, image);

      for (const p of game.pieces) if (p.locked) drawPiece(ctx, game, baked, p, now);
      if (game.endedAt !== null) drawFinish(ctx, game, image, now - game.endedAt);
      for (const id of game.order) {
        const p = game.pieces[id];
        if (p.heldBy === null) drawPiece(ctx, game, baked, p, now);
      }
      for (const id of game.order) {
        const p = game.pieces[id];
        if (p.heldBy !== null) drawPiece(ctx, game, baked, p, now);
      }
      drawRings(ctx, loop);

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game, image, loop]);

  return <canvas ref={ref} style={{ position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

/** 판: 어두운 바탕, 희미한 원본, 테두리 */
function drawBoard(ctx: CanvasRenderingContext2D, game: PuzzleGame, image: HTMLImageElement): void {
  const { board } = game.layout;
  const w = board.x1 - board.x0;
  const h = board.y1 - board.y0;
  ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
  ctx.fillRect(board.x0, board.y0, w, h);
  ctx.globalAlpha = GUIDE_ALPHA;
  ctx.drawImage(image, board.x0, board.y0, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(board.x0 - 0.5, board.y0 - 0.5, w + 1, h + 1);
}

/** 완성 연출: 조각 이음매 위로 원본을 또렷하게 덮고, 판을 한 번 밝게 빛낸다 */
function drawFinish(ctx: CanvasRenderingContext2D, game: PuzzleGame, image: HTMLImageElement, t: number): void {
  const { board } = game.layout;
  const w = board.x1 - board.x0;
  const h = board.y1 - board.y0;
  ctx.globalAlpha = Math.min(1, Math.max(0, t / FINISH_FADE_MS));
  ctx.drawImage(image, board.x0, board.y0, w, h);
  if (t >= 0 && t < FINISH_FLASH_MS) {
    ctx.globalAlpha = 0.35 * Math.sin((Math.PI * t) / FINISH_FLASH_MS);
    ctx.fillStyle = "#fff";
    ctx.fillRect(board.x0, board.y0, w, h);
  }
  ctx.globalAlpha = 1;
}

function drawPiece(ctx: CanvasRenderingContext2D, game: PuzzleGame, baked: Baked, p: Piece, now: number): void {
  const { cell } = game.layout;
  const m = baked.margin;
  const bw = cell.w + 2 * m;
  const bh = cell.h + 2 * m;
  const held = p.heldBy !== null;
  // 끼운 조각 1, 느슨한 조각 looseScale, 든 조각 HELD_SCALE — 집고 놓을 때 GRAB_GLIDE_MS 동안 이어진다
  const s = pieceScale(p, game.layout.looseScale, HELD_SCALE, now);

  ctx.save();
  ctx.translate(p.x, p.y);
  if (s !== 1) ctx.scale(s, s);
  if (held) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 10;
  }
  ctx.drawImage(baked.bitmaps[p.id], -bw / 2, -bh / 2, bw, bh);

  // 끼운 직후 짧은 반짝임
  if (p.locked && p.lockedAt !== null) {
    const t = (now - p.lockedAt) / SNAP_FLASH_MS;
    if (t >= 0 && t < 1) {
      ctx.translate(-bw / 2, -bh / 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.9 * (1 - t)).toFixed(3)})`;
      ctx.lineWidth = 3;
      ctx.stroke(baked.outlines[p.id]);
    }
  }
  ctx.restore();
}

/** 손마다 집기 고리. 쥐면 작아지고 채워진다 */
function drawRings(ctx: CanvasRenderingContext2D, loop: PuzzleLoopState): void {
  for (const hand of HANDS) {
    const h = frame.pinches[hand];
    if (!h.visible) continue;
    const closed = loop.held[hand];
    ctx.beginPath();
    ctx.arc(h.point.x, h.point.y, closed ? RING_CLOSED : RING_OPEN, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = closed ? "rgba(255, 255, 255, 0.95)" : "rgba(255, 255, 255, 0.7)";
    ctx.stroke();
    if (closed) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
      ctx.fill();
    }
  }
}
