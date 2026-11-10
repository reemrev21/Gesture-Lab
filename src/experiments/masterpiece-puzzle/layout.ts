import type { NormRect, Size, Vec2 } from "@/lib/gesture/types";
import { PUZZLE_PIECES, type PuzzleMode } from "@/lib/rank/types";
import { stageToScreen } from "../bean-transfer/layout";
import { tabDepth } from "./pieces";

/**
 * 판·트레이 배치. 콩 옮기기처럼 놀이 영역(`config.activeZone`) 안의 비율로 정하고 뷰포트 px 로 바꾼다.
 * 미술관 큰 화면에 맞출 때는 여기 상수만 바꾼다.
 */
export const PUZZLE_STAGE = {
  /**
   * 판 폭 = 놀이 영역 폭 × 이 값. 높이가 넘치면 높이에 맞춘다.
   * 느슨한 조각을 looseScale 배로 작게 두니 트레이가 좁아도 들어가, 16:9 창에서 모든 조각 수가 0.5 이상으로 남는다
   */
  boardWidth: 0.6,
  /**
   * 흩은 조각이 홈까지 서로 겹치지 않게 다 들어가지 않으면 판을 0.01 씩 줄여 본다. 이보다 작게는 안 줄인다
   * (그때는 남는 조각만 트레이에 겹쳐 놓는다)
   */
  minBoardWidth: 0.3,
  /**
   * 화면 위에서 타이머 알약(.hud padding-top 76px + 알약 높이 약 48px)이 끝나는 곳(CSS px).
   * 판 위쪽 빈 곳에는 이 아래에만 조각을 놓아 알약에 가리지 않게 한다
   */
  hudBottom: 128,
  /** 판과 트레이 사이 간격 = 놀이 영역 폭 × 이 값 */
  trayGap: 0.03,
  /**
   * 끼우기 허용 반폭 = 칸 가로·세로 × 이 값. 0.5 면 조각 중심이 제 칸 안 어디에 있어도 끼워진다
   * (손끝을 둔 곳이 곧 조각 중심이라, "제 칸 위에 놓았다"가 곧 끼우기 조건)
   */
  snap: 0.5,
  /**
   * 너그러운 집기 반경 = 칸 짧은 변 × 이 값 (조각 중심에서 잼).
   * 홈 여유로 넓힌 몸통의 짧은 쪽 반폭(0.5 + 0.22)보다 커야 몸통 위아래 빈 곳에서도 집힌다
   */
  grab: 0.9,
  /**
   * 끼우지 않은 조각(트레이·판 위의 느슨한 조각)을 그리고 집고 놓는 배율. 집으면 제 크기로 커진다.
   * 작게 두는 만큼 트레이에 더 들어가 판을 키울 수 있다
   */
  looseScale: 0.6,
};

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PuzzleLayout {
  board: Rect;
  cell: { w: number; h: number };
  /** 왼쪽·오른쪽 트레이 */
  trays: [Rect, Rect];
  /** 놀이 영역 px (화면 밖으로 나가는 부분은 잘라 냄) */
  bounds: Rect;
  grabR: number;
  /** 끼우기 허용: 제자리에서 가로·세로로 이만큼 안이면 끼워진다 */
  snapHalf: { w: number; h: number };
  /** 조각 몸통 밖 홈까지 집히게 더하는 여유 (제 크기 기준) */
  grabMargin: number;
  /** 느슨한 조각의 배율 (= PUZZLE_STAGE.looseScale) */
  looseScale: number;
}

export function gridOf(mode: PuzzleMode): { cols: number; rows: number } {
  const n = Math.round(Math.sqrt(PUZZLE_PIECES[mode]));
  return { cols: n, rows: n };
}

/** 판 폭을 boardWidth 부터 0.01 씩 줄이며, 조각이 다 겹치지 않게 흩어지는 가장 큰 판을 고른다 */
export function createPuzzleLayout(mode: PuzzleMode, zone: NormRect, video: Size, viewport: Size): PuzzleLayout {
  const need = Math.ceil(PUZZLE_PIECES[mode] / 2);
  const steps = Math.round((PUZZLE_STAGE.boardWidth - PUZZLE_STAGE.minBoardWidth) / BOARD_STEP);
  let layout = layoutWith(mode, PUZZLE_STAGE.boardWidth, zone, video, viewport);
  for (let k = 1; k <= steps; k++) {
    const { left, right } = pieceSlots(layout);
    if (left.length >= need && right.length >= need) break;
    layout = layoutWith(mode, PUZZLE_STAGE.boardWidth - k * BOARD_STEP, zone, video, viewport);
  }
  return layout;
}

const BOARD_STEP = 0.01;

