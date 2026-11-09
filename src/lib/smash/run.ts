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

/** 모니터 테두리를 살짝 빗나간 펀치도 맞은 것으로 치는 여유. 모니터 짧은 변에 대한 비율 */
export const EDGE_SLACK = 0.12;

/**
 * 뷰포트 px 를 모니터 논리 좌표로 바꾼다. 크기 0 이하, 비정상 값이면 null.
 * slack(짧은 변에 대한 비율)만큼 바깥까지는 가장 가까운 테두리 점으로 붙이고, 그보다 밖이면 null.
 */
export function toScreenPoint(p: Vec2, rect: ScreenRect, slack = 0): Vec2 | null {
  const { left, top, width, height } = rect;
  if (![p.x, p.y, left, top, width, height, slack].every(Number.isFinite)) return null;
  if (width <= 0 || height <= 0) return null;
  const pad = Math.max(0, slack) * Math.min(width, height);
  if (p.x < left - pad || p.x > left + width + pad || p.y < top - pad || p.y > top + height + pad) return null;
  const x = Math.min(width, Math.max(0, p.x - left));
  const y = Math.min(height, Math.max(0, p.y - top));
  return { x: (x / width) * SCREEN_W, y: (y / height) * SCREEN_H };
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
