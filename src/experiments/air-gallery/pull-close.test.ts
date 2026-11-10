import { describe, expect, it } from "vitest";
import { PullToClose, type PullCloseSettings } from "./pull-close";

const S: PullCloseSettings = { pullCloseDistance: 0.22, pullCloseSpeed: 500 };
/** 뷰포트 높이. 닫힘 거리 = 220px */
const H = 1000;

describe("PullToClose", () => {
  it("closes after pulling down past the distance at fit scale", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, 100);
    p.pan(5, 150);
    expect(p.release(null, H, 1)).toBe(true);
  });

  it("does not close when the pull is short", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, 100);
    expect(p.release(null, H, 1)).toBe(false);
  });

  it("a fast downward fling closes before the distance", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, 80);
    expect(p.release({ x: 0, y: 600 }, H, 1)).toBe(true);
  });

  it("a slow or sideways fling does not close", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, 80);
    expect(p.release({ x: 0, y: 300 }, H, 1)).toBe(false);
    p.start(1);
    p.pan(0, 80);
    expect(p.release({ x: 700, y: 600 }, H, 1)).toBe(false);
  });

  it("does not close when zoomed in at the start or at the end", () => {
    const p = new PullToClose(S);
    p.start(1.5);
    p.pan(0, 400);
    expect(p.release(null, H, 1.5)).toBe(false);
    p.start(1);
    p.pan(0, 400);
    expect(p.release(null, H, 1.5)).toBe(false);
  });

  it("allows the small rubber-band overshoot of the fit scale", () => {
    const p = new PullToClose(S);
    p.start(1.04);
    p.pan(0, 300);
    expect(p.release(null, H, 1.04)).toBe(true);
  });

  it("does not close on an upward or mostly sideways drag", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, -300);
    expect(p.release(null, H, 1)).toBe(false);
    p.start(1);
    p.pan(300, 250);
    expect(p.release(null, H, 1)).toBe(false);
  });

  it("progress grows with the pull and resets on release", () => {
    const p = new PullToClose(S);
    expect(p.progress(H)).toBe(0);
    p.start(1);
    p.pan(0, 110);
    expect(p.progress(H)).toBeCloseTo(0.5, 6);
    p.pan(0, 200);
    expect(p.progress(H)).toBe(1);
    p.release(null, H, 1);
    expect(p.progress(H)).toBe(0);
  });

  it("progress is zero while zoomed in or dragging sideways", () => {
    const p = new PullToClose(S);
    p.start(2);
    p.pan(0, 300);
    expect(p.progress(H)).toBe(0);
    p.start(1);
    p.pan(300, 100);
    expect(p.progress(H)).toBe(0);
  });

  it("pans without a start are ignored", () => {
    const p = new PullToClose(S);
    p.pan(0, 500);
    expect(p.release(null, H, 1)).toBe(false);
    p.start(1);
    p.pan(0, 300);
    p.release(null, H, 1);
    p.pan(0, 300);
    expect(p.release(null, H, 1)).toBe(false);
  });

  it("a zoom in the middle cancels the pull", () => {
    const p = new PullToClose(S);
    p.start(1);
    p.pan(0, 300);
    p.cancel();
    expect(p.progress(H)).toBe(0);
    p.pan(0, 300);
    expect(p.release(null, H, 1)).toBe(false);
  });

  it("new settings apply to the next pull", () => {
    const p = new PullToClose(S);
    p.setSettings({ pullCloseDistance: 0.5, pullCloseSpeed: 500 });
    p.start(1);
    p.pan(0, 300);
    expect(p.release(null, H, 1)).toBe(false);
  });
});
