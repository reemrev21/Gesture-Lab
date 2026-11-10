import type { PinchReleaseReason } from "@/lib/gesture/pinch";
import type { Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import type { PuzzleMode } from "@/lib/rank/types";
import { gridOf, scatterPieces, targetCenter, type PuzzleLayout, type Rect } from "./layout";
import { createTabs, type Tabs } from "./pieces";

/**
 * 명화 퍼즐 규칙. 화면·소리·입력과 무관한 순수 상태 머신. 좌표는 뷰포트 px.
 *
 * - `grab` 은 집게가 닫혔을 때(또는 쥔 채 조각 위로 왔을 때), `release` 는 열리거나 잃었을 때
 * - `move` 는 매 인식 프레임
 * - 시계는 첫 grab 에 시작한다 (ready → playing)
 */

export interface Piece {
  id: number;
  col: number;
  row: number;
  tabs: Tabs;
  /** 몸통 중심 px */
  x: number;
  y: number;
  locked: boolean;
  heldBy: Hand | null;
  /** 집은 시각. 놓으면 null */
  heldAt: number | null;
  /** 끼우지 않고 놓은 시각 (줄어드는 연출용). 집거나 끼우면 null */
  droppedAt: number | null;
  lockedAt: number | null;
}

export type Phase = "ready" | "playing" | "done";

/**
 * 집은 뒤 이 시간(ms) 동안 조각 중심이 손끝으로 미끄러져 온다. 그 뒤로는 손끝이 곧 조각 중심이라
 * "손끝을 둔 곳 = 조각이 놓이는 곳"이 된다. 화면의 크기 변화(트레이 배율 → 든 배율)도 같은 시간에 맞춘다
 */
export const GRAB_GLIDE_MS = 150;

export class PuzzleGame {
  readonly mode: PuzzleMode;
  layout: PuzzleLayout;
  readonly pieces: Piece[];
  /** 안 끼운 조각의 그리기 순서 (아래 → 위) */
  order: number[];
  phase: Phase = "ready";
  placed = 0;
  startedAt: number | null = null;
  endedAt: number | null = null;

  /** 손 → 조각 중심 - 손 */
  private readonly offsets: Record<Hand, Vec2> = { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } };

  constructor(mode: PuzzleMode, layout: PuzzleLayout, rng: () => number = Math.random) {
    this.mode = mode;
    this.layout = layout;
    const { cols, rows } = gridOf(mode);
    const count = cols * rows;
    const tabs = createTabs(cols, rows, rng);
    const spots = scatterPieces(count, layout, rng);
    // 어느 조각이 어느 트레이·자리에 갈지 섞는다 (격자 순서가 드러나지 않게)
    const slot = shuffle(
      Array.from({ length: count }, (_, i) => i),
      rng,
    );
    this.pieces = Array.from({ length: count }, (_, id) => ({
      id,
      col: id % cols,
      row: Math.floor(id / cols),
      tabs: tabs[id],
      x: spots[slot[id]].x,
      y: spots[slot[id]].y,
      locked: false,
      heldBy: null,
      heldAt: null,
      droppedAt: null,
      lockedAt: null,
    }));
    this.order = shuffle(
      Array.from({ length: count }, (_, i) => i),
      rng,
    );
  }

  /** 시작 기준 경과 ms. ready 0, done 이면 끝난 시각까지 */
  elapsed(now: number): number {
    if (this.startedAt === null) return 0;
    return (this.endedAt ?? now) - this.startedAt;
  }

  heldPiece(hand: Hand): Piece | null {
    return this.pieces.find((p) => p.heldBy === hand) ?? null;
  }

  /**
   * point 로 집을 조각. 위에서부터 홈 여유만큼 넓힌 몸통(느슨한 조각은 looseScale 배로 그려지니 그만큼 작게)에
   * 든 첫 조각, 없으면 grabR 안의 가장 가까운 조각.
   * 다른 손이 든 조각도 돌려준다(grab 이 거절한다) — 그 아래 조각을 대신 집지 않게.
   */
  pieceAt(point: Vec2): Piece | null {
    const { cell, grabMargin, grabR, looseScale } = this.layout;
    const hw = cell.w / 2 + grabMargin;
    const hh = cell.h / 2 + grabMargin;
    // 화면에 그리는 순서대로 본다: 든 조각(제 크기)이 맨 위, 그 아래 느슨한 조각이 order 순
    for (const held of [true, false]) {
      const k = held ? 1 : looseScale;
      for (let i = this.order.length - 1; i >= 0; i--) {
        const p = this.pieces[this.order[i]];
        if ((p.heldBy !== null) !== held) continue;
        if (Math.abs(point.x - p.x) <= hw * k && Math.abs(point.y - p.y) <= hh * k) return p;
      }
    }
    let best: Piece | null = null;
    let bestD = grabR;
    for (const id of this.order) {
      const p = this.pieces[id];
      const d = Math.hypot(point.x - p.x, point.y - p.y);
      if (d <= bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  grab(hand: Hand, point: Vec2, now: number): Piece | null {
    if (this.phase === "done" || this.heldPiece(hand)) return null;
    const p = this.pieceAt(point);
    if (!p || p.heldBy !== null) return null;

    if (this.phase === "ready") {
      this.phase = "playing";
      this.startedAt = now;
    }
    p.heldBy = hand;
    p.heldAt = now;
    p.droppedAt = null;
    this.offsets[hand] = { x: p.x - point.x, y: p.y - point.y };
    this.order = [...this.order.filter((id) => id !== p.id), p.id];
    return p;
  }

  /** 든 조각을 손끝에 따라 옮긴다. 집은 지점과 중심 사이 오프셋은 GRAB_GLIDE_MS 에 걸쳐 0 으로 줄어든다 */
  move(hand: Hand, point: Vec2, now: number): void {
    const p = this.heldPiece(hand);
    if (!p) return;
    const o = this.offsets[hand];
    const k = Math.max(0, 1 - (now - (p.heldAt ?? now)) / GRAB_GLIDE_MS);
    const c = clampTo({ x: point.x + o.x * k, y: point.y + o.y * k }, this.layout.bounds);
    p.x = c.x;
    p.y = c.y;
  }

  /** 든 조각을 놓는다. `released` 이고 중심이 제자리에서 snapHalf 안(제 칸 안)이면 끼운다. `lost` 는 끼우지 않는다 */
  release(hand: Hand, now: number, reason: PinchReleaseReason): "snap" | "drop" | null {
    if (this.phase !== "playing") return null;
    const p = this.heldPiece(hand);
    if (!p) return null;
    p.heldBy = null;
    p.heldAt = null;

    const t = targetCenter(this.layout, p.col, p.row);
    const { snapHalf } = this.layout;
    if (reason !== "released" || Math.abs(p.x - t.x) > snapHalf.w || Math.abs(p.y - t.y) > snapHalf.h) {
      // 놓은 자리 바로 곁, 몸통이 영역 안이고 홈까지 다른 조각과 안 겹치는 곳에 내려놓는다
      const others = this.pieces.filter((q) => q !== p && !q.locked && q.heldBy === null);
      const spot = settleSpot(p, others, this.layout);
      p.x = spot.x;
      p.y = spot.y;
      p.droppedAt = now;
      // 맨 위로 — 든 동안 그려지던 모습 그대로 남게
      this.order = [...this.order.filter((id) => id !== p.id), p.id];
      return "drop";
    }

    p.x = t.x;
    p.y = t.y;
    p.locked = true;
    p.lockedAt = now;
    this.order = this.order.filter((id) => id !== p.id);
    this.placed += 1;
    if (this.placed === this.pieces.length) {
      this.phase = "done";
      this.endedAt = now;
    }
    return "snap";
  }

  /** 창 크기가 바뀌었을 때. 끼운 조각은 새 제자리로, 나머지는 놀이 영역 안 같은 비율 자리로 */
  relayout(next: PuzzleLayout): void {
    const a = this.layout.bounds;
    const b = next.bounds;
    const sx = (b.x1 - b.x0) / (a.x1 - a.x0 || 1);
    const sy = (b.y1 - b.y0) / (a.y1 - a.y0 || 1);
    this.layout = next;
    for (const p of this.pieces) {
      if (p.locked) {
        const t = targetCenter(next, p.col, p.row);
        p.x = t.x;
        p.y = t.y;
        continue;
      }
      const c = clampTo({ x: b.x0 + (p.x - a.x0) * sx, y: b.y0 + (p.y - a.y0) * sy }, b);
      p.x = c.x;
      p.y = c.y;
    }
    for (const hand of ["Left", "Right"] as const) {
      const o = this.offsets[hand];
      this.offsets[hand] = { x: o.x * sx, y: o.y * sy };
    }
  }

  result(): { mode: PuzzleMode; ms: number } {
    return { mode: this.mode, ms: this.elapsed(this.endedAt ?? 0) };
  }
}

/**
 * 놓을 자리. 느슨한 조각은 looseScale 배로 그려지니 그 크기로 잰다.
 * 조각 중심이 될 수 있는 곳(몸통이 bounds 안) 가운데, 다른 조각의 바깥 상자(몸통 + 사방 홈 여유)와
 * 겹치지 않으면서 놓은 곳에서 가장 가까운 점. 장애물이 모두 축 정렬 사각형이라 답은 놓은 좌표이거나
 * 장애물·영역 경계 위에 있으니 그 후보들만 본다.
 * 다만 한 조각(바깥 상자의 긴 변)보다 멀리는 비키지 않는다 — 사용자가 둔 곳에서 멀리 튀는 것보다 조금 겹치는 게 낫다.
 */
function settleSpot(want: Vec2, others: readonly Vec2[], layout: PuzzleLayout): Vec2 {
  const { bounds, cell, grabMargin: m, looseScale: s } = layout;
  const hw = (cell.w / 2) * s;
  const hh = (cell.h / 2) * s;
  const area: Rect = {
    x0: Math.min(bounds.x0 + hw, (bounds.x0 + bounds.x1) / 2),
    x1: Math.max(bounds.x1 - hw, (bounds.x0 + bounds.x1) / 2),
    y0: Math.min(bounds.y0 + hh, (bounds.y0 + bounds.y1) / 2),
    y1: Math.max(bounds.y1 - hh, (bounds.y0 + bounds.y1) / 2),
  };
  const here = clampTo(want, area);
  const w = (cell.w + 2 * m) * s;
  const h = (cell.h + 2 * m) * s;
  const maxNudge = Math.max(w, h);
  const EPS = 1e-6;
  const free = (c: Vec2) => others.every((q) => Math.abs(c.x - q.x) >= w - EPS || Math.abs(c.y - q.y) >= h - EPS);
  if (free(here)) return here;

  const within = (v: number, lo: number, hi: number) => v >= lo - EPS && v <= hi + EPS;
  const xs = [here.x, area.x0, area.x1, ...others.flatMap((q) => [q.x - w, q.x + w])].filter((x) => within(x, area.x0, area.x1));
  const ys = [here.y, area.y0, area.y1, ...others.flatMap((q) => [q.y - h, q.y + h])].filter((y) => within(y, area.y0, area.y1));
  let best: Vec2 | null = null;
  let bestD = maxNudge + EPS;
  for (const x of xs) {
    for (const y of ys) {
      const d = Math.hypot(x - here.x, y - here.y);
      if (d < bestD && free({ x, y })) {
        best = { x, y };
        bestD = d;
      }
    }
  }
  return best ?? here;
}

/**
 * 조각을 그릴 배율. 끼운 조각 1, 느슨한 조각 looseScale, 든 조각 heldScale.
 * 집은 뒤·놓은 뒤 GRAB_GLIDE_MS 동안은 둘 사이를 잇는다 (중심이 손끝으로 미끄러지는 시간과 같다)
 */
export function pieceScale(p: Piece, looseScale: number, heldScale: number, now: number): number {
  if (p.locked) return 1;
  const ramp = (since: number) => Math.min(1, Math.max(0, (now - since) / GRAB_GLIDE_MS));
  if (p.heldBy !== null) return looseScale + (heldScale - looseScale) * ramp(p.heldAt ?? -Infinity);
  if (p.droppedAt === null) return looseScale;
  return heldScale + (looseScale - heldScale) * ramp(p.droppedAt);
}

function clampTo(p: Vec2, r: Rect): Vec2 {
  return { x: Math.min(r.x1, Math.max(r.x0, p.x)), y: Math.min(r.y1, Math.max(r.y0, p.y)) };
}

function shuffle<T>(list: T[], rng: () => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
