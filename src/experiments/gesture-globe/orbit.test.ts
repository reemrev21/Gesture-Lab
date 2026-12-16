import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import { rad, radPerPx, screenXToYaw, type GlobeView } from "./geo";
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

/** wrap 없이 푼 lon 변화량을 모으며 s 초 동안 step 한다 */
function unwrapRun(ob: Orbit, s: number, from: number) {
  let acc = 0;
  let prev = ob.view.lon;
  let t = from;
  for (let el = 0; el < s - 1e-9; el += 1 / 60) {
    t += 1 / 60;
    ob.step(1 / 60, t);
    let dl = ob.view.lon - prev;
    if (dl > Math.PI) dl -= 2 * Math.PI;
    if (dl < -Math.PI) dl += 2 * Math.PI;
    acc += dl;
    prev = ob.view.lon;
  }
  return { acc, t };
}

/** 60 fps 로 n 프레임, 프레임마다 pxPerFrame 만큼 x 를 옮긴다 (beginDrag 는 하지 않는다). 마지막 시각을 돌려준다 */
function sweep(ob: Orbit, from: number, pxPerFrame: number, n: number, t0: number, y = 400) {
  let t = t0;
  for (let i = 1; i <= n; i++) ob.drag({ x: from + pxPerFrame * i, y }, (t = t0 + i / 60), vp);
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
    ob.drag({ x: 500 + o.dragSlopPx + 0.5, y: 400 }, 0.016, vp);
    expect(Math.abs(ob.view.lon)).toBeLessThan(0.6 * radPerPx(1, 800, lens)); // 트랙볼 배율이 24 px 에서 1.005
  });

  describe("one axis per drag", () => {
    it("a horizontal sweep that drifts down keeps lat exactly 0 and counts all motion past the slop circle", () => {
      const ob = make();
      dragLine(ob, 300, 40, 15, 1 / 60); // 가로에서 7.6° 비스듬히
      expect(ob.view.lat).toBe(0);
      // slop 원 위의 교차점부터 가로 성분만 센다
      const k = o.dragSlopPx / Math.hypot(300, 40);
      const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
      expect(ob.view.lon).toBeCloseTo(-(screenXToYaw(800, view, vp, o) - screenXToYaw(500 + 300 * k, view, vp, o)), 9);
    });

    it("a vertical pull that drifts sideways keeps lon exactly 0", () => {
      const ob = make();
      dragLine(ob, 20, 200, 10, 1 / 60); // 세로에서 5.7° 비스듬히
      expect(ob.view.lon).toBe(0);
      expect(ob.view.lat).toBeGreaterThan(0);
    });

    it("a 45° diagonal rotates and does not tilt", () => {
      const ob = make();
      dragLine(ob, 200, 200, 10, 1 / 60);
      expect(ob.view.lat).toBe(0);
      expect(ob.view.lon).toBeLessThan(0);
    });

    it("a pull steeper than tiltConeDeg tilts and does not rotate", () => {
      const ob = make();
      const a = rad(o.tiltConeDeg - 5);
      dragLine(ob, 200 * Math.sin(a), 200 * Math.cos(a), 10, 1 / 60);
      expect(ob.view.lon).toBe(0);
      expect(ob.view.lat).toBeGreaterThan(0);
    });

    it("the axis is chosen once: a sweep that curves down afterwards keeps rotating only", () => {
      const ob = make();
      ob.beginDrag({ x: 500, y: 400 }, 0);
      let t = 0;
      for (let i = 1; i <= 10; i++) ob.drag({ x: 500 + i * 10, y: 400 }, (t = i / 60), vp);
      const lon = ob.view.lon;
      for (let i = 1; i <= 10; i++) ob.drag({ x: 600, y: 400 + i * 10 }, (t += 1 / 60), vp);
      expect(ob.view.lat).toBe(0);
      expect(ob.view.lon).toBe(lon);
    });
  });

  it("drag right 100px at lat 0 decreases lon by the trackball angle from the slop circle to 600 px", () => {
    const ob = make();
    dragLine(ob, 100, 0, 10, 0.016);
    const view: GlobeView = { lat: 0, lon: 0, zoom: 1, offsetX: 0 };
    expect(ob.view.lon).toBeCloseTo(-(screenXToYaw(600, view, vp, o) - screenXToYaw(500 + o.dragSlopPx, view, vp, o)), 9);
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

  it("release undoes last 0.15 s of tilt by easing back, not snapping", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    ob.drag({ x: 500, y: 460 }, 0.1, vp);
    ob.drag({ x: 500, y: 460 }, 0.2, vp);
    const before = ob.view.lat;
    ob.drag({ x: 500, y: 520 }, 0.3, vp);
    ob.drag({ x: 500, y: 560 }, 0.34, vp);
    const atRelease = ob.view.lat;
    expect(atRelease).toBeGreaterThan(before);
    ob.endDrag(0.35, "released");
    // 놓는 순간에는 아직 그 자리: 튀지 않는다
    expect(ob.view.lat).toBe(atRelease);
    expect(ob.busy).toBe(true);
    // 한 프레임마다 조금씩 되돌아간다
    ob.step(1 / 60, 0.35 + 1 / 60);
    expect(ob.view.lat).toBeLessThan(atRelease);
    expect(ob.view.lat).toBeGreaterThan(before);
    run(ob, 2, 0.35 + 1 / 60);
    expect(ob.view.lat).toBeCloseTo(before, 9);
    expect(ob.busy).toBe(false);
  });

  it("a new drag during the tilt undo takes over from where the globe is", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    ob.drag({ x: 500, y: 460 }, 0.1, vp);
    ob.drag({ x: 500, y: 460 }, 0.2, vp);
    ob.drag({ x: 500, y: 560 }, 0.3, vp);
    ob.endDrag(0.31, "released");
    ob.step(1 / 60, 0.31 + 1 / 60);
    const lat = ob.view.lat;
    ob.beginDrag({ x: 500, y: 400 }, 0.35);
    expect(ob.busy).toBe(false);
    ob.step(0.5, 0.85);
    expect(ob.view.lat).toBe(lat);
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

  /** 60 fps 로 n 프레임을 radS(rad/s)로 쓸고 놓은 뒤 관성으로 더 간 각도(양수) */
  function coastAfter(radS: number, n = 18): { coast: number; busy: boolean } {
    const ob = make();
    const rpp = radPerPx(1, 800, lens);
    const t = dragLine(ob, (radS * n) / (60 * rpp), 0, n, 1 / 60);
    ob.endDrag(t, "released");
    const busy = ob.busy;
    const lon0 = ob.view.lon;
    run(ob, 1.5, t);
    return { coast: Math.abs(ob.view.lon - lon0), busy };
  }

  it("a slow adjustment (below flingDeadRadS) released leaves the globe where it is", () => {
    const r = coastAfter(o.flingDeadRadS * 0.75);
    expect(r.busy).toBe(false);
    expect(r.coast).toBe(0);
  });

  it("a release between flingDeadRadS and minFlingRadS coasts a little, less than a full fling would", () => {
    const v = (o.flingDeadRadS + o.minFlingRadS) / 2; // 0.9 rad/s
    const r = coastAfter(v);
    expect(r.busy).toBe(true);
    expect(r.coast).toBeGreaterThan(0.05);
    // 잰 속도 그대로 붙었다면 v·τ ≈ 0.2 rad
    expect(r.coast).toBeLessThan(0.7 * v * o.flingTauS);
  });

  it("the coast grows continuously through minFlingRadS instead of jumping from nothing", () => {
    const below = coastAfter(o.minFlingRadS - 0.05).coast;
    const above = coastAfter(o.minFlingRadS + 0.05).coast;
    expect(below).toBeGreaterThan(0.6 * above);
    expect(below).toBeLessThan(above);
  });

  it("fling capped at maxFlingRadS (one turn per second)", () => {
    const ob = make();
    const t = dragLine(ob, 800, 0, 6, 1 / 60);
    ob.endDrag(t, "released");
    const lon0 = ob.view.lon;
    ob.step(0.001, t + 0.001);
    const speed = Math.abs(ob.view.lon - lon0) / 0.001;
    expect(speed).toBeCloseTo(o.maxFlingRadS, 5);
    expect(speed).toBeLessThanOrEqual(o.maxFlingRadS + 1e-6);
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

describe("Orbit release at the moment the hand began changing shape (releaseS)", () => {
  it("a return stroke after that moment is undone and the fling keeps the sweep's direction", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    const tTurn = sweep(ob, 500, 15, 10, 0); // 900 px/s 로 오른쪽으로
    const lonTurn = ob.view.lon;
    expect(lonTurn).toBeLessThan(0);
    const t = sweep(ob, 650, -15, 6, tTurn); // 손을 거두며 0.1 s 되돌아온다 — 모양은 아직 open 으로 읽힌다
    expect(ob.view.lon).toBeGreaterThan(lonTurn);
    const lonRel = ob.view.lon;
    ob.endDrag(t, "released", tTurn);
    expect(ob.view.lon).toBe(lonRel); // 놓는 순간 튀지 않는다
    expect(ob.busy).toBe(true);
    ob.step(1 / 60, t + 1 / 60);
    expect(ob.view.lon).toBeLessThan(lonRel); // 바로 쓸던 방향으로 이어 돈다
    run(ob, 2, t + 1 / 60);
    expect(ob.view.lon).toBeLessThan(lonTurn); // 되돌아온 만큼은 없던 일이 되고 관성으로 더 간다
    expect(ob.busy).toBe(false);
  });

  it("motion that kept going the sweep's way after that moment is kept, and the fling is the sweep's speed, not the tail's", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    const tTurn = sweep(ob, 500, 15, 10, 0);
    const t = sweep(ob, 650, 5, 6, tTurn); // 거두면서 느리게 0.1 s 더 나아간다
    const lonRel = ob.view.lon;
    ob.endDrag(t, "released", tTurn);
    let prev = lonRel;
    let tt = t;
    for (let i = 0; i < 120; i++) {
      tt += 1 / 60;
      ob.step(1 / 60, tt);
      expect(ob.view.lon).toBeLessThanOrEqual(prev); // 한 프레임도 거꾸로 가지 않는다
      prev = ob.view.lon;
    }
    expect(lonRel - ob.view.lon).toBeGreaterThan(0.5); // 느린 꼬리(≈0.8 rad/s)가 아니라 쓸던 속도(≈2.7 rad/s)로 관성이 붙는다
  });

  it("when the hand was still at that moment, the drift while it closed is eased back, not snapped", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    let t = sweep(ob, 500, 10, 6, 0); // 560 까지 끌고
    t = sweep(ob, 560, 0, 9, t); // 0.15 s 멈춘다
    const tStill = t;
    const lonStill = ob.view.lon;
    t = sweep(ob, 560, 6, 6, t); // 주먹을 쥐는 동안 손바닥 중심이 36 px 흐른다
    const lonRel = ob.view.lon;
    expect(lonRel).toBeLessThan(lonStill);
    ob.endDrag(t, "released", tStill);
    expect(ob.view.lon).toBe(lonRel);
    expect(ob.busy).toBe(true);
    ob.step(1 / 60, t + 1 / 60);
    expect(ob.view.lon).toBeGreaterThan(lonRel);
    expect(ob.view.lon).toBeLessThan(lonStill);
    run(ob, 2, t + 1 / 60);
    expect(ob.view.lon).toBeCloseTo(lonStill, 9);
    expect(ob.busy).toBe(false);
  });

  it("the tilt is undone back to that moment as well, even when it is more than releaseUndoS ago", () => {
    const ob = make();
    ob.beginDrag({ x: 500, y: 400 }, 0);
    let t = 0;
    for (let i = 1; i <= 10; i++) ob.drag({ x: 500, y: 400 + 10 * i }, (t = i / 60), vp);
    const tTurn = t;
    const latTurn = ob.view.lat;
    for (let i = 1; i <= 20; i++) ob.drag({ x: 500, y: 500 + 10 * i }, (t = tTurn + i / 60), vp); // 0.33 s 더 당긴다
    expect(ob.view.lat).toBeGreaterThan(latTurn);
    ob.endDrag(t, "released", tTurn);
    run(ob, 2, t);
    expect(ob.view.lat).toBeCloseTo(latTurn, 9);
  });

  it("endPinch undoes back to that moment too, even when it is more than releaseUndoS ago", () => {
    const ob = make();
    ob.beginPinch(0.3, 0);
    ob.pinch(0.45, 0.1);
    ob.pinch(0.45, 0.2);
    const z = ob.view.zoom;
    ob.pinch(0.6, 0.3);
    ob.pinch(0.75, 0.4);
    ob.pinch(0.9, 0.5);
    ob.endPinch(0.51, 0.25);
    expect(ob.view.zoom).toBeCloseTo(z, 9);
  });
});

describe("Orbit perspective trackball: the ground under the hand follows the hand", () => {
  it("a sweep from the centre to the limb turns the globe about 52°, well past the linear 41°", () => {
    const ob = make();
    const r = 0.35 * vp.height; // 배율 1 의 원판 반지름 280 px
    dragLine(ob, r, 0, 28, 1 / 60);
    const linear = (r - o.dragSlopPx) * radPerPx(1, 800, lens);
    expect(-ob.view.lon).toBeGreaterThan(linear * 1.15);
    expect(-ob.view.lon).toBeGreaterThan(rad(50));
    expect(-ob.view.lon).toBeLessThan(rad(60));
  });

  it("the same 100 px turns the globe more near the limb than at the centre", () => {
    const a = make();
    dragLine(a, 100, 0, 10, 1 / 60);
    const b = make();
    b.beginDrag({ x: 680, y: 400 }, 0);
    for (let i = 1; i <= 10; i++) b.drag({ x: 680 + 10 * i, y: 400 }, i / 60, vp);
    expect(-b.view.lon).toBeGreaterThan(-a.view.lon * 1.3);
  });
});

describe("Orbit fling: harder sweeps coast longer", () => {
  it("at the cap the globe is still turning at 1.2 s, stops by 2 s, and covers 150°–230°", () => {
    const ob = make();
    const t = dragLine(ob, 800, 0, 6, 1 / 60);
    ob.endDrag(t, "released");
    const a = unwrapRun(ob, 1.2, t);
    expect(ob.busy).toBe(true);
    const b = unwrapRun(ob, 0.8, a.t);
    expect(ob.busy).toBe(false);
    const total = Math.abs(a.acc + b.acc);
    expect(total).toBeGreaterThan(rad(150));
    expect(total).toBeLessThan(rad(230));
  });

  it("a medium fling (≈2 rad/s) still stops within 1.3 s", () => {
    const ob = make();
    const rpp = radPerPx(1, 800, lens);
    const t = dragLine(ob, (1.8 * 12) / (60 * rpp), 0, 12, 1 / 60);
    ob.endDrag(t, "released");
    expect(ob.busy).toBe(true);
    run(ob, 1.3, t);
    expect(ob.busy).toBe(false);
  });
});

describe("Orbit pause re-arm: stop, then move another way without re-gripping", () => {
  /** 10 프레임 오른쪽으로 쓸어 yaw 축이 정해진 뒤의 시각 */
  function sweepRight(ob: Orbit) {
    ob.beginDrag({ x: 500, y: 400 }, 0);
    let t = 0;
    for (let i = 1; i <= 10; i++) ob.drag({ x: 500 + 10 * i, y: 400 }, (t = i / 60), vp);
    return t;
  }

  it("after holding still (jitter within rearmSlopPx) for rearmHoldS, pulling down tilts", () => {
    const ob = make();
    let t = sweepRight(ob);
    const n = Math.ceil(o.rearmHoldS * 60) + 2;
    for (let i = 1; i <= n; i++) {
      ob.drag({ x: 600 + (i % 2 ? 2 : -2), y: 400 + (i % 3 ? 1 : -1) }, (t += 1 / 60), vp);
    }
    const lonPause = ob.view.lon;
    for (let i = 1; i <= 10; i++) ob.drag({ x: 600, y: 400 + 10 * i }, (t += 1 / 60), vp);
    expect(ob.view.lat).toBeGreaterThan(0);
    expect(ob.view.lon).toBe(lonPause);
  });

  it("a pause shorter than rearmHoldS keeps the axis: pulling down still only rotates", () => {
    const ob = make();
    let t = sweepRight(ob);
    for (let i = 1; i <= 6; i++) ob.drag({ x: 600, y: 400 }, (t += 1 / 60), vp); // 0.1 s
    for (let i = 1; i <= 10; i++) ob.drag({ x: 600, y: 400 + 10 * i }, (t += 1 / 60), vp);
    expect(ob.view.lat).toBe(0);
  });

  it("re-engaging after a pause starts from the small slop circle without a jump", () => {
    const ob = make();
    let t = sweepRight(ob);
    const n = Math.ceil(o.rearmHoldS * 60) + 2;
    for (let i = 1; i <= n; i++) ob.drag({ x: 600, y: 400 }, (t += 1 / 60), vp);
    ob.drag({ x: 600, y: 400 + o.rearmSlopPx + 1 }, (t += 1 / 60), vp);
    expect(ob.view.lat).toBeGreaterThan(0);
    expect(ob.view.lat).toBeLessThan(1.5 * radPerPx(1, 800, lens));
  });
});
