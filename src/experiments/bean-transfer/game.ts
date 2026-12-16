import type { PinchReleaseReason } from "@/lib/gesture/pinch";
import type { Vec2 } from "@/lib/gesture/types";
import type { BeanMode } from "@/lib/rank/types";
import { MODE_RULES, type Layout } from "./layout";

/**
 * 콩 옮기기 규칙. 화면·소리·입력과 무관한 순수 상태 머신.
 *
 * - `grab` 은 집게손이 닫히는 프레임에, `release` 는 열리는(또는 잃는) 프레임에 한 번씩
 * - `move` 와 `tick` 은 매 프레임
 * - 시계는 첫 grab 에 시작한다 (ready → playing)
 */

export type BeanState = "table" | "held" | "bowl";

export interface Bean {
  id: number;
  x: number;
  y: number;
  state: BeanState;
  /** 마지막으로 바닥에 떨어진 시각 (튀는 연출용) */
  droppedAt: number | null;
  /** 그릇에 들어간 시각 */
  scoredAt: number | null;
}

export type Phase = "ready" | "playing" | "done";

export type GameResult = { mode: "time10"; ms: number } | { mode: "count30"; count: number; lastInMs: number };

export class BeanGame {
  readonly mode: BeanMode;
  readonly layout: Layout;
  readonly beans: Bean[];
  phase: Phase = "ready";
  startedAt: number | null = null;
  endedAt: number | null = null;
  inBowl = 0;
  /** 마지막 콩이 그릇에 들어간 시각 (시작 기준 ms). 하나도 안 넣었으면 0 */
  lastInMs = 0;
  heldId: number | null = null;

  private readonly rng: () => number;

  constructor(mode: BeanMode, layout: Layout, rng: () => number = Math.random) {
    this.mode = mode;
    this.layout = layout;
    this.rng = rng;
    this.beans = layout.beans.map((p, id) => ({ id, x: p.x, y: p.y, state: "table", droppedAt: null, scoredAt: null }));
  }

  /** 시작 기준 경과 ms. ready 0, done 이면 끝난 시각까지 */
  elapsed(now: number): number {
    if (this.startedAt === null) return 0;
    if (this.endedAt !== null) return this.endedAt - this.startedAt;
    return now - this.startedAt;
  }

  /** count30 의 남은 ms (0 아래로 내려가지 않음). time10 은 null */
  remaining(now: number): number | null {
    const limit = MODE_RULES[this.mode].limitMs;
    if (limit === null) return null;
    return Math.max(0, limit - this.elapsed(now));
  }

  /** 탁자 위 콩 중 point 에 가장 가까운 것까지의 거리(px). 탁자에 콩이 없으면 null. 디버그·커서 표시용 */
  nearestTableDistance(point: Vec2): number | null {
    return this.nearestTable(point)?.d ?? null;
  }

  /** grabR 안에서 가장 가까운 table 콩을 집는다. 첫 집기에 시계가 시작된다 */
  grab(point: Vec2, now: number): Bean | null {
    if (this.phase === "done" || this.heldId !== null) return null;

    const nearest = this.nearestTable(point);
    if (!nearest || nearest.d > this.layout.grabR) return null;
    const best = nearest.bean;

    if (this.phase === "ready") {
      this.phase = "playing";
      this.startedAt = now;
    }
    best.state = "held";
    best.x = point.x;
    best.y = point.y;
    this.heldId = best.id;
    return best;
  }

  move(point: Vec2): void {
    const bean = this.held();
    if (!bean) return;
    bean.x = point.x;
    bean.y = point.y;
  }

  /**
   * 든 콩을 놓는다. `released` 이고 그릇 안(경계 포함)이면 들어가고, 아니면 바닥으로 굴러간다.
   * `lost` 는 그릇 위여도 떨어진다.
   */
  release(point: Vec2, now: number, reason: PinchReleaseReason): "bowl" | "table" | null {
    if (this.phase !== "playing") return null;
    // 제한 시간이 지난 뒤의 놓기는 같은 프레임의 tick 보다 먼저 와도 세지 않는다
    if (this.tick(now) === "done") return null;

    const bean = this.held();
    if (!bean) return null;
    this.heldId = null;

    const { bowl } = this.layout;
    if (reason === "released" && Math.hypot(point.x - bowl.x, point.y - bowl.y) <= bowl.r) {
      bean.state = "bowl";
      this.settleInBowl(bean);
      bean.scoredAt = now;
      this.inBowl += 1;
      this.lastInMs = this.elapsed(now);
      if (this.mode === "time10" && this.inBowl === this.beans.length) this.finish(now);
      return "bowl";
    }

    this.drop(bean, point, now);
    return "table";
  }

  /** 매 프레임. count30 의 제한 시간이 끝나는 프레임에 한 번만 "done" */
  tick(now: number): "done" | null {
    if (this.phase !== "playing" || this.startedAt === null) return null;
    const limit = MODE_RULES[this.mode].limitMs;
    if (limit === null || now - this.startedAt < limit) return null;

    const bean = this.held();
    if (bean) {
      this.heldId = null;
      bean.state = "table";
      bean.droppedAt = this.startedAt + limit;
    }
    this.finish(this.startedAt + limit);
    return "done";
  }

  /** phase === "done" 전제 */
  result(): GameResult {
    if (this.mode === "time10") return { mode: "time10", ms: this.elapsed(this.endedAt ?? 0) };
    return { mode: "count30", count: this.inBowl, lastInMs: this.lastInMs };
  }

  private held(): Bean | null {
    return this.heldId === null ? null : this.beans[this.heldId];
  }

  private nearestTable(point: Vec2): { bean: Bean; d: number } | null {
    let best: { bean: Bean; d: number } | null = null;
    for (const bean of this.beans) {
      if (bean.state !== "table") continue;
      const d = Math.hypot(bean.x - point.x, bean.y - point.y);
      if (!best || d < best.d) best = { bean, d };
    }
    return best;
  }

  private finish(at: number): void {
    this.phase = "done";
    this.endedAt = at;
  }

  /** 그릇 안 무작위 자리(테두리 안쪽, 콩이 전부 들어가는 범위)에 놓는다. 늘 같은 곳에 놓아도 소복이 쌓여 보이게 */
  private settleInBowl(bean: Bean): void {
    const { bowl, beanR } = this.layout;
    const angle = 2 * Math.PI * this.rng();
    const dist = Math.sqrt(this.rng()) * Math.max(0, bowl.r - beanR);
    bean.x = bowl.x + Math.cos(angle) * dist;
    bean.y = bowl.y + Math.sin(angle) * dist;
  }

  /** 놓은 지점에서 무작위 방향으로 굴러가 bounds 안에 멈춘다 */
  private drop(bean: Bean, point: Vec2, now: number): void {
    const { roll, bounds } = this.layout;
    const angle = 2 * Math.PI * this.rng();
    const dist = roll.min + this.rng() * (roll.max - roll.min);
    bean.state = "table";
    bean.x = Math.min(bounds.x1, Math.max(bounds.x0, point.x + Math.cos(angle) * dist));
    bean.y = Math.min(bounds.y1, Math.max(bounds.y0, point.y + Math.sin(angle) * dist));
    bean.droppedAt = now;
  }
}

/** ms → "mm:ss.cc" (1/100초). 예: 12370 → "00:12.37" */
export function formatMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(total / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const centis = Math.floor((total % 1000) / 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(minutes)}:${pad(seconds)}.${pad(centis)}`;
}
