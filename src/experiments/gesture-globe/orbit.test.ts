import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { rad, radPerPx } from "./geo";
import { Orbit } from "./orbit";

const o = config.globe.orbit;
const vp = { width: 1000, height: 800 };
const lens = { fovDeg: o.fovDeg, fill: o.fill };

function make() {
  const ob = new Orbit(o);
  ob.view.lat = 0;
  ob.view.lon = 0;
  return ob;
}

/** 일정 속도로 끌기: 프레임 dt 간격, 총 n 프레임. */
function dragLine(ob: Orbit, dx: number, dy: number, n: number, dt: number, t0 = 0) {
  ob.beginDrag({ x: 500, y: 400 }, t0);
  for (let i = 1; i <= n; i++) {
    ob.drag({ x: 500 + (dx * i) / n, y: 400 + (dy * i) / n }, t0 + dt * i, vp);
  }
  return t0 + dt * n;
}

function run(ob: Orbit, s: number, from: number, dt = 1 / 60) {
  let t = from;
  for (let el = 0; el < s - 1e-9; el += dt) {
    t += dt;
    ob.step(dt, t);
  }
  return t;
}

describe("Orbit drag", () => {
  it("drag within slop does nothing", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    ob.drag({ x: 504, y: 402 }, 0.016, vp);
    expect(ob.view.lon).toBe(0);
    expect(ob.view.lat).toBe(0);
  });

  it("beyond slop moves without jump", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    ob.drag({ x: 506.5, y: 400 }, 0.016, vp);
    expect(Math.abs(ob.view.lon)).toBeLessThan(0.5 * radPerPx(1, 800, lens) + 1e-12);
  });

  it("drag right 100px at lat 0 decreases lon by (100 − slop)·radPerPx", () => {
    const ob = make();
    dragLine(ob, 100, 0, 10, 0.016);
    expect(ob.view.lon).toBeCloseTo(-(100 - o.dragSlopPx) * radPerPx(1, 800, lens), 9);
  });

  it("drag down increases lat", () => {
    const ob = make();
    dragLine(ob, 0, 60, 6, 0.016);
    expect(ob.view.lat).toBeGreaterThan(0);
  });

  it("tilt beyond 70° resists and settles back to 70°", () => {
    const ob = make();
    ob.view.lat = rad(68);
    ob.beginDrag({ x: 500, y: 400 }, 0);
    let t = 0;
    let y = 400;
    for (let i = 0; i < 40; i++) {
      t += 0.016;
      y += 10;
      ob.drag({ x: 500, y }, t, vp);
    }
    // 멈춘 채 0.3초
    for (let i = 0; i < 20; i++) {
      t += 0.016;
      ob.drag({ x: 500, y }, t, vp);
    }
    const lat = ob.view.lat;
    expect(lat).toBeGreaterThan(rad(70));
    ob.endDrag(t, "released");
    expect(ob.busy).toBe(true);
    run(ob, 2, t);
    expect(ob.view.lat).toBeCloseTo(rad(70), 9);
    expect(ob.busy).toBe(false);
  });

  it("release undoes last 0.15 s of tilt", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    ob.drag({ x: 500, y: 460 }, 0.1, vp);
    ob.drag({ x: 500, y: 460 }, 0.2, vp);
    const before = ob.view.lat;
    ob.drag({ x: 500, y: 520 }, 0.3, vp);
    ob.drag({ x: 500, y: 560 }, 0.34, vp);
    expect(ob.view.lat).toBeGreaterThan(before);
    ob.endDrag(0.35, "released");
    expect(ob.view.lat).toBeCloseTo(before, 9);
  });
});

