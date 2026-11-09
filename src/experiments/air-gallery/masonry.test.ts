import { describe, expect, it } from "vitest";
import { itemAt, layoutMasonry } from "./masonry";

const ITEMS = [
  { width: 800, height: 1000 },
  { width: 1200, height: 800 },
  { width: 1000, height: 1000 },
  { width: 600, height: 1200 },
  { width: 1600, height: 900 },
  { width: 900, height: 1100 },
  { width: 1000, height: 700 },
  { width: 700, height: 1000 },
];
const O = { columns: 3, columnWidth: 200, gap: 8 };

describe("layoutMasonry", () => {
  it("same input same layout", () => {
    expect(layoutMasonry(ITEMS, O)).toEqual(layoutMasonry(ITEMS, O));
  });

  it("keeps aspect ratio and column width", () => {
    const { rects } = layoutMasonry(ITEMS, O);
    rects.forEach((r, i) => {
      expect(r.width).toBe(200);
      expect(r.height).toBeCloseTo((200 * ITEMS[i].height) / ITEMS[i].width, 6);
      expect([0, 208, 416]).toContain(r.x);
    });
  });

  it("first row fills left to right", () => {
    const { rects } = layoutMasonry(ITEMS, O);
    expect(rects.slice(0, 3).map((r) => [r.x, r.y])).toEqual([
      [0, 0],
      [208, 0],
      [416, 0],
    ]);
  });

  it("columns stay balanced", () => {
    const { rects } = layoutMasonry(ITEMS, O);
    const bottoms = [0, 208, 416].map((x) => Math.max(...rects.filter((r) => r.x === x).map((r) => r.y + r.height)));
    const tallest = Math.max(...rects.map((r) => r.height));
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(tallest);
  });

  it("size covers all items without trailing gap", () => {
    const { rects, size } = layoutMasonry(ITEMS, O);
    expect(size.width).toBe(3 * 200 + 2 * 8);
    expect(size.height).toBeCloseTo(Math.max(...rects.map((r) => r.y + r.height)), 6);
  });

  it("itemAt finds item and gap is -1", () => {
    const { rects } = layoutMasonry(ITEMS, O);
    expect(itemAt(rects, { x: 10, y: 10 })).toBe(0);
    expect(itemAt(rects, { x: 300, y: 10 })).toBe(1);
    expect(itemAt(rects, { x: 204, y: 10 })).toBe(-1);
    expect(itemAt(rects, { x: -5, y: 10 })).toBe(-1);
  });
});
