import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";
import { galaxyAxis } from "./galaxy";
import type { UHand } from "./hand";
import type { Source } from "./interact";
import { add, cross, dot, len, mul, norm, sub, v3 } from "./vec";

export interface Seed {
  pos: Vec3;
  /** 도는 축 (단위 벡터). 이 축에 대해 반시계로 돈다 */
  axis: Vec3;
  /** 0~1. 0 은 빈 칸 */
  strength: number;
}

/** 쓸고 간 길 양옆으로 씨앗을 엇갈려 놓는 거리 */
const SIDE = 0.08;
const FREE_BELOW = 0.02;

/**
 * 편 손이 남기는 소용돌이.
 * - 빠르게 쓸면 지나간 길에 서로 반대로 도는 씨앗이 엇갈려 떨어진다 (사이의 입자가 손이 간 쪽으로 흐른다)
 * - 손목을 돌리거나 은하 중심에 손을 두면 손 자리에 씨앗 하나가 유지되고, 그만두면 그 자리에 남는다
 * 씨앗은 tauS 로 사그라든다.
 */
export class VortexSeeds {
  readonly seeds: Seed[];
  private readonly travelled = [0, 0];
  private readonly side = [1, 1];
  /** 손이 붙들고 있는 씨앗의 칸. 없으면 -1 */
  private readonly held = [-1, -1];
  private readonly disc = galaxyAxis(universe.tiltDeg);

  constructor() {
    this.seeds = Array.from({ length: universe.vortex.max }, () => ({ pos: v3(), axis: v3(0, 0, 1), strength: 0 }));
  }

  update(hands: readonly [UHand, UHand], sources: readonly [Source, Source], dt: number): void {
    const O = universe.vortex;
    if (dt > 0) {
      const k = Math.exp(-dt / O.tauS);
      for (const s of this.seeds) {
        s.strength *= k;
        if (s.strength < FREE_BELOW) s.strength = 0;
      }
    }
    for (const i of [0, 1] as const) {
      const h = hands[i];
      if (!h.visible || h.shape !== "open" || sources[i].kind !== "repel") {
        this.travelled[i] = 0;
        this.held[i] = -1;
        continue;
      }

      const speed = len(h.vel);
      if (speed >= O.sweepSpeed && dt > 0) {
        this.travelled[i] += speed * dt;
        const dir = mul(h.vel, 1 / speed);
        // 원반 면에서 도는 것이 가장 잘 보인다: 은하 축에서 진행 방향 성분을 뺀 것
        const axis = norm(sub(this.disc, mul(dir, dot(this.disc, dir))), cross(dir, v3(0, 1, 0)));
        const across = cross(axis, dir);
        while (this.travelled[i] >= O.spacing) {
          this.travelled[i] -= O.spacing;
          const sign = this.side[i];
          this.side[i] = -sign;
          const back = mul(dir, -this.travelled[i]);
          this.put(this.free(), add(add(h.pos, back), mul(across, sign * SIDE)), mul(axis, sign), 1);
        }
      } else {
        this.travelled[i] = 0;
      }

      const rolling = Math.abs(h.rollRate) >= O.rollRate;
      const inCore = len(h.pos) <= O.coreRadius;
      if (rolling || inCore) {
        if (this.held[i] < 0) this.held[i] = this.free();
        if (rolling) this.put(this.held[i], h.pos, mul(h.normal, h.rollRate > 0 ? 1 : -1), 1);
        else this.put(this.held[i], h.pos, this.disc, O.coreStrength);
      } else {
        this.held[i] = -1;
      }
    }
  }

  /** 빈 칸, 없으면 손이 붙들지 않은 것 중 가장 약한 칸 */
  private free(): number {
    let best = -1;
    for (let k = 0; k < this.seeds.length; k++) {
      if (this.held.includes(k)) continue;
      if (best < 0 || this.seeds[k].strength < this.seeds[best].strength) best = k;
    }
    return best;
  }

  private put(k: number, pos: Vec3, axis: Vec3, strength: number): void {
    if (k < 0) return;
    const s = this.seeds[k];
    s.pos = pos;
    s.axis = axis;
    s.strength = strength;
  }

  reset(): void {
    for (const s of this.seeds) s.strength = 0;
    for (const i of [0, 1]) {
      this.travelled[i] = 0;
      this.side[i] = 1;
      this.held[i] = -1;
    }
  }
}
