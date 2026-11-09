import type { PunchEvent } from "@/lib/gesture/punch";
import type { Vec2 } from "@/lib/gesture/types";
import { DamageGrid, SCREEN_H, SCREEN_W, strengthFromPower, type DamageResult } from "./damage";

/** 깨지는 연출: 스펙의 A(금) · B(파편) · C(LCD). */
export type BreakStyle = "crack" | "burst" | "lcd";
/** 붕괴 마무리 연출. */
export type FinaleStyle = "fall" | "burst";
export type RunPhase = "ready" | "playing" | "collapsed";

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type PunchOutcome =
  | { kind: "miss" }
  | { kind: "hit"; at: Vec2; k: number; powerN: number; style: BreakStyle; damage: DamageResult; finale: FinaleStyle | null }
  | { kind: "debris"; at: Vec2; k: number };

export interface RunSummary {
  timeMs: number;
  hits: number;
  bestPowerN: number;
}

const STYLES: readonly BreakStyle[] = ["crack", "burst", "lcd"];

/** 뷰포트 px 를 모니터 논리 좌표로 바꾼다. 영역 밖(경계 포함 안쪽), 크기 0 이하, 비정상 값이면 null. */
export function toScreenPoint(p: Vec2, rect: ScreenRect): Vec2 | null {
  const { left, top, width, height } = rect;
  if (![p.x, p.y, left, top, width, height].every(Number.isFinite)) return null;
  if (width <= 0 || height <= 0) return null;
  if (p.x < left || p.x > left + width || p.y < top || p.y > top + height) return null;
  return { x: ((p.x - left) / width) * SCREEN_W, y: ((p.y - top) / height) * SCREEN_H };
}

/** 스윙 경로의 마지막 점. 경로가 비어 있으면 fallback. */
export function impactPoint(punch: Pick<PunchEvent, "path">, fallback: Vec2): Vec2 {
  return punch.path.length > 0 ? punch.path[punch.path.length - 1] : fallback;
}

/** 한 판: 첫 hit 에서 시작, 붕괴 hit 에서 멈추는 타이머와 펀치 수. 시간은 호출자가 준 nowMs 만 쓴다. */
export class SmashRun {
  readonly grid = new DamageGrid();
  private _phase: RunPhase = "ready";
  private startMs = 0;
  private endMs = 0;
  private hits = 0;
  private bestPowerN = 0;

  constructor(private readonly rng: () => number = Math.random) {}

  get phase(): RunPhase {
    return this._phase;
  }

  punch(at: Vec2 | null, powerN: number, nowMs: number): PunchOutcome {
    if (at === null || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return { kind: "miss" };
    const k = strengthFromPower(powerN);
    if (this._phase === "collapsed") return { kind: "debris", at, k };

    if (this._phase === "ready") {
      this._phase = "playing";
      this.startMs = nowMs;
    }
    const style = STYLES[Math.min(STYLES.length - 1, Math.floor(this.rng() * STYLES.length))];
    const damage = this.grid.hit(at.x, at.y, k);
    this.hits++;
    if (Number.isFinite(powerN)) this.bestPowerN = Math.max(this.bestPowerN, powerN);

    let finale: FinaleStyle | null = null;
    if (damage.collapsed) {
      this._phase = "collapsed";
      this.endMs = nowMs;
      finale = this.rng() < 0.5 ? "fall" : "burst";
    }
    return { kind: "hit", at, k, powerN, style, damage, finale };
  }

  elapsedMs(nowMs: number): number {
    if (this._phase === "ready") return 0;
    if (this._phase === "collapsed") return this.endMs - this.startMs;
    return Math.max(0, nowMs - this.startMs);
  }

  summary(): RunSummary | null {
    if (this._phase !== "collapsed") return null;
    return { timeMs: this.endMs - this.startMs, hits: this.hits, bestPowerN: this.bestPowerN };
  }

  reset(): void {
    this.grid.reset();
    this._phase = "ready";
    this.startMs = 0;
    this.endMs = 0;
    this.hits = 0;
    this.bestPowerN = 0;
  }
}
