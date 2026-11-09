import type { Size, Vec2 } from "@/lib/gesture/types";
import type { Tool } from "./palette";

/** 시각(초)이 붙은 선 위의 점 */
export interface StrokePoint extends Vec2 {
  tS: number;
}

/** 그려진 선 하나 */
export interface Stroke {
  tool: Tool;
  color: string;
  width: number;
  points: Vec2[];
}

/** 마지막 점 기준 dropS 안의 점을 버린다. 다 버려지면 첫 점 하나(점)를 남긴다. 빈 입력은 빈 배열 */
export function trimTail(points: readonly StrokePoint[], dropS: number): Vec2[] {
  if (points.length === 0) return [];
  const limit = points[points.length - 1].tS - dropS;
  const kept = points.filter((p) => p.tS <= limit).map((p) => ({ x: p.x, y: p.y }));
  return kept.length > 0 ? kept : [{ x: points[0].x, y: points[0].y }];
}

/** prev→next 거리가 shortSidePx × frac 를 넘으면 참 (경계는 거짓). 자리가 다른 손으로 넘어갔을 때 손끝이 튄 긴 직선을 막는다 */
export function isJump(prev: Vec2, next: Vec2, shortSidePx: number, frac: number): boolean {
  return Math.hypot(next.x - prev.x, next.y - prev.y) > shortSidePx * frac;
}

/** 짧은 변 720px 기준 base px. [min, max] 로 자른다 */
export function lineWidthFor(viewport: Size, base = 6, min = 3, max = 12): number {
  const shortSide = Math.min(viewport.width, viewport.height);
  return Math.min(max, Math.max(min, (base * shortSide) / 720));
}

export interface GateInput {
  visible: boolean;
  pointing: boolean;
  inStrip: boolean;
}

export interface GateUpdate {
  drawing: boolean;
  locked: boolean;
  strokeStarted: boolean;
  strokeEnded: boolean;
}

/** 검지로 그리는 중인지, 팔레트 띠를 건드려 잠겼는지 판단하는 상태기계 */
export class DrawGate {
  private _drawing = false;
  private _locked = false;

  update(input: GateInput): GateUpdate {
    const { visible, pointing } = input;
    // 보이지 않는 손은 띠 안에 있을 수 없다
    const inStrip = visible && input.inStrip;
    if (inStrip) this._locked = true;
    else if (!pointing || !visible) this._locked = false;

    const drawing = visible && pointing && !inStrip && !this._locked;
    const strokeStarted = drawing && !this._drawing;
    const strokeEnded = !drawing && this._drawing;
    this._drawing = drawing;
    return { drawing, locked: this._locked, strokeStarted, strokeEnded };
  }

  get drawing(): boolean {
    return this._drawing;
  }

  get locked(): boolean {
    return this._locked;
  }

  reset(): void {
    this._drawing = false;
    this._locked = false;
  }
}