describe("Orbit fling", () => {
  it("release fling continues and stops within 1.5 s", () => {
    const ob = make();
    // 약 -2 rad/s: 오른쪽으로 세게 쓸기
    const rpp = radPerPx(1, 800, lens);
    const t = dragLine(ob, 0.4 / rpp + 6, 0, 12, 1 / 60); // 0.2 s 동안 0.4 rad
    const lon0 = ob.view.lon;
    ob.endDrag(t, "released");
    expect(ob.busy).toBe(true);
    run(ob, 0.3, t);
    expect(ob.view.lon).toBeLessThan(lon0);
    run(ob, 1.5, t + 0.3);
    expect(ob.busy).toBe(false);
  });

  it("a slow adjustment (~0.6 rad/s) released leaves the globe where it is", () => {
    const ob = make();
    const rpp = radPerPx(1, 800, lens);
    const t = dragLine(ob, 0.18 / rpp + 6, 0, 18, 1 / 60); // 0.3 s 동안 0.18 rad
    ob.endDrag(t, "released");
    expect(ob.busy).toBe(false);
    const lon0 = ob.view.lon;
    run(ob, 0.5, t);
    expect(ob.view.lon).toBe(lon0);
  });

  it("fling capped at π rad/s", () => {
    const ob = make();
    const t = dragLine(ob, 800, 0, 6, 1 / 60);
    ob.endDrag(t, "released");
    const lon0 = ob.view.lon;
    ob.step(0.001, t + 0.001);
    const speed = Math.abs(ob.view.lon - lon0) / 0.001;
    expect(speed).toBeCloseTo(Math.PI, 5);
    expect(speed).toBeLessThanOrEqual(Math.PI + 1e-6);
  });

  it("fling at the π cap stops within 1.2 s", () => {
    const ob = make();
    const t = dragLine(ob, 800, 0, 6, 1 / 60);
    ob.endDrag(t, "released");
    run(ob, 1.2, t);
    expect(ob.busy).toBe(false);
  });

  it("slow release → no fling", () => {
    const ob = make();
    const t = dragLine(ob, 10, 0, 10, 0.016);
    ob.endDrag(t, "released");
    expect(ob.busy).toBe(false);
  });

  it("lost also flings", () => {
    const ob = make();
    const t = dragLine(ob, 150, 0, 8, 1 / 60);
    ob.endDrag(t, "lost");
    expect(ob.busy).toBe(true);
  });

  it("single sample gives no fling", () => {
    const a = make();
    a.beginDrag({ x: 500, y: 400 }, 0);
    a.drag({ x: 700, y: 400 }, 0.5, vp);
    a.endDrag(0.52, "released");
    expect(a.busy).toBe(false);

    const b = make();
    b.beginDrag({ x: 500, y: 400 }, 0);
    b.drag({ x: 600, y: 400 }, 0.5, vp);
    b.drag({ x: 700, y: 400 }, 0.53, vp);
    b.endDrag(0.54, "released");
    expect(b.busy).toBe(false);
  });

  it("lon stays in (−π, π] during long fling", () => {
    const ob = make();
    const t = dragLine(ob, 800, 0, 6, 1 / 60);
    ob.endDrag(t, "released");
    let tt = t;
    for (let i = 0; i < 200; i++) {
      tt += 1 / 60;
      ob.step(1 / 60, tt);
      expect(ob.view.lon).toBeGreaterThan(-Math.PI);
      expect(ob.view.lon).toBeLessThanOrEqual(Math.PI);
    }
  });

  it("beginDrag cancels fly and inertia", () => {
    const ob = make();
    const t = dragLine(ob, 300, 0, 8, 1 / 60);
    ob.endDrag(t, "released");
    ob.flyTo({ lat: 0, lon: 1, zoom: 2, offsetX: 0 }, t);
    ob.beginDrag({ x: 500, y: 400 }, t);
    expect(ob.busy).toBe(false);
    const lon = ob.view.lon;
    ob.step(0.1, t + 0.1);
    expect(ob.view.lon).toBe(lon);
  });

  it("reset clears fly and inertia", () => {
    const ob = make();
    const t = dragLine(ob, 300, 0, 8, 1 / 60);
    ob.endDrag(t, "released");
    ob.flyTo({ lat: 0, lon: 1, zoom: 2, offsetX: -0.1 }, t);
    ob.reset();
    expect(ob.busy).toBe(false);
    expect(ob.view.lat).toBeCloseTo(rad(o.initial.latDeg), 12);
    expect(ob.view.lon).toBeCloseTo(rad(o.initial.lonDeg), 12);
    expect(ob.view.zoom).toBe(1);
    expect(ob.view.offsetX).toBe(0);
    ob.step(0.5, t + 0.5);
    expect(ob.view.lon).toBeCloseTo(rad(o.initial.lonDeg), 12);
  });
});

describe("Orbit pinch", () => {
  it("pinch ratio ×2 → zoom ×2", () => {
    const ob = make();
    ob.beginPinch(0.3, 0);
    ob.pinch(0.6, 0.1);
    expect(ob.view.zoom).toBeCloseTo(2, 9);
  });

  it("ratio below 0.15 uses floor", () => {
    const a = make();
    a.beginPinch(0.3, 0);
    a.pinch(0.05, 0.1);
    const b = make();
    b.beginPinch(0.3, 0);
    b.pinch(0.15, 0.1);
    expect(a.view.zoom).toBeCloseTo(b.view.zoom, 12);
  });

  it("zoom beyond 8 resists and settles to 8", () => {
    const ob = make();
    ob.beginPinch(0.2, 0);
    ob.pinch(2.0, 0.1);
    ob.pinch(2.0, 0.3);
    expect(ob.view.zoom).toBeGreaterThan(8);
    expect(ob.view.zoom).toBeLessThan(10);
    ob.endPinch(0.32);
    // 되돌리기 후에도 8 밖이면 복귀
    run(ob, 2, 0.32);
    expect(ob.view.zoom).toBeLessThanOrEqual(8 + 1e-9);
  });

  it("endPinch reverts last 0.15 s", () => {
    const ob = make();
    ob.beginPinch(0.3, 0);
    ob.pinch(0.45, 0.1);
    ob.pinch(0.45, 0.2);
    const z = ob.view.zoom;
    ob.pinch(0.6, 0.3);
    ob.pinch(0.75, 0.34);
    ob.endPinch(0.35);
    expect(ob.view.zoom).toBeCloseTo(z, 9);
  });
});

