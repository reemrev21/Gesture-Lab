import { OpenPalmDetector, type OpenPalmOptions } from "@/lib/gesture/open-palm";
import { PointDetector, type Curls, type PointOptions } from "@/lib/gesture/point";

/**
 * 손 모양 판정: 편 손(open) / 엄지-검지 핀치(pinch) / 검지로 가리키기(point) / 그 밖(rest).
 *
 * rest·point 에서는 바로 넘어간다: 편 손이면 open, 검지만 편 자세면 엄지로 pinch 와 point 를 가른다
 * (pinch 는 엄지가 뻗었거나 두 손가락이 붙었을 때).
 *
 * open 과 pinch 는 끈끈하다 — 쓸기와 확대가 서로 새지 않게.
 * - open: 다른 모양이 openLeaveHoldS 동안 이어져야 넘어간다 (빠르게 쓸 때 손가락이 흐려져 잠깐 접힌 듯 읽혀도 유지).
 * - pinch: 가리키기 판정에 기대지 않는다. 크게 벌리느라 중지·약지가 반쯤 펴져도 핀치다. 나가는 길은 셋뿐:
 *   네 손가락이 모두 곧게(pinchToOpenScore) pinchToOpenHoldS → open, 검지까지 접으면(indexCurled) pinchToRestHoldS → rest,
 *   엄지를 접고 두 끝이 벌어진 채(pinchApart) pinchExitHoldS → point.
 */

export type HandShape = "open" | "pinch" | "point" | "rest";

export interface ShapeFeatures {
  curls: Curls;
  /** 엄지가 바깥으로 뻗은 정도 0~1 */
  thumbOut: number;
  /** 엄지·검지 끝 거리 / 손바닥 크기 */
  pinchRatio: number;
}

export interface ShapeOptions {
  open: OpenPalmOptions;
  point: PointOptions;
  thumbOutEnter: number;
  thumbOutExit: number;
  /** pinchRatio 가 이 값 이하면 핀치 */
  pinchClosed: number;
  /** 핀치에서 나가려면 엄지를 접은 채 pinchRatio 가 이 값 이상이어야 한다 */
  pinchApart: number;
  /** 나가는 조건이 이 시간(초) 이어져야 핀치에서 나간다 */
  pinchExitHoldS: number;
  /** 편 손에서 다른 모양으로 넘어가려면 그 모양이 이 시간(초) 이어져야 한다 */
  openLeaveHoldS: number;
  /** 핀치에서 편 손으로 넘어가려면 편 손 점수(1 − 가장 접힌 손가락)가 이 값 이상이어야 한다 */
  pinchToOpenScore: number;
  /** 그 상태가 이 시간(초) 이어져야 편 손이 된다 */
  pinchToOpenHoldS: number;
  /** 핀치에서 검지 접힘이 이 값 이상이면 주먹으로 본다 */
  indexCurled: number;
  /** 주먹이 이 시간(초) 이어져야 핀치에서 rest 로 나간다 */
  pinchToRestHoldS: number;
  /** 모양이 바뀐 뒤 이 시간(초) 동안 settling */
  settleS: number;
}

export interface ShapeUpdate {
  shape: HandShape;
  /** 이번 프레임에 모양이 바뀌었다 */
  changed: boolean;
  /** 모양이 바뀐 지 settleS 가 안 지났다 */
  settling: boolean;
  /**
   * changed 인 프레임에서, 새 모양이 읽히기 시작했다고 보는 시각(초). 끈끈한 모양(open·pinch)에서 나올 때는
   * 후보가 처음 선 때에서 판정기의 유지 시간을 뺀 값 — 손이 실제로 바뀌기 시작한 때에 가깝다. 그 밖에는 tS.
   */
  sinceS?: number;
}

const EPS = 1e-9;

