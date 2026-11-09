import { describe, expect, it } from "vitest";
import { PanZoomView, fitScale, type ViewOptions } from "./view";

const VIEW = { x: 0, y: 0, width: 1280, height: 720 };

function view(over: Partial<ViewOptions> = {}, initial: { scale: number; center?: { x: number; y: number } } = { scale: 1 }) {
  return new PanZoomView(
    { content: { width: 4000, height: 3000 }, bounds: VIEW, fit: VIEW, minScale: 0.24, maxScale: 3, softMin: false, frictionMs: 325, ...over },
    initial,
  );
}

function settle(v: PanZoomView, maxMs = 5000, dt = 16, watch?: () => void) {
  for (let t = 0; t < maxMs && v.moving; t += dt) {
    v.step(dt);
    watch?.();
  }
}

describe("fitScale", () => {
  it("fits the longer side", () => {
    expect(fitScale({ width: 2000, height: 1000 }, { x: 0, y: 0, width: 1000, height: 1000 })).toBeCloseTo(0.5);
    expect(fitScale({ width: 1000, height: 2000 }, { x: 0, y: 0, width: 1000, height: 1000 })).toBeCloseTo(0.5);
  });
});

describe("PanZoomView", () => {
  it("starts with content center at fit center", () => {
    const v = view();
    expect(v.toContent({ x: 640, y: 360 })).toEqual({ x: 2000, y: 1500 });
  });

  it("pan inside bounds moves exactly", () => {
    const v = view();
    const x0 = v.x;
    v.apply({ kind: "stop" });
    v.apply({ kind: "pan", dx: 100, dy: -50 });
    expect(v.x).toBeCloseTo(x0 + 100, 6);
    expect(v.y).toBeCloseTo(-1500 + 360 - 50, 6);
  });

  it("pan past edge resists and springs back", () => {
    const v = view({}, { scale: 1, center: { x: 640, y: 1500 } }); // 왼쪽 끝 정렬 (x = 0)
    expect(v.x).toBeCloseTo(0, 6);
    v.apply({ kind: "stop" });
    v.apply({ kind: "pan", dx: 100, dy: 0 });
    expect(v.x).toBeGreaterThan(10);
    expect(v.x).toBeLessThan(100);
    v.apply({ kind: "release", velocity: null });
    expect(v.moving).toBe(true);
    settle(v);
    expect(v.x).toBeCloseTo(0, 0);
    expect(Math.abs(v.x)).toBeLessThan(0.5);
    expect(v.moving).toBe(false);
  });

  it("zoom keeps anchor under midpoint", () => {
    const v = view();
    const m0 = { x: 500, y: 300 };
    const c0 = v.toContent(m0);
    v.apply({ kind: "stop" });
    v.apply({ kind: "zoomStart", mid: m0 });
    const m = { x: 560, y: 320 };
    v.apply({ kind: "zoom", factor: 2, mid0: m0, mid: m });
    expect(v.scale).toBeCloseTo(2, 6);
    const c = v.toContent(m);
    expect(c.x).toBeCloseTo(c0.x, 2);
    expect(c.y).toBeCloseTo(c0.y, 2);
  });

  it("scale past max resists and returns", () => {
    const v = view();
    v.apply({ kind: "stop" });
    v.apply({ kind: "zoomStart", mid: { x: 640, y: 360 } });
    v.apply({ kind: "zoom", factor: 10, mid0: { x: 640, y: 360 }, mid: { x: 640, y: 360 } });
    expect(v.scale).toBeGreaterThan(3);
    expect(v.scale).toBeLessThan(5);
    v.apply({ kind: "release", velocity: null });
    settle(v);
    expect(v.scale).toBeCloseTo(3, 3);
  });

  it("soft min lets scale go below min", () => {
    const v = view({ minScale: 0.24, softMin: true }, { scale: 0.24 });
    v.apply({ kind: "stop" });
    v.apply({ kind: "zoomStart", mid: { x: 640, y: 360 } });
    v.apply({ kind: "zoom", factor: 0.5, mid0: { x: 640, y: 360 }, mid: { x: 640, y: 360 } });
    expect(v.scale).toBeCloseTo(0.12, 3);
  });

  it("hard min resists below min", () => {
    const v = view({ minScale: 0.24 }, { scale: 0.24 });
    v.apply({ kind: "stop" });
    v.apply({ kind: "zoomStart", mid: { x: 640, y: 360 } });
    v.apply({ kind: "zoom", factor: 0.5, mid0: { x: 640, y: 360 }, mid: { x: 640, y: 360 } });
    expect(v.scale).toBeGreaterThan(0.17);
    expect(v.scale).toBeLessThan(0.24);
  });

  it("fling decays and stops", () => {
    const v = view();
    const x0 = v.x;
    v.apply({ kind: "stop" });
    v.apply({ kind: "release", velocity: { x: 1000, y: 0 } });
    expect(v.speed()).toBeCloseTo(1000, 0);
    settle(v);
    expect(v.moving).toBe(false);
    expect(v.x - x0).toBeGreaterThan(250);
    expect(v.x - x0).toBeLessThan(340);
  });

  it("stop halts fling", () => {
    const v = view();
    v.apply({ kind: "release", velocity: { x: 1000, y: 0 } });
    v.step(16);
    v.apply({ kind: "stop" });
    const x = v.x;
    v.step(16);
    v.step(16);
    expect(v.x).toBe(x);
    expect(v.speed()).toBe(0);
  });

  it("fling into edge settles at bound", () => {
    const v = view({}, { scale: 1, center: { x: 3240, y: 1500 } }); // x = 640 - 3240 = -2600, 끝은 -2720
    expect(v.x).toBeCloseTo(-2600, 6);
    v.apply({ kind: "release", velocity: { x: -5000, y: 0 } });
    let worst = 0;
    settle(v, 5000, 16, () => {
      worst = Math.max(worst, -2720 - v.x);
    });
    expect(worst).toBeGreaterThan(0);
    expect(worst).toBeLessThan(1280 * 0.15);
    expect(v.x).toBeCloseTo(-2720, 0);
    expect(v.moving).toBe(false);
  });

  it("diagonal fling does not stick outside the edge", () => {
    // x 는 끝(-2720) 가까이, y 는 넉넉히 가운데. 대각선으로 던지면 y 관성이 남아 있어도 x 는 끝으로 돌아와야 한다
    const v = view({}, { scale: 1, center: { x: 3240, y: 1500 } });
    v.apply({ kind: "release", velocity: { x: -1500, y: 1500 } });
    for (let t = 0; t < 600; t += 16) v.step(16);
    expect(-2720 - v.x).toBeLessThan(3);
  });

  it("small content centers in fit", () => {
    const v = new PanZoomView(
      { content: { width: 100, height: 100 }, bounds: { x: 0, y: 0, width: 1000, height: 720 }, fit: { x: 0, y: 0, width: 640, height: 720 }, minScale: 1, maxScale: 4, softMin: true, frictionMs: 325 },
      { scale: 1 },
    );
    expect(v.x).toBeCloseTo(270, 6);
    expect(v.y).toBeCloseTo(310, 6);
    v.apply({ kind: "stop" });
    v.apply({ kind: "pan", dx: 50, dy: 0 });
    expect(v.x).toBeGreaterThan(270);
    expect(v.x).toBeLessThan(320);
  });

  it("resize keeps content center", () => {
    const v = view();
    v.apply({ kind: "pan", dx: 200, dy: 100 });
    const before = v.toContent({ x: 640, y: 360 });
    const nb = { x: 0, y: 0, width: 1000, height: 600 };
    v.setLayout(nb, nb, 0.2, 3);
    const after = v.toContent({ x: 500, y: 300 });
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  it("resize clamps out-of-range scale", () => {
    const v = view();
    v.setLayout(VIEW, VIEW, 0.24, 0.8);
    expect(v.scale).toBeCloseTo(0.8, 6);
    expect(v.moving).toBe(false);
  });
  it("resize can carry a new scale and keeps the center content", () => {
    const v = view();
    const before = v.toContent({ x: 640, y: 360 });
    const nb = { x: 0, y: 0, width: 900, height: 720 };
    v.setLayout(nb, nb, 0.17, 3, 0.7);
    expect(v.scale).toBeCloseTo(0.7, 6);
    const after = v.toContent({ x: 450, y: 360 });
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    v.setLayout(nb, nb, 0.17, 0.5, 0.7);
    expect(v.scale).toBeCloseTo(0.5, 6);
  });

  it("setFrictionMs changes fling decay", () => {
    const slow = view();
    const fast = view();
    fast.setFrictionMs(100);
    for (const v of [slow, fast]) {
      v.apply({ kind: "stop" });
      v.apply({ kind: "release", velocity: { x: 300, y: 0 } });
      v.step(16);
    }
    expect(fast.speed()).toBeLessThan(slow.speed());
    expect(fast.speed()).toBeCloseTo(300 * Math.exp(-16 / 100), 3);
  });
});
