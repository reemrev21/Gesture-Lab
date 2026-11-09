import type { Vec2 } from "@/lib/gesture/types";

/** 규칙이 바뀌면 올린다. 랭킹은 현재 버전 기록만 센다. */
export const RULES_VERSION = 3;

/** 모니터 화면의 논리 좌표(16:10). 화면 픽셀 크기와 무관하다. */
export const SCREEN_W = 1600;
export const SCREEN_H = 1000;

export const GRID_COLS = 8;
export const GRID_ROWS = 5;
/** 깨진 칸 비율이 이 값에 닿으면 붕괴. */
export const COLLAPSE_RATIO = 0.8;

const CELL_COUNT = GRID_COLS * GRID_ROWS;
const CELL_W = SCREEN_W / GRID_COLS;
const CELL_H = SCREEN_H / GRID_ROWS;

/**
 * 파워(N) → 세기 0~1. 200N 이하 0, 1500N 이상 1.
 * 웹캠 앞 펀치는 2~3 m/s(약 600~950N)가 보통이라 그 구간이 0.3~0.6 이 되게 잡는다.
 */
export function strengthFromPower(powerN: number): number {
  if (!Number.isFinite(powerN)) return 0;
  return Math.min(1, Math.max(0, (powerN - 200) / 1300));
}

/**
 * 세기 k 의 피해 반경(논리 좌표). k=0 이어도 이웃 칸까지 닿는다.
 * 세기에 따라 반경·피해가 조금만 늘게 해서 아무리 세게 쳐도 한두 방에 무너지지는 않는다 (record.ts MIN_HITS).
 */
export function impactRadius(k: number): number {
  return Math.min(SCREEN_W, SCREEN_H) * (0.24 + 0.1 * k);
}

/** 중심에서 d 떨어진 칸이 받는 피해. 가장자리(d=R)는 중심의 절반. 약한 펀치는 한가운데 칸도 두 방에 깨진다 */
export function impactDamage(k: number, d: number, R: number): number {
  return (0.8 + 0.5 * k) * (1 - 0.5 * (d / R));
}

export interface DamageResult {
  /** 이번 hit 에서 막 깨진 칸 번호. */
  newlyBroken: number[];
  brokenRatio: number;
  collapsed: boolean;
}

/** 칸 번호 i = row * GRID_COLS + col. */
export class DamageGrid {
  hp = new Float32Array(CELL_COUNT).fill(1);
  private broken = 0;
  private _collapsed = false;

  get brokenRatio(): number {
    return this.broken / CELL_COUNT;
  }

  get collapsed(): boolean {
    return this._collapsed;
  }

  hit(x: number, y: number, k: number): DamageResult {
    const newlyBroken: number[] = [];
    if (!this._collapsed && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(k)) {
      const kk = Math.min(1, Math.max(0, k));
      const R = impactRadius(kk);
      for (let i = 0; i < CELL_COUNT; i++) {
        if (this.hp[i] <= 0) continue;
        const c = this.cellCenter(i);
        const d = Math.hypot(c.x - x, c.y - y);
        if (d >= R) continue;
        this.hp[i] -= impactDamage(kk, d, R);
        if (this.hp[i] <= 0) {
          this.broken++;
          newlyBroken.push(i);
        }
      }
      if (this.brokenRatio >= COLLAPSE_RATIO) this._collapsed = true;
    }
    return { newlyBroken, brokenRatio: this.brokenRatio, collapsed: this._collapsed };
  }

  cellRect(i: number): { x: number; y: number; w: number; h: number } {
    return { x: (i % GRID_COLS) * CELL_W, y: Math.floor(i / GRID_COLS) * CELL_H, w: CELL_W, h: CELL_H };
  }

  cellCenter(i: number): Vec2 {
    const r = this.cellRect(i);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  reset(): void {
    this.hp.fill(1);
    this.broken = 0;
    this._collapsed = false;
  }
}
