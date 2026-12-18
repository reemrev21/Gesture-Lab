import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";

export type Tool = "pen" | "eraser";

export interface PaletteItem {
  id: string;
  kind: "color" | "eraser" | "clear" | "undo" | "save";
  label: string;
  color: string;
  key: string;
}

/** 순서 고정: 흰색 빨강 노랑 초록 파랑 보라 | 되돌리기 지우개 저장 모두지우기 */
export const PALETTE: readonly PaletteItem[] = [
  { id: "white", kind: "color", label: "흰색", color: "#ffffff", key: "1" },
  { id: "red", kind: "color", label: "빨강", color: "#ff5a3c", key: "2" },
  { id: "yellow", kind: "color", label: "노랑", color: "#ffb400", key: "3" },
  { id: "green", kind: "color", label: "초록", color: "#2ecc71", key: "4" },
  { id: "blue", kind: "color", label: "파랑", color: "#3c8bff", key: "5" },
  { id: "purple", kind: "color", label: "보라", color: "#b35cff", key: "6" },
  { id: "undo", kind: "undo", label: "되돌리기", color: "#ffffff", key: "z" },
  { id: "eraser", kind: "eraser", label: "지우개", color: "#ffffff", key: "e" },
  { id: "save", kind: "save", label: "저장", color: "#ffffff", key: "s" },
  { id: "clear", kind: "clear", label: "모두 지우기", color: "#ffffff", key: "c" },
];

/** 영어 칸 이름. PALETTE 의 id 마다 하나씩 (한국어는 PALETTE 의 label) */
export const PALETTE_LABEL_EN: Record<string, string> = {
  white: "White",
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  purple: "Purple",
  undo: "Undo",
  eraser: "Eraser",
  save: "Save",
  clear: "Clear all",
};

/** 그 언어의 칸 이름 */
export function paletteLabel(item: PaletteItem, locale: Locale): string {
  return locale === "ko" ? item.label : (PALETTE_LABEL_EN[item.id] ?? item.label);
}

/** 칸을 골랐을 때 잠깐 보이는 글자 */
export function selectedLabel(item: PaletteItem, locale: Locale): string {
  return locale === "ko" ? `${item.label} 선택` : paletteLabel(item, locale);
}

// 아래 인덱스는 PALETTE 순서(6 되돌리기, 8 저장, 9 모두 지우기)와 묶여 있다. 순서를 바꾸면 같이 고친다
export const UNDO_INDEX = 6;
export const SAVE_INDEX = 8;
export const CLEAR_INDEX = 9;

/** 고르는 칸이 아니라 누르는 칸 (undo·save·clear) */
export function isMomentary(kind: PaletteItem["kind"]): boolean {
  return kind === "undo" || kind === "save" || kind === "clear";
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** p 를 포함하는 첫 칸 인덱스, 없으면 -1 (경계 포함). 실제 띠는 칸 사이에 틈이 있어 겹치지 않는다 */
export function cellAt(rects: readonly Rect[], p: Vec2): number {
  return rects.findIndex(
    (r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height,
  );
}

/** 띠 사각형을 margin 만큼 넓힌 영역 안인지 */
export function inStrip(strip: Rect, p: Vec2, margin: number): boolean {
  return (
    p.x >= strip.x - margin &&
    p.x <= strip.x + strip.width + margin &&
    p.y >= strip.y - margin &&
    p.y <= strip.y + strip.height + margin
  );
}

/** 칸별 배율. p 아래 칸 near, 양옆 neighbor, 나머지 1. p 가 null 이거나 칸 밖이면 모두 1 */
export function hoverScales(
  rects: readonly Rect[],
  p: Vec2 | null,
  near = 1.5,
  neighbor = 1.2,
): number[] {
  const scales = rects.map(() => 1);
  if (!p) return scales;
  const i = cellAt(rects, p);
  if (i < 0) return scales;
  scales[i] = near;
  if (i > 0) scales[i - 1] = neighbor;
  if (i < scales.length - 1) scales[i + 1] = neighbor;
  return scales;
}

export type PaletteAction =
  | { kind: "select"; index: number; tool: Tool; color: string; label: string }
  | { kind: "armClear" }
  | { kind: "clear" }
  | { kind: "undo" }
  | { kind: "save" }
  | { kind: "none" };

/** 팔레트 선택 상태와 모두 지우기 두 번 찌르기 확인 */
export class PaletteModel {
  private sel = 0;
  private armedAt: number | null = null;
  private readonly clearConfirmS: number;
  private readonly locale: Locale;

  constructor(opts: { clearConfirmS?: number; locale?: Locale } = {}) {
    this.clearConfirmS = opts.clearConfirmS ?? 2;
    this.locale = opts.locale ?? DEFAULT_LOCALE;
  }

  get selected(): number {
    return this.sel;
  }

  get tool(): Tool {
    return PALETTE[this.sel].kind === "eraser" ? "eraser" : "pen";
  }

  get color(): string {
    return PALETTE[this.sel].color;
  }

  get clearArmed(): boolean {
    return this.armedAt !== null;
  }

  /** 찌르기/클릭. 모두 지우기는 두 번(2초 안) */
  poke(index: number, tS: number): PaletteAction {
    if (index < 0 || index >= PALETTE.length) return { kind: "none" };
    if (index === CLEAR_INDEX) {
      const confirmed = this.armedAt !== null && tS - this.armedAt <= this.clearConfirmS;
      if (confirmed) {
        this.armedAt = null;
        return { kind: "clear" };
      }
      this.armedAt = tS;
      return { kind: "armClear" };
    }
    this.armedAt = null;
    if (index === UNDO_INDEX) return { kind: "undo" };
    if (index === SAVE_INDEX) return { kind: "save" };
    return this.choose(index);
  }

  /** 키보드. 모두 지우기는 확인 없이 바로 clear */
  select(index: number, _tS: number): PaletteAction {
    void _tS; // poke 와 같은 시그니처를 유지 (키보드는 시각이 필요 없다)
    if (index < 0 || index >= PALETTE.length) return { kind: "none" };
    this.armedAt = null;
    if (index === CLEAR_INDEX) return { kind: "clear" };
    if (index === UNDO_INDEX) return { kind: "undo" };
    if (index === SAVE_INDEX) return { kind: "save" };
    return this.choose(index);
  }

  /** 대기 만료 처리. 이번 호출에 만료됐으면 true */
  tick(tS: number): boolean {
    if (this.armedAt !== null && tS - this.armedAt > this.clearConfirmS) {
      this.armedAt = null;
      return true;
    }
    return false;
  }

  private choose(index: number): PaletteAction {
    this.sel = index;
    const item = PALETTE[index];
    return {
      kind: "select",
      index,
      tool: this.tool,
      color: item.color,
      label: selectedLabel(item, this.locale),
    };
  }
}
