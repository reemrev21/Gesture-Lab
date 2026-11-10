import { OpenPalmDetector, type OpenPalmOptions } from "@/lib/gesture/open-palm";
import { PointDetector, type Curls, type PointOptions } from "@/lib/gesture/point";

/**
 * 손 모양 판정: 편 손(open) / 엄지-검지 핀치(pinch) / 검지로 가리키기(point) / 그 밖(rest).
 *
 * 편 손이면 open. 검지만 편 자세면 엄지로 pinch 와 point 를 가른다.
 * pinch 는 엄지가 뻗었거나 두 손가락이 붙었을 때 들어가고, 엄지를 접고 손가락이 벌어질 때까지 유지한다.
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
  /** 모양이 바뀐 뒤 이 시간(초) 동안 settling */
  settleS: number;
}

export interface ShapeUpdate {
  shape: HandShape;
  /** 이번 프레임에 모양이 바뀌었다 */
  changed: boolean;
  /** 모양이 바뀐 지 settleS 가 안 지났다 */
  settling: boolean;
}

const EPS = 1e-9;

export class ShapeTracker {
  private readonly opts: ShapeOptions;
  private readonly open: OpenPalmDetector;
  private readonly point: PointDetector;
  private shape: HandShape = "rest";
  private pinching = false;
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

    let next: HandShape = "rest";
    if (!f) {
      this.pinching = false;
    } else if (isOpen) {
      this.pinching = false;
      next = "open";
    } else if (isPoint) {
      if (this.pinching) {
        if (f.thumbOut <= o.thumbOutExit && f.pinchRatio > o.pinchClosed) this.pinching = false;
      } else if (f.thumbOut >= o.thumbOutEnter || f.pinchRatio <= o.pinchClosed) {
        this.pinching = true;
      }
      next = this.pinching ? "pinch" : "point";
    } else {
      this.pinching = false;
    }

    const changed = next !== this.shape;
    if (changed) {
      this.shape = next;
      this.changedAt = tS;
    }
    return { shape: next, changed, settling: tS - this.changedAt < o.settleS - EPS };
  }

  reset(): void {
    this.open.reset();
    this.point.reset();
    this.shape = "rest";
    this.pinching = false;
    this.changedAt = -Infinity;
  }
}
