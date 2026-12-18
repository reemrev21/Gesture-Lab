import { describe, expect, it } from "vitest";
import { DEFAULT_CLAY_OPTIONS, createClay } from "@/lib/sculpt/clay";
import { buildExportGeometry, fileNameFor } from "./export";

describe("fileNameFor", () => {
  it("로컬 시각으로 이름을 만든다", () => {
    expect(fileNameFor(new Date(2026, 10, 9, 9, 5, 3), "ko")).toBe("허공조각실-20261109-090503.glb");
  });

  it("영어 이름", () => {
    expect(fileNameFor(new Date(2026, 10, 9, 9, 5, 3), "en")).toBe("air-sculptor-20261109-090503.glb");
  });
});

describe("buildExportGeometry", () => {
  it("점토 모양 그대로, 1 단위 = scale 미터로 줄인 회전체", () => {
    const clay = createClay(DEFAULT_CLAY_OPTIONS);
    const geometry = buildExportGeometry(clay, 0.1, 16);
    const pos = geometry.getAttribute("position");
    expect(pos.count).toBe(DEFAULT_CLAY_OPTIONS.rings * 17 + 2);
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i));
    expect(maxY).toBeCloseTo(clay.height * 0.1, 5);
    expect(geometry.getAttribute("normal")).toBeDefined();
    expect(geometry.getIndex()).not.toBeNull();
  });
});