describe("Orbit flyTo", () => {
  it("reaches target at 0.8 s via shortest lon across ±180", () => {
    const ob = make();
    ob.view.lon = rad(170);
    ob.flyTo({ lat: rad(10), lon: rad(-170), zoom: 4, offsetX: -0.1 }, 0);
    let t = 0;
    let maxDelta = 0;
    let prev = ob.view.lon;
    while (t < 0.8 - 1e-9) {
      t += 0.01;
      ob.step(0.01, t);
      let dl = ob.view.lon - prev;
      if (dl > Math.PI) dl -= 2 * Math.PI;
      if (dl < -Math.PI) dl += 2 * Math.PI;
      maxDelta += Math.abs(dl);
      prev = ob.view.lon;
    }
    expect(ob.view.lat).toBeCloseTo(rad(10), 9);
    expect(ob.view.lon).toBeCloseTo(rad(-170), 9);
    expect(ob.view.zoom).toBeCloseTo(4, 9);
    expect(ob.view.offsetX).toBeCloseTo(-0.1, 9);
    expect(maxDelta).toBeCloseTo(rad(20), 6);
    expect(ob.busy).toBe(false);
    expect(ob.flying).toBe(false);
  });

  it("flying is true only while the fly is in progress", () => {
    const ob = make();
    expect(ob.flying).toBe(false);
    ob.flyTo({ lat: 0.2, lon: 1, zoom: 3, offsetX: -0.1 }, 0);
    expect(ob.flying).toBe(true);
    run(ob, o.flyS - 0.05, 0);
    expect(ob.flying).toBe(true);
    run(ob, 0.1, o.flyS - 0.05);
    expect(ob.flying).toBe(false);
  });
});

describe("Orbit offsetX easing", () => {
  it("a drag that cuts the fly short still lets offsetX reach the select offset", () => {
    const ob = make();
    ob.flyTo({ lat: 0.2, lon: 1, zoom: 3, offsetX: -0.1 }, 0);
    let t = run(ob, 0.2, 0);
    ob.beginDrag({ x: 500, y: 400 }, t);
    for (let i = 1; i <= 60; i++) {
      t += 1 / 60;
      ob.drag({ x: 500 + i, y: 400 }, t, vp);
      ob.step(1 / 60, t);
    }
    expect(ob.view.offsetX).toBe(-0.1);
  });

  it("recentering (card closed) mid-drag reaches 0 without waiting for the drag to end", () => {
    const ob = make();
    ob.flyTo({ lat: 0.2, lon: 1, zoom: 3, offsetX: -0.1 }, 0);
    let t = run(ob, 1, 0);
    expect(ob.view.offsetX).toBe(-0.1);
    ob.beginDrag({ x: 500, y: 400 }, t);
    ob.setOffsetTarget(0);
    for (let i = 1; i <= 60; i++) {
      t += 1 / 60;
      ob.drag({ x: 500 + i, y: 400 }, t, vp);
      ob.step(1 / 60, t);
    }
    expect(ob.view.offsetX).toBe(0);
  });

  it("recentering keeps inertia and does not jump", () => {
    const ob = make();
    ob.flyTo({ lat: 0, lon: 0, zoom: 2, offsetX: -0.1 }, 0);
    let t = run(ob, 1, 0);
    t = dragLine(ob, 300, 0, 8, 1 / 60, t);
    ob.endDrag(t, "released");
    ob.setOffsetTarget(0);
    expect(ob.busy).toBe(true);
    let prevOff = ob.view.offsetX;
    let prevLon = ob.view.lon;
    let maxJump = 0;
    for (let i = 0; i < 6; i++) {
      t += 1 / 60;
      ob.step(1 / 60, t);
      maxJump = Math.max(maxJump, Math.abs(ob.view.offsetX - prevOff));
      prevOff = ob.view.offsetX;
    }
    // 관성은 그대로 이어진다
    expect(ob.view.lon).toBeLessThan(prevLon);
    expect(maxJump).toBeLessThan(0.02);
    prevLon = ob.view.lon;
    t = run(ob, 1, t);
    expect(ob.view.offsetX).toBe(0);
  });

  it("offset moves are part of busy and reset clears them", () => {
    const ob = make();
    ob.setOffsetTarget(-0.1);
    expect(ob.busy).toBe(true);
    ob.reset();
    expect(ob.busy).toBe(false);
    ob.step(0.5, 0.5);
    expect(ob.view.offsetX).toBe(0);
  });
});