function layoutWith(mode: PuzzleMode, boardWidth: number, zone: NormRect, video: Size, viewport: Size): PuzzleLayout {
  const a = stageToScreen({ x: 0, y: 0 }, zone, video, viewport);
  const b = stageToScreen({ x: 1, y: 1 }, zone, video, viewport);
  const bounds: Rect = {
    x0: Math.max(0, Math.min(a.x, b.x)),
    y0: Math.max(0, Math.min(a.y, b.y)),
    x1: Math.min(viewport.width, Math.max(a.x, b.x)),
    y1: Math.min(viewport.height, Math.max(a.y, b.y)),
  };
  const zw = bounds.x1 - bounds.x0;
  const zh = bounds.y1 - bounds.y0;

  let bw = zw * boardWidth;
  let bh = (bw * 3) / 4;
  if (bh > zh) {
    bh = zh;
    bw = (bh * 4) / 3;
  }
  const cx = (bounds.x0 + bounds.x1) / 2;
  const cy = (bounds.y0 + bounds.y1) / 2;
  const board: Rect = { x0: cx - bw / 2, y0: cy - bh / 2, x1: cx + bw / 2, y1: cy + bh / 2 };

  const gap = zw * PUZZLE_STAGE.trayGap;
  const trays: [Rect, Rect] = [
    { x0: bounds.x0, y0: bounds.y0, x1: board.x0 - gap, y1: bounds.y1 },
    { x0: board.x1 + gap, y0: bounds.y0, x1: bounds.x1, y1: bounds.y1 },
  ];

  const { cols, rows } = gridOf(mode);
  const cell = { w: bw / cols, h: bh / rows };
  const short = Math.min(cell.w, cell.h);
  return {
    board,
    cell,
    trays,
    bounds,
    grabR: PUZZLE_STAGE.grab * short,
    snapHalf: { w: PUZZLE_STAGE.snap * cell.w, h: PUZZLE_STAGE.snap * cell.h },
    grabMargin: tabDepth(cell.w, cell.h),
    looseScale: PUZZLE_STAGE.looseScale,
  };
}

export function targetCenter(layout: PuzzleLayout, col: number, row: number): Vec2 {
  return {
    x: layout.board.x0 + (col + 0.5) * layout.cell.w,
    y: layout.board.y0 + (row + 0.5) * layout.cell.h,
  };
}

/** lo~hi 사이 난수. 범위가 뒤집히면 가운데 */
function between(lo: number, hi: number, r: number): number {
  return hi >= lo ? lo + r * (hi - lo) : (lo + hi) / 2;
}

interface Slot {
  x: number;
  y: number;
  /** 이웃 자리를 넘지 않고 흔들 수 있는 반폭 */
  sx: number;
  sy: number;
}

/**
 * 조각 하나가 볼록한 홈까지(몸통 + 사방 grabMargin, looseScale 배) 들어가는 자리들. 서로 겹치지 않는다.
 * 판 둘레의 빈 곳을 왼쪽·오른쪽 트레이, 판 위·아래 띠(가운데에서 반으로 나눔)로 나눠 칸을 친다.
 * 판과의 간격은 트레이와 같다. 왼쪽 자리는 모두 놀이 영역 가운데보다 왼쪽에 있다.
 */
function pieceSlots(layout: PuzzleLayout): { left: Slot[]; right: Slot[] } {
  const { board, bounds, trays, cell, grabMargin: m, looseScale: s } = layout;
  const gap = board.x0 - trays[0].x1;
  const mid = (bounds.x0 + bounds.x1) / 2;
  const w = (cell.w + 2 * m) * s;
  const h = (cell.h + 2 * m) * s;
  // 판 위쪽 띠는 타이머 알약 아래부터
  const top = { y0: Math.max(bounds.y0, PUZZLE_STAGE.hudBottom), y1: board.y0 - gap };
  const bottom = { y0: board.y1 + gap, y1: bounds.y1 };
  const grid = (r: Rect): Slot[] => {
    const cols = Math.floor((r.x1 - r.x0) / w);
    const rows = Math.floor((r.y1 - r.y0) / h);
    if (cols <= 0 || rows <= 0) return [];
    const px = (r.x1 - r.x0) / cols;
    const py = (r.y1 - r.y0) / rows;
    return Array.from({ length: cols * rows }, (_, i) => ({
      x: r.x0 + ((i % cols) + 0.5) * px,
      y: r.y0 + (Math.floor(i / cols) + 0.5) * py,
      sx: (px - w) / 2,
      sy: (py - h) / 2,
    }));
  };
  return {
    left: [trays[0], { x0: trays[0].x1, x1: mid, ...top }, { x0: trays[0].x1, x1: mid, ...bottom }].flatMap(grid),
    right: [trays[1], { x0: mid, x1: trays[1].x0, ...top }, { x0: mid, x1: trays[1].x0, ...bottom }].flatMap(grid),
  };
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 조각 중심을 왼쪽·오른쪽에 번갈아 흩는다. 자리(pieceSlots)를 무작위로 골라 그 안에서 조금 흔드니
 * 홈까지 서로·판과 겹치지 않는다. 자리가 모자란 쪽만 예전처럼 트레이 안 아무 곳에 놓는다(겹칠 수 있음).
 */
export function scatterPieces(count: number, layout: PuzzleLayout, rng: () => number = Math.random): Vec2[] {
  const { left, right } = pieceSlots(layout);
  const sides = [shuffled(left, rng), shuffled(right, rng)];
  const hw = (layout.cell.w / 2) * layout.looseScale;
  const hh = (layout.cell.h / 2) * layout.looseScale;
  return Array.from({ length: count }, (_, i) => {
    const s = sides[i % 2].pop();
    if (s) return { x: s.x + (rng() * 2 - 1) * s.sx, y: s.y + (rng() * 2 - 1) * s.sy };
    const t = layout.trays[i % 2];
    return { x: between(t.x0 + hw, t.x1 - hw, rng()), y: between(t.y0 + hh, t.y1 - hh, rng()) };
  });
}
