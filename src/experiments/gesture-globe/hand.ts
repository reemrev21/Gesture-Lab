import { config } from "@/lib/config";
import type { HandSample } from "@/lib/frame";
import { analyzeFist } from "@/lib/gesture/fist";
import { LM, pinchRatio2D } from "@/lib/gesture/features";
import { videoToScreen } from "@/lib/gesture/mapping";
import { OneEuroFilter, OneEuroFilter2D } from "@/lib/gesture/one-euro";
import { depthFromPalmWidth, focalLengthPx, palmCenterPx, palmWidthPx } from "@/lib/gesture/punch";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { ShapeTracker, type HandShape, type ShapeFeatures } from "./shape";

export interface GlobeHand {
  handedness: "Left" | "Right";
  shape: HandShape;
  settling: boolean;
  changed: boolean;
  /** changed 인 프레임에서, 새 모양이 읽히기 시작했다고 보는 시각(초) — ShapeUpdate.sinceS */
  sinceS?: number;
  /** 손바닥 중심, 뷰포트 px, 필터 후 */
  palm: Vec2;
  /** 검지 끝, 뷰포트 px, 필터 후 */
  tip: Vec2;
  /** pinchRatio2D. 핀치 모양일 때는 log 에 One Euro 필터를 건 값 (배율 떨림 방지), 아니면 원값 */
  pinchRatio: number;
  /** 카메라~손 거리 (m) */
  depth: number;
  /** 손바닥 폭, 비디오 px */
  palmWidthPx: number;
  features: ShapeFeatures;
}

/**
 * 한 손만 쓴다. 쓰는 손(handedness)이 보이면 계속 그 손을 쓰고, 사라지면 그 프레임은 null,
 * 다음 프레임에 점수가 가장 높은 손을 새로 고른다. 고를 때마다 필터와 ShapeTracker 를 초기화한다.
 * 좌표는 정규화 랜드마크를 videoToScreen 으로 뷰포트 px 로 바꾼 뒤 필터한다 (필터 시간은 ms).
 */
export class HandReader {
  private readonly shape: ShapeTracker;
  private readonly palmFilter: OneEuroFilter2D;
  private readonly tipFilter: OneEuroFilter2D;
  private readonly pinchFilter: OneEuroFilter;
  private kept: "Left" | "Right" | null = null;

  constructor(opts: typeof config.globe = config.globe) {
    this.shape = new ShapeTracker(opts.shape);
    this.palmFilter = new OneEuroFilter2D(opts.filter);
    this.tipFilter = new OneEuroFilter2D(opts.filter.tip);
    this.pinchFilter = new OneEuroFilter(opts.filter.pinch);
  }

  update(hands: readonly HandSample[], video: Size, viewport: Size, tS: number): GlobeHand | null {
    let pick: HandSample | null = null;
    if (this.kept) {
      for (const h of hands) {
        if (h.handedness === this.kept && (!pick || h.score > pick.score)) pick = h;
      }
      if (!pick) {
        this.reset();
        return null;
      }
    } else {
      for (const h of hands) if (!pick || h.score > pick.score) pick = h;
      if (!pick) return null;
      this.kept = pick.handedness;
    }

    const lms = pick.landmarks;
    const widthPx = palmWidthPx(lms, video);
    if (!(widthPx > 0)) return null;

    const c = palmCenterPx(lms, video);
    const palmRaw = videoToScreen({ x: c.x / video.width, y: c.y / video.height }, video, viewport);
    const tipRaw = videoToScreen(lms[LM.INDEX_TIP], video, viewport);
    const tMs = tS * 1000;
    const palm = this.palmFilter.filter(palmRaw, tMs);
    const tip = this.tipFilter.filter(tipRaw, tMs);

    const fist = analyzeFist(pick.world);
    const pinchRatio = pinchRatio2D(lms, video);
    const features: ShapeFeatures = { curls: fist.curls, thumbOut: fist.thumbOut, pinchRatio };
    const s = this.shape.update(features, tS);
    // 모양 판정(features)은 원값, 배율에 쓰는 값만 거른다. 핀치가 아니면 필터를 비워 다음 핀치는 새로 시작.
    let pinchOut = pinchRatio;
    if (s.shape === "pinch" && pinchRatio > 0 && Number.isFinite(pinchRatio)) {
      pinchOut = Math.exp(this.pinchFilter.filter(Math.log(pinchRatio), tMs));
    } else {
      this.pinchFilter.reset();
    }

    return {
      handedness: pick.handedness,
      shape: s.shape,
      settling: s.settling,
      changed: s.changed,
      sinceS: s.sinceS,
      palm,
      tip,
      pinchRatio: pinchOut,
      depth: depthFromPalmWidth(widthPx, focalLengthPx(video.width)),
      palmWidthPx: widthPx,
      features,
    };
  }

  reset(): void {
    this.kept = null;
    this.palmFilter.reset();
    this.tipFilter.reset();
    this.pinchFilter.reset();
    this.shape.reset();
  }
}
