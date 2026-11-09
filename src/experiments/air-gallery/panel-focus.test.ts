import { describe, expect, it } from "vitest";
import { PanelFocus, openCursorOver } from "./panel-focus";
import type { CursorState } from "./gestures";

const opts = { enterMs: 200, leaveMs: 500 };

describe("PanelFocus", () => {
  it("stays off while no cursor is over the panel", () => {
    const f = new PanelFocus(opts);
    expect(f.update(0, false)).toBe(false);
    expect(f.update(1000, false)).toBe(false);
  });

  it("turns on only after the cursor dwells for enterMs", () => {
    const f = new PanelFocus(opts);
    expect(f.update(0, true)).toBe(false);
    expect(f.update(199, true)).toBe(false);
    expect(f.update(200, true)).toBe(true);
  });

  it("a pass shorter than enterMs does not turn on, and the dwell restarts", () => {
    const f = new PanelFocus(opts);
    f.update(0, true);
    f.update(150, true);
    expect(f.update(160, false)).toBe(false);
    expect(f.update(170, true)).toBe(false);
    expect(f.update(300, true)).toBe(false);
    expect(f.update(370, true)).toBe(true);
  });

  it("stays on until the cursor has been away for leaveMs", () => {
    const f = new PanelFocus(opts);
    f.update(0, true);
    f.update(200, true);
    expect(f.update(300, false)).toBe(true);
    expect(f.update(799, false)).toBe(true);
    expect(f.update(800, false)).toBe(false);
  });

  it("a short exit and return keeps it on", () => {
    const f = new PanelFocus(opts);
    f.update(0, true);
    f.update(200, true);
    f.update(300, false);
    expect(f.update(600, true)).toBe(true);
    expect(f.update(1200, false)).toBe(true);
    expect(f.update(1699, false)).toBe(true);
    expect(f.update(1700, false)).toBe(false);
  });

  it("setEnterMs changes the dwell", () => {
    const f = new PanelFocus(opts);
    f.setEnterMs(0);
    expect(f.update(0, true)).toBe(true);
  });

  it("reset turns it off and forgets the dwell", () => {
    const f = new PanelFocus(opts);
    f.update(0, true);
    f.update(200, true);
    f.reset();
    expect(f.update(250, true)).toBe(false);
    expect(f.update(449, true)).toBe(false);
    expect(f.update(450, true)).toBe(true);
  });
});

describe("openCursorOver", () => {
  const c = (state: CursorState, x: number) => ({ state, point: { x, y: 100 } });
  const inside = (p: { x: number }) => p.x >= 640;

  it("counts an open cursor inside", () => {
    expect(openCursorOver({ Left: c("hidden", 0), Right: c("open", 700) }, inside)).toBe(true);
  });

  it("ignores open cursors outside", () => {
    expect(openCursorOver({ Left: c("open", 100), Right: c("open", 639) }, inside)).toBe(false);
  });

  it("ignores held, grace and hidden cursors inside", () => {
    expect(openCursorOver({ Left: c("held", 700), Right: c("grace", 700) }, inside)).toBe(false);
    expect(openCursorOver({ Left: c("hidden", 700), Right: c("hidden", 800) }, inside)).toBe(false);
  });
});
