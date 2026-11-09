import { describe, expect, it } from "vitest";
import { History } from "./history";
import type { Stroke } from "./strokes";

const st = (n: number): Stroke => ({
  tool: "pen",
  color: "#fff",
  width: 6,
  points: [{ x: n, y: n }],
});

describe("History", () => {
  it("처음은 비어 있고 되돌릴 게 없다", () => {
    const h = new History();
    expect(h.strokes).toEqual([]);
    expect(h.canUndo).toBe(false);
    expect(h.undo()).toBe(false);
  });

  it("push 한 선이 순서대로 쌓인다", () => {
    const h = new History();
    h.push(st(1));
    h.push(st(2));
    expect(h.strokes).toEqual([st(1), st(2)]);
  });

  it("undo 는 마지막 선 하나만 뺀다", () => {
    const h = new History();
    h.push(st(1));
    h.push(st(2));
    h.push(st(3));
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([st(1), st(2)]);
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([st(1)]);
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([]);
    expect(h.undo()).toBe(false);
  });

  it("clear 는 비우고 undo 로 통째로 되살린다", () => {
    const h = new History();
    const a = st(1);
    const b = st(2);
    h.push(a);
    h.push(b);
    expect(h.clear()).toBe(true);
    expect(h.strokes).toEqual([]);
    expect(h.canUndo).toBe(true);
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([a, b]);
    expect(h.strokes[0]).toBe(a);
    expect(h.strokes[1]).toBe(b);
  });

  it("빈 상태에서 clear 는 아무것도 안 한다", () => {
    const h = new History();
    expect(h.clear()).toBe(false);
    expect(h.canUndo).toBe(false);
  });

  it("clear 뒤에 그린 선은 clear 와 별개로 되돌린다", () => {
    const h = new History();
    h.push(st(1));
    h.clear();
    h.push(st(2));
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([]);
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([st(1)]);
    expect(h.undo()).toBe(true);
    expect(h.strokes).toEqual([]);
    expect(h.undo()).toBe(false);
  });
});
