import { universe } from "./config";

export type HandShape = "open" | "pinch" | "fist";

/**
 * 손 모양 하나를 고른다. 주먹 > 집게 > 편 손, 애매하면 편 손.
 * 집게는 들어갈 때도 나올 때도 holdS 만큼 이어져야 바뀐다.
 */
export class ShapeTracker {
  private pinched = false;
  private since: number | null = null;

  update(fist: boolean, pinchRatio: number, tS: number): HandShape {
    const O = universe.shape;
    if (fist) {
      this.reset();
      return "fist";
    }
    const closed = Number.isFinite(pinchRatio) && pinchRatio < O.pinchClose;
    const opened = !Number.isFinite(pinchRatio) || pinchRatio > O.pinchOpen;
    const flipping = this.pinched ? opened : closed;
    if (!flipping) {
      this.since = null;
    } else {
      this.since ??= tS;
      if (tS - this.since >= O.holdS) {
        this.pinched = !this.pinched;
        this.since = null;
      }
    }
    return this.pinched ? "pinch" : "open";
  }

  reset(): void {
    this.pinched = false;
    this.since = null;
  }
}
