import type { Vec3 } from "@/lib/gesture/types";
import { universe } from "./config";
import type { UHand } from "./hand";
import type { HandShape } from "./shape";
import { add, clamp, dist, dot, mul, norm, sub, v3 } from "./vec";

export type SourceKind = "none" | "repel" | "attract" | "collapse" | "merged";

export interface Source {
  kind: SourceKind;
  pos: Vec3;
  vel: Vec3;
  /** 0~1. 주먹·합쳐진 블랙홀을 쥐고 있던 정도 */
  charge: number;
}

export interface Burst {
  pos: Vec3;
  /** 한 손은 0~1, 합쳐진 블랙홀은 최대 mergedPower */
  power: number;
}

export type GuideAction = "open" | "pinch" | "fist" | "two" | null;

export interface Interaction {
  /** 합쳐졌을 때는 [0] 이 merged, [1] 이 none */
  sources: readonly [Source, Source];
  /** 이번 갱신에서 터진 것. 한 번만 나온다 */
  bursts: Burst[];
  scale: number;
  guide: GuideAction;
}

const none = (): Source => ({ kind: "none", pos: v3(), vel: v3(), charge: 0 });
const KIND: Record<HandShape, SourceKind> = { open: "repel", pinch: "attract", fist: "collapse" };

/**
 * 손 모양을 은하에 거는 힘으로 바꾼다.
 * - 주먹은 쥐고 있는 동안 충전되고, 펴는 순간 그만큼 터진다 (화면 밖으로 나가거나 집게로 바뀌면 터지지 않는다)
 * - 중력원(집게·주먹) 둘이 가까이 모이면 하나의 블랙홀로 합쳐진다
 * - 편 두 손이 함께 벌어지거나 모일 때만 은하 배율이 바뀐다
 */
export class Interactions {
  private fistS = [0, 0];
  private wasFist = [false, false];
  private fistPos: [Vec3, Vec3] = [v3(), v3()];
  private ids: (number | null)[] = [null, null];
  private merged = false;
  private mergedS = 0;
  private mergedPos: Vec3 = v3();
  private scale = 1;
  private prevDist: number | null = null;
  private shown: (HandShape | null)[] = [null, null];
  private recent = 0;
  private last: Interaction = { sources: [none(), none()], bursts: [], scale: 1, guide: null };

  update(hands: readonly [UHand, UHand], dt: number): Interaction {
    const O = universe.interact;
    if (!(dt > 0)) return (this.last = { ...this.last, bursts: [] });
    dt = Math.min(dt, 0.1);

    const bursts: Burst[] = [];
    const kinds = hands.map((h) => (h.visible ? KIND[h.shape] : "none"));
    const gravity = (i: number) => kinds[i] === "attract" || kinds[i] === "collapse";
    const both = hands[0].visible && hands[1].visible;
    const d = both ? dist(hands[0].pos, hands[1].pos) : Number.POSITIVE_INFINITY;
    const mergeDist = O.mergeDist * this.scale;

    // 자리에 다른 손이 들어왔거나 놓쳤다 다시 잡은 손: 쥐고 있던 것은 터지지 않고 풀린다
    for (const i of [0, 1]) {
      if (!hands[i].visible || hands[i].id === this.ids[i]) continue;
      if (this.ids[i] !== null) {
        if (this.merged) this.endMerge();
        this.fistS[i] = 0;
        this.wasFist[i] = false;
      }
      this.ids[i] = hands[i].id;
    }

    if (this.merged) {
      const opened = kinds.includes("repel");
      if (!both || opened || d > mergeDist * O.mergeBreak) {
        // 손이 화면 밖으로 나가서 풀린 것은 터지지 않는다
        if (both && this.mergedS >= O.minFistS) {
          bursts.push({ pos: this.mergedPos, power: Math.min(1, this.mergedS / O.chargeS) * O.mergedPower });
        }
        this.endMerge();
      }
    } else if (both && gravity(0) && gravity(1) && d < mergeDist) {
      this.endMerge();
      this.merged = true;
    }

    let sources: [Source, Source];
    if (this.merged) {
      this.mergedS += dt;
      this.mergedPos = mul(add(hands[0].pos, hands[1].pos), 0.5);
      sources = [
        {
          kind: "merged",
          pos: this.mergedPos,
          vel: mul(add(hands[0].vel, hands[1].vel), 0.5),
          charge: Math.min(1, this.mergedS / O.chargeS),
        },
        none(),
      ];
    } else {
      sources = [none(), none()];
      for (const i of [0, 1] as const) {
        const h = hands[i];
        if (kinds[i] === "collapse") {
          this.fistS[i] += dt;
          this.fistPos[i] = h.pos;
          this.wasFist[i] = true;
        } else {
          if (this.wasFist[i] && kinds[i] === "repel" && this.fistS[i] >= O.minFistS) {
            bursts.push({ pos: this.fistPos[i], power: Math.min(1, this.fistS[i] / O.chargeS) });
          }
          this.fistS[i] = 0;
          this.wasFist[i] = false;
        }
        if (kinds[i] !== "none") {
          sources[i] = {
            kind: kinds[i],
            pos: h.pos,
            vel: h.vel,
            charge: Math.min(1, this.fistS[i] / O.chargeS),
          };
        }
      }
    }

    // 배율: 편 두 손이 서로를 잇는 축 위에서 함께 멀어지거나 함께 다가올 때만
    let scaling = false;
    if (both && !this.merged && kinds[0] === "repel" && kinds[1] === "repel") {
      if (this.prevDist !== null && this.prevDist > 1e-6 && d > 1e-6) {
        const axis = norm(sub(hands[1].pos, hands[0].pos));
        const out0 = -dot(hands[0].vel, axis);
        const out1 = dot(hands[1].vel, axis);
        const s = O.spreadMinSpeed;
        if ((out0 >= s && out1 >= s) || (out0 <= -s && out1 <= -s)) {
          this.scale = clamp((this.scale * d) / this.prevDist, O.scaleMin, O.scaleMax);
          scaling = true;
        }
      }
      this.prevDist = d;
    } else {
      this.prevDist = null;
    }

    for (const i of [0, 1]) {
      const cur = hands[i].visible ? hands[i].shape : null;
      if (cur !== this.shown[i]) {
        this.shown[i] = cur;
        if (cur) this.recent = i;
      }
    }
    const guide: GuideAction = scaling ? "two" : (this.shown[this.recent] ?? this.shown[1 - this.recent]);

    return (this.last = { sources, bursts, scale: this.scale, guide });
  }

  private endMerge(): void {
    this.merged = false;
    this.mergedS = 0;
    this.fistS = [0, 0];
    this.wasFist = [false, false];
  }

  reset(): void {
    this.endMerge();
    this.ids = [null, null];
    this.scale = 1;
    this.prevDist = null;
    this.shown = [null, null];
    this.recent = 0;
    this.last = { sources: [none(), none()], bursts: [], scale: 1, guide: null };
  }
}
