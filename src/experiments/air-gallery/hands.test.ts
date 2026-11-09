import { describe, expect, it } from "vitest";
import type { HandSample } from "@/lib/frame";
import { GalleryHands } from "./hands";

const VIDEO = { width: 1280, height: 720 };
const VIEW = { width: 1280, height: 720 };
const FILTER = { minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 };

/** 정규화 랜드마크 21점. 손바닥은 고정, 엄지·검지 끝만 고른다 */
function hand(
  handedness: "Left" | "Right",
  opts: { tip?: { x: number; y: number }; gap?: number; score?: number } = {},
): HandSample {
  const tip = opts.tip ?? { x: 0.4, y: 0.5 };
  const gap = opts.gap ?? 0;
  const lms = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.7, z: 0, visibility: 1 }));
  lms[0] = { x: 0.5, y: 0.8, z: 0, visibility: 1 }; // 손목
  lms[9] = { x: 0.5, y: 0.6, z: 0, visibility: 1 }; // 중지 MCP → 0.2 × 720 = 144px
  lms[5] = { x: 0.45, y: 0.6, z: 0, visibility: 1 }; // 검지 MCP
  lms[17] = { x: 0.55, y: 0.62, z: 0, visibility: 1 }; // 새끼 MCP → ≈128.8px
  lms[4] = { x: tip.x - gap / 2, y: tip.y, z: 0, visibility: 1 };
  lms[8] = { x: tip.x + gap / 2, y: tip.y, z: 0, visibility: 1 };
  return { landmarks: lms, world: [], handedness, score: opts.score ?? 0.9 };
}

describe("GalleryHands", () => {
  it("maps pinch midpoint mirrored to screen px", () => {
    const g = new GalleryHands(FILTER);
    const r = g.update([hand("Right")], VIDEO, VIEW, 0);
    expect(r.Right.visible).toBe(true);
    expect(r.Right.point.x).toBeCloseTo(768, 3);
    expect(r.Right.point.y).toBeCloseTo(360, 3);
    expect(r.Right.ratio).toBeCloseTo(0, 5);
  });

  it("palmPx is the longer palm span in screen px", () => {
    const g = new GalleryHands(FILTER);
    const r = g.update([hand("Right")], VIDEO, VIEW, 0);
    expect(r.Right.palmPx).toBeCloseTo(144, 3);
    // 뷰포트가 두 배면 화면 픽셀도 두 배
    const g2 = new GalleryHands(FILTER);
    const r2 = g2.update([hand("Right")], VIDEO, { width: 2560, height: 1440 }, 0);
    expect(r2.Right.palmPx).toBeCloseTo(288, 3);
  });

  it("ratio is thumb-index gap over palm", () => {
    const g = new GalleryHands(FILTER);
    const r = g.update([hand("Left", { gap: 0.05 })], VIDEO, VIEW, 0);
    expect(r.Left.ratio).toBeCloseTo((0.05 * 1280) / 144, 3);
  });

  it("one hand keeps its slot when label flips", () => {
    const g = new GalleryHands(FILTER);
    g.update([hand("Right")], VIDEO, VIEW, 0);
    const r = g.update([hand("Left")], VIDEO, VIEW, 33);
    expect(r.Right.visible).toBe(true);
    expect(r.Left.visible).toBe(false);
  });

  it("two hands follow labels", () => {
    const g = new GalleryHands(FILTER);
    const r = g.update(
      [hand("Left", { tip: { x: 0.7, y: 0.5 } }), hand("Right", { tip: { x: 0.3, y: 0.5 } })],
      VIDEO,
      VIEW,
      0,
    );
    expect(r.Left.point.x).toBeCloseTo(384, 3);
    expect(r.Right.point.x).toBeCloseTo(896, 3);
  });

  it("duplicate keeps higher score", () => {
    const g = new GalleryHands(FILTER);
    const r = g.update(
      [hand("Right", { tip: { x: 0.7, y: 0.5 }, score: 0.6 }), hand("Right", { tip: { x: 0.3, y: 0.5 }, score: 0.9 })],
      VIDEO,
      VIEW,
      0,
    );
    expect(r.Right.point.x).toBeCloseTo(896, 3);
    expect(r.Left.visible).toBe(false);
  });

  it("duplicate label follows the hand nearest the last point", () => {
    const g = new GalleryHands(FILTER);
    const a = { x: 0.3, y: 0.5 };
    const b = { x: 0.7, y: 0.5 };
    g.update([hand("Right", { tip: a, score: 0.9 }), hand("Right", { tip: b, score: 0.6 })], VIDEO, VIEW, 0);
    // 점수 순위가 뒤집혀도 오른손 자리는 같은 손(화면 x 896)을 지킨다
    const r = g.update([hand("Right", { tip: a, score: 0.6 }), hand("Right", { tip: b, score: 0.9 })], VIDEO, VIEW, 33);
    expect(r.Right.point.x).toBeCloseTo(896, 3);
    expect(r.Left.visible).toBe(false);
  });

  it("setFilter with the same params keeps smoothing", () => {
    const run = (same: boolean) => {
      const g = new GalleryHands(FILTER);
      g.update([hand("Right", { tip: { x: 0.4, y: 0.5 } })], VIDEO, VIEW, 0);
      if (same) g.setFilter({ ...FILTER });
      return g.update([hand("Right", { tip: { x: 0.3, y: 0.5 } })], VIDEO, VIEW, 33).Right.point.x;
    };
    expect(run(true)).toBeCloseTo(run(false), 6);
  });

  it("missing hand keeps last point and null ratio", () => {
    const g = new GalleryHands(FILTER);
    g.update([hand("Right")], VIDEO, VIEW, 0);
    const r = g.update([], VIDEO, VIEW, 33);
    expect(r.Right.visible).toBe(false);
    expect(r.Right.ratio).toBeNull();
    expect(r.Right.point.x).toBeCloseTo(768, 3);
    expect(r.Right.palmPx).toBeCloseTo(144, 3);
  });
});
