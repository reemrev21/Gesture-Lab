import { describe, expect, it } from "vitest";
import { coverTransform, videoToScreen, zoneToViewport } from "./mapping";

const video = { width: 1280, height: 720 }; // 16:9

describe("coverTransform", () => {
  it("세로로 긴 화면에서는 높이에 맞추고 좌우를 자른다", () => {
    const t = coverTransform(video, { width: 720, height: 1280 });
    expect(t.height).toBeCloseTo(1280);
    expect(t.width).toBeCloseTo(2275.56, 1);
    expect(t.offsetX).toBeLessThan(0);
    expect(t.offsetY).toBeCloseTo(0);
  });

  it("비율이 같으면 자르지 않는다", () => {
    const t = coverTransform(video, { width: 1920, height: 1080 });
    expect(t.offsetX).toBeCloseTo(0);
    expect(t.offsetY).toBeCloseTo(0);
    expect(t.scale).toBeCloseTo(1.5);
  });
});

describe("videoToScreen", () => {
  const viewport = { width: 1920, height: 1080 };

  it("거울 모드에서는 원본 영상의 왼쪽이 화면 오른쪽에 온다", () => {
    expect(videoToScreen({ x: 0, y: 0 }, video, viewport)).toEqual({ x: 1920, y: 0 });
    expect(videoToScreen({ x: 0, y: 0 }, video, viewport, false)).toEqual({ x: 0, y: 0 });
  });

  it("잘린 영역의 오프셋을 반영한다", () => {
    const p = videoToScreen({ x: 0.5, y: 0.5 }, video, { width: 720, height: 1280 });
    expect(p.x).toBeCloseTo(360);
    expect(p.y).toBeCloseTo(640);
  });
});

describe("zoneToViewport", () => {
  const zone = { x0: 0.2, y0: 0.2, x1: 0.8, y1: 0.8 };
  const viewport = { width: 1000, height: 500 };

  it("활성 영역 모서리를 뷰포트 모서리로 늘린다 (거울 기준)", () => {
    // 원본 x=0.8 → 거울 x=0.2 → 왼쪽 끝
    expect(zoneToViewport({ x: 0.8, y: 0.2 }, zone, viewport)).toEqual({ x: 0, y: 0 });
    expect(zoneToViewport({ x: 0.2, y: 0.8 }, zone, viewport)).toEqual({ x: 1000, y: 500 });
  });

  it("영역 밖은 가장자리에 고정한다", () => {
    expect(zoneToViewport({ x: 1, y: 1 }, zone, viewport)).toEqual({ x: 0, y: 500 });
  });
});