export class ShapeTracker {
  private readonly opts: ShapeOptions;
  private readonly open: OpenPalmDetector;
  private readonly point: PointDetector;
  private shape: HandShape = "rest";
  /** 끈끈한 모양(open·pinch)에서 나가려는 후보, 그 후보가 시작된 시각, 그보다 손이 앞서 바뀌기 시작했다고 볼 시간(lead) */
  private pending: { shape: HandShape; since: number; lead: number } | null = null;
  private changedAt = -Infinity;

  constructor(opts: ShapeOptions) {
    this.opts = opts;
    this.open = new OpenPalmDetector(opts.open);
    this.point = new PointDetector(opts.point);
  }

  update(f: ShapeFeatures | null, tS: number): ShapeUpdate {
    const o = this.opts;
    const curls = f ? f.curls : null;
    const isOpen = this.open.update(curls, tS).open;
    const isPoint = this.point.update(curls, tS).pointing;

    let next: HandShape;
    if (!f) {
      next = "rest";
    } else if (this.shape === "open") {
      // 가리키기 판정은 편 손 판정이 꺼지기 전에 켜질 수 있으므로 isOpen 과 무관하게 후보를 본다.
      const cand = isPoint ? this.pointOrPinch(f) : isOpen ? null : "rest";
      // 후보는 판정기의 유지 시간만큼 늦게 서므로, 손은 그만큼 앞서 바뀌기 시작했다고 본다.
      const lead = cand === "rest" ? o.open.exitHoldS : o.point.enterHoldS;
      next = this.held(cand, tS, o.openLeaveHoldS, lead) ?? "open";
    } else if (this.shape === "pinch") {
      let cand: HandShape | null = null;
      let holdS = 0;
      let lead = 0;
      if (isOpen && this.open.score >= o.pinchToOpenScore) {
        cand = "open";
        holdS = o.pinchToOpenHoldS;
        lead = o.open.enterHoldS;
      } else if (f.curls.index >= o.indexCurled) {
        cand = "rest";
        holdS = o.pinchToRestHoldS;
      } else if (f.thumbOut <= o.thumbOutExit && f.pinchRatio >= o.pinchApart) {
        // 오므리는 동안 엄지 끝이 검지 마디 곁을 지나 thumbOut 이 떨어진다. 두 끝이 벌어진 채 잠시 이어져야 나간다.
        cand = "point";
        holdS = o.pinchExitHoldS;
      }
      next = this.held(cand, tS, holdS, lead) ?? "pinch";
    } else {
      next = isOpen ? "open" : isPoint ? this.pointOrPinch(f) : "rest";
    }

    const changed = next !== this.shape;
    let sinceS: number | undefined;
    if (changed) {
      sinceS = this.pending ? this.pending.since - this.pending.lead : tS;
      this.shape = next;
      this.changedAt = tS;
      this.pending = null;
    }
    return { shape: next, changed, settling: tS - this.changedAt < o.settleS - EPS, sinceS };
  }

  reset(): void {
    this.open.reset();
    this.point.reset();
    this.shape = "rest";
    this.pending = null;
    this.changedAt = -Infinity;
  }

  /** 검지만 편 자세: 엄지가 뻗었거나 두 끝이 붙었으면 pinch, 아니면 point */
  private pointOrPinch(f: ShapeFeatures): HandShape {
    const o = this.opts;
    return f.thumbOut >= o.thumbOutEnter || f.pinchRatio <= o.pinchClosed ? "pinch" : "point";
  }

  /** cand 가 holdS 동안 같은 값으로 이어졌으면 그 값, 아니면 null. cand 가 null 이면 세던 것을 버린다 */
  private held(cand: HandShape | null, tS: number, holdS: number, lead: number): HandShape | null {
    if (!cand) {
      this.pending = null;
      return null;
    }
    if (!this.pending || this.pending.shape !== cand) this.pending = { shape: cand, since: tS, lead };
    return tS - this.pending.since >= holdS - EPS ? cand : null;
  }
}
