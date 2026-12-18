import { expect, test } from "vitest";
import type { HandReading, HandReadings } from "@/experiments/air-gallery/hands";
import { config } from "@/lib/config";
import type { Vec2 } from "@/lib/gesture/types";
import { ARTIFACTS } from "./artifacts";
import { MuseumControls, type ControlOutput } from "./controls";
import { MuseumFlow, type Space } from "./flow";
import { corridorSpots, domeSpots, domeYawOf, hallOrder, selectable } from "./layout";
import { targetKey, type ScreenTarget, type TargetId } from "./targets";
import { quatFromEulerDeg, rotateVec, Trackball, type Quat } from "./trackball";

const O = config.museum;
const vp = { width: 1000, height: 800 };
const FPS = 30;
const DT = 1 / FPS;
const OPEN = 0.9;
const PINCH = 0.2;

const order = hallOrder(ARTIFACTS);
const spotsFor = (space: Space) => (space === "dome" ? domeSpots(order, O.layout) : corridorSpots(order, O.layout));

const reading = (point: Vec2, ratio: number): HandReading => ({ visible: true, ratio, point, palmPx: 100 });
const GONE: HandReading = { visible: false, ratio: null, point: { x: 0, y: 0 }, palmPx: 100 };
const one = (r: HandReading): HandReadings => ({ Left: GONE, Right: r });
const two = (l: HandReading, r: HandReading): HandReadings => ({ Left: l, Right: r });
const nobody: HandReadings = { Left: GONE, Right: GONE };

const T = (id: TargetId, x: number, y: number, r = 80): ScreenTarget => ({ id, key: targetKey(id), x, y, r });
const DOORS = [T("door:dome", 300, 400), T("door:corridor", 700, 400)];

type Setup = "entrance" | { hall: Space; section?: number } | { view: Space; artifact: number };

/** 원하는 장면까지 옮기고 전환이 끝난 시각을 돌려준다 */
function make(setup: Setup = "entrance") {
  const hooks: { c: MuseumControls | null } = { c: null };
  const flow = new MuseumFlow({ transitionS: O.flow.transitionS, backCooldownS: O.flow.backCooldownS }, (s) =>
    hooks.c?.onSceneChange(s),
  );
  const ball = new Trackball(O.view, { x: 0, y: 0, z: 0, w: 1 });
  const c = new MuseumControls(flow, ball, spotsFor);
  hooks.c = c;
  let t = 0;
  const settle = () => {
    t = flow.readySince();
  };
  if (setup !== "entrance") {
    const space = "hall" in setup ? setup.hall : setup.view;
    flow.enter(space, t);
    settle();
    const section = "hall" in setup ? (setup.section ?? 0) : 0;
    for (let s = 0; s < section; s++) {
      flow.advance(t, O.layout.corridorSections);
      settle();
    }
    if ("view" in setup) {
      flow.select(setup.artifact, t);
      settle();
    }
  }
  return { flow, ball, c, t };
}

interface Frame {
  hands: HandReadings;
  targets?: ScreenTarget[];
}

/** n 프레임 넣는다 (update + step). 출력들과 끝 시각을 돌려준다 */
function feed(c: MuseumControls, t0: number, n: number, mk: (i: number, t: number) => Frame) {
  let last!: ControlOutput;
  const outs: ControlOutput[] = [];
  for (let i = 0; i < n; i++) {
    const t = t0 + i * DT;
    const f = mk(i, t);
    last = c.update({ readings: f.hands, viewport: vp, targets: f.targets ?? [], tS: t });
    outs.push(last);
    c.step(DT);
  }
  return { last, outs, t: t0 + n * DT };
}

/** 그 자리에서 짧게 집었다 편다 (4 프레임 집고 4 프레임 펴기 ≈ 0.27 s) */
function tap(c: MuseumControls, t0: number, p: Vec2, targets: ScreenTarget[] = []) {
  return feed(c, t0, 8, (i) => ({ hands: one(reading(p, i < 4 ? PINCH : OPEN)), targets }));
}

/**
 * 한 손으로 집어 from 에서 to 로 n 프레임 동안 끈 뒤, 그 자리에서 편다.
 * 집기 2 프레임 → 끌기 n 프레임 → 펴기 4 프레임.
 */
function pinchDrag(c: MuseumControls, t0: number, from: Vec2, to: Vec2, n: number, targets: ScreenTarget[] = []) {
  const at = (k: number): Vec2 => ({ x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n });
  const grab = feed(c, t0, 2, () => ({ hands: one(reading(from, PINCH)), targets }));
  const drag = feed(c, grab.t, n, (i) => ({ hands: one(reading(at(i + 1), PINCH)), targets }));
  const let_ = feed(c, drag.t, 4, () => ({ hands: one(reading(to, OPEN)), targets }));
  return { outs: [...grab.outs, ...drag.outs, ...let_.outs], t: let_.t, dragOuts: drag.outs };
}

/** 두 손으로 집어 거리 d0 에서 d1 로 n 프레임 동안 벌리거나 오므린 뒤 둘 다 편다 */
function twoHandPinch(c: MuseumControls, t0: number, d0: number, d1: number, n: number) {
  const pts = (d: number) => [{ x: 500 - d / 2, y: 400 }, { x: 500 + d / 2, y: 400 }] as const;
  const grab = feed(c, t0, 2, () => {
    const [l, r] = pts(d0);
    return { hands: two(reading(l, PINCH), reading(r, PINCH)) };
  });
  const move = feed(c, grab.t, n, (i) => {
    const [l, r] = pts(d0 + ((d1 - d0) * (i + 1)) / n);
    return { hands: two(reading(l, PINCH), reading(r, PINCH)) };
  });
  const let_ = feed(c, move.t, 4, () => {
    const [l, r] = pts(d1);
    return { hands: two(reading(l, OPEN), reading(r, OPEN)) };
  });
  return { outs: [...grab.outs, ...move.outs, ...let_.outs], moveOuts: move.outs, t: let_.t };
}

const front = (q: Quat) => rotateVec(q, { x: 0, y: 0, z: 1 });

function expectQuat(a: Quat, b: Quat, digits = 9) {
  // 같은 회전이면 q 와 −q 둘 다 허용
  const sgn = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z < 0 ? -1 : 1;
  expect(a.x).toBeCloseTo(sgn * b.x, digits);
  expect(a.y).toBeCloseTo(sgn * b.y, digits);
  expect(a.z).toBeCloseTo(sgn * b.z, digits);
  expect(a.w).toBeCloseTo(sgn * b.w, digits);
}

// ── 고르기: 짧게 집었다 놓기 ──────────────────────────────

test("entrance: open hand resting on a door for 5 s does nothing", () => {
  const { flow, c, t } = make();
  feed(c, t, 150, () => ({ hands: one(reading({ x: 300, y: 400 }, OPEN)), targets: DOORS }));
  expect(flow.scene).toEqual({ kind: "entrance" });
});

test("entrance: holding a pinch on a door for 2 s is not a tap", () => {
  const { flow, c, t } = make();
  const r = feed(c, t, 60, () => ({ hands: one(reading({ x: 300, y: 400 }, PINCH)), targets: DOORS }));
  feed(c, r.t, 5, () => ({ hands: one(reading({ x: 300, y: 400 }, OPEN)), targets: DOORS }));
  expect(flow.scene).toEqual({ kind: "entrance" });
});

test("entrance: a short pinch on a door enters that space; on empty space nothing", () => {
  const a = make();
  tap(a.c, a.t, { x: 520, y: 100 }, DOORS);
  expect(a.flow.scene).toEqual({ kind: "entrance" });
  tap(a.c, a.t + 1, { x: 690, y: 410 }, DOORS);
  expect(a.flow.scene).toMatchObject({ kind: "hall", space: "corridor", section: 0 });
});

// 3D 장면이 무거우면 손 인식이 15~20 fps 로 떨어져, 놓기 확정(3 프레임)까지 포함한 보통의 집었다 놓기가 0.5 s 를 넘는다
test("entrance: an unhurried pinch-and-release (≈0.55 s from grab to release) still picks the door", () => {
  const { flow, c, t } = make();
  feed(c, t, 19, (i) => ({ hands: one(reading({ x: 300, y: 400 }, i < 15 ? PINCH : OPEN)), targets: DOORS }));
  expect(flow.scene).toMatchObject({ kind: "hall", space: "dome" });
});

// 엄지·검지 사이 점은 손가락을 모으는 동안 손가락이 움직인 거리의 절반쯤 밀린다
test("entrance: the cursor slipping off the door while the fingers close still picks the door it rested on", () => {
  const { flow, c, t } = make();
  const r = feed(c, t, 5, () => ({ hands: one(reading({ x: 300, y: 400 }, OPEN)), targets: DOORS }));
  tap(c, r.t, { x: 300, y: 495 }, DOORS);
  expect(flow.scene).toMatchObject({ kind: "hall", space: "dome" });
});

test("entrance: a door hovered long before the pinch is not picked by a tap on empty space", () => {
  const { flow, c, t } = make();
  const a = feed(c, t, 5, () => ({ hands: one(reading({ x: 300, y: 400 }, OPEN)), targets: DOORS }));
  const b = feed(c, a.t, 15, () => ({ hands: one(reading({ x: 520, y: 100 }, OPEN)), targets: DOORS }));
  tap(c, b.t, { x: 520, y: 100 }, DOORS);
  expect(flow.scene).toEqual({ kind: "entrance" });
});

test("debug line keeps the last tap judgment so a failed pick says why", () => {
  const { c, t } = make();
  c.locale = "ko";
  const r = feed(c, t, 60, () => ({ hands: one(reading({ x: 520, y: 100 }, PINCH)), targets: DOORS }));
  const e = feed(c, r.t, 5, () => ({ hands: one(reading({ x: 520, y: 100 }, OPEN)), targets: DOORS }));
  expect(e.last.debug).toContain("탭 아님 · 길다");
});

test("hall: a short pinch on a selectable pedestal opens that artifact", () => {
  const { flow, c, t } = make({ hall: "dome" });
  const artifact = selectable("dome", 0, spotsFor("dome"))[0];
  tap(c, t, { x: 500, y: 400 }, [T(`pedestal:${artifact}`, 505, 395)]);
  expect(flow.scene).toEqual({ kind: "view", space: "dome", section: 0, artifact });
});

test("corridor: a short pinch on 'advance' moves one section in", () => {
  const { flow, c, t } = make({ hall: "corridor" });
  tap(c, t, { x: 500, y: 300 }, [T("advance", 500, 300, 40)]);
  expect(flow.scene).toMatchObject({ kind: "hall", space: "corridor", section: 1 });
});

test("hover: the cursor over a target reports it and lights the pick line", () => {
  const { c, t } = make();
  const r = feed(c, t, 3, () => ({ hands: one(reading({ x: 310, y: 390 }, OPEN)), targets: DOORS }));
  expect(r.last.hover?.id).toBe("door:dome");
  expect(r.last.action).toBe("pick");
  expect(r.last.cursors.Right.state).toBe("open");
});

// ── 돔 둘러보기: 집어서 좌우로 끌기 ───────────────────────

test("dome: pinch-drag right turns the view left (yaw down); holding still keeps it", () => {
  const { c, t } = make({ hall: "dome" });
  const yaw0 = c.yaw;
  const r = feed(c, t, 2, () => ({ hands: one(reading({ x: 400, y: 400 }, PINCH)) }));
  const d = feed(c, r.t, 10, (i) => ({ hands: one(reading({ x: 400 + 20 * (i + 1), y: 400 }, PINCH)) }));
  expect(d.last.action).toBe("look");
  const turned = c.yaw;
  expect(turned).toBeLessThan(yaw0 - 0.1);
  feed(c, d.t, 60, () => ({ hands: one(reading({ x: 600, y: 400 }, PINCH)) }));
  expect(c.yaw).toBeCloseTo(turned, 9);
});

test("dome: a quick release keeps turning and then stops; a lost hand does not glide", () => {
  const a = make({ hall: "dome" });
  const r = pinchDrag(a.c, a.t, { x: 300, y: 400 }, { x: 600, y: 400 }, 6);
  const atRelease = a.c.yaw;
  feed(a.c, r.t, 15, () => ({ hands: nobody }));
  const glide = a.c.yaw - atRelease;
  expect(glide).toBeLessThan(-0.05);
  feed(a.c, r.t + 0.5, 90, () => ({ hands: nobody }));
  const settled = a.c.yaw;
  feed(a.c, r.t + 3.5, 30, () => ({ hands: nobody }));
  expect(a.c.yaw).toBeCloseTo(settled, 6);

  const b = make({ hall: "dome" });
  const g = feed(b.c, b.t, 2, () => ({ hands: one(reading({ x: 300, y: 400 }, PINCH)) }));
  const d = feed(b.c, g.t, 6, (i) => ({ hands: one(reading({ x: 300 + 50 * (i + 1), y: 400 }, PINCH)) }));
  const lostAt = b.c.yaw;
  feed(b.c, d.t, 30, () => ({ hands: nobody }));
  expect(b.c.yaw).toBeCloseTo(lostAt, 9);
});

// ── 감상: 한 손 집어 끌어 돌리기, 두 손 벌려 확대, 두 손 오므려 물러나기 ──

test("view: entering resets the trackball to the artifact's initial rotation", () => {
  const { ball } = make({ view: "dome", artifact: 3 });
  expectQuat(ball.orientation, quatFromEulerDeg(ARTIFACTS[3].initialRotationDeg));
  expect(ball.zoom).toBe(1);
});

test("view: pinch-drag right turns the artifact's front toward +x and lights the rotate line", () => {
  const { ball, c, t } = make({ view: "dome", artifact: 0 });
  ball.reset({ x: 0, y: 0, z: 0, w: 1 });
  const r = pinchDrag(c, t, { x: 400, y: 400 }, { x: 520, y: 400 }, 10);
  expect(r.dragOuts.at(-1)!.action).toBe("rotate");
  expect(front(ball.orientation).x).toBeGreaterThan(0.2);
  expect(Math.abs(front(ball.orientation).y)).toBeLessThan(1e-6);
});

test("view: still pinch with ±2 px jitter for 5 s leaves orientation exactly unchanged", () => {
  const { ball, c, t } = make({ view: "dome", artifact: 3 });
  const q0 = ball.orientation;
  feed(c, t, 150, (i) => ({ hands: one(reading({ x: 500 + 2 * Math.sin(i * 1.7), y: 400 }, PINCH)) }));
  expectQuat(ball.orientation, q0);
});

test("view: a quick release flings; a slow drag that stops before letting go does not", () => {
  const a = make({ view: "dome", artifact: 3 });
  const r = pinchDrag(a.c, a.t, { x: 300, y: 400 }, { x: 700, y: 400 }, 6);
  expect(a.ball.spinning).toBe(true);
  feed(a.c, r.t, 60, () => ({ hands: nobody }));
  expect(a.ball.spinning).toBe(false);

  const b = make({ view: "dome", artifact: 3 });
  const g = feed(b.c, b.t, 2, () => ({ hands: one(reading({ x: 300, y: 400 }, PINCH)) }));
  const d = feed(b.c, g.t, 10, (i) => ({ hands: one(reading({ x: 300 + 30 * (i + 1), y: 400 }, PINCH)) }));
  const hold = feed(b.c, d.t, 10, () => ({ hands: one(reading({ x: 600, y: 400 }, PINCH)) }));
  feed(b.c, hold.t, 4, () => ({ hands: one(reading({ x: 600, y: 400 }, OPEN)) }));
  expect(b.ball.spinning).toBe(false);
});

test("view: a grab while the artifact spins only stops it", () => {
  const { ball, c, t } = make({ view: "dome", artifact: 3 });
  const r = pinchDrag(c, t, { x: 300, y: 400 }, { x: 700, y: 400 }, 6);
  expect(ball.spinning).toBe(true);
  feed(c, r.t, 2, () => ({ hands: one(reading({ x: 500, y: 400 }, PINCH)) }));
  expect(ball.spinning).toBe(false);
});

test("view: two hands pinch and spread to double the distance → about 2×; zoom line lit", () => {
  const { ball, c, t } = make({ view: "dome", artifact: 3 });
  const r = twoHandPinch(c, t, 200, 400, 10);
  expect(r.moveOuts.at(-1)!.action).toBe("zoom");
  expect(ball.zoom).toBeGreaterThan(1.8);
  expect(ball.zoom).toBeLessThanOrEqual(O.view.maxZoom);
});

test("view: squeezing two hands below backBelow and letting go goes back to the hall facing that artifact", () => {
  const { flow, c, t } = make({ view: "dome", artifact: 3 });
  const r = twoHandPinch(c, t, 400, 200, 10);
  expect(r.moveOuts.at(-1)!.action).toBe("back");
  expect(r.moveOuts.at(-1)!.backArmed).toBe(true);
  expect(flow.scene).toEqual({ kind: "hall", space: "dome", section: 0, facing: 3 });
  expect(c.yaw).toBeCloseTo(domeYawOf(spotsFor("dome").find((s) => s.artifact === 3)!), 9);
});

test("view: squeezing only to 0.9 and letting go stays in view", () => {
  const { flow, c, t } = make({ view: "dome", artifact: 3 });
  twoHandPinch(c, t, 400, 360, 10);
  expect(flow.scene).toMatchObject({ kind: "view", artifact: 3 });
});

test("view: after zooming in to 2×, squeezing back to 1× does not go back", () => {
  const { flow, ball, c, t } = make({ view: "dome", artifact: 3 });
  const r = twoHandPinch(c, t, 200, 400, 10);
  // 확대 떨림 데드밴드(4%) 때문에 1/1.92 보다 조금 더 오므려야 1× 에 닿는다. 원하는 배율은 1.92 × 0.475 ≈ 0.91 (> 0.85)
  twoHandPinch(c, r.t, 400, 190, 10);
  expect(flow.scene).toMatchObject({ kind: "view" });
  expect(ball.zoom).toBe(1);
});

test("hall: a two-hand squeeze goes back to the entrance; one squeeze moves one step only", () => {
  const { flow, c, t } = make({ view: "dome", artifact: 3 });
  const r = twoHandPinch(c, t, 400, 200, 10);
  expect(flow.scene).toMatchObject({ kind: "hall" });
  // 전환이 끝난 뒤 다시 오므리면 입구로
  twoHandPinch(c, Math.max(r.t, flow.readySince()) + 0.1, 400, 200, 10);
  expect(flow.scene).toEqual({ kind: "entrance" });
});

test("two hands in view never rotate the artifact", () => {
  const { ball, c, t } = make({ view: "dome", artifact: 3 });
  const q0 = ball.orientation;
  // 두 손이 같은 쪽으로 함께 움직임 (거리는 그대로)
  const g = feed(c, t, 2, () => ({ hands: two(reading({ x: 300, y: 400 }, PINCH), reading({ x: 500, y: 400 }, PINCH)) }));
  feed(c, g.t, 10, (i) => ({
    hands: two(reading({ x: 300 + 20 * (i + 1), y: 400 }, PINCH), reading({ x: 500 + 20 * (i + 1), y: 400 }, PINCH)),
  }));
  expectQuat(ball.orientation, q0);
});

// ── 전환 ─────────────────────────────────────────────────

test("a contact that began during the flight cannot act after it; a fresh grab can", () => {
  const { flow, c } = make();
  flow.enter("dome", 0);
  const ready = flow.readySince();
  const artifact = selectable("dome", 0, spotsFor("dome"))[0];
  const ped = [T(`pedestal:${artifact}`, 500, 400)];
  // 비행이 끝나기 직전에 집어 끝난 뒤에 놓는다
  feed(c, ready - 4 * DT, 3, () => ({ hands: one(reading({ x: 500, y: 400 }, PINCH)), targets: ped }));
  feed(c, ready - DT, 5, () => ({ hands: one(reading({ x: 500, y: 400 }, OPEN)), targets: ped }));
  expect(flow.scene).toMatchObject({ kind: "hall" });
  tap(c, ready + 0.3, { x: 500, y: 400 }, ped);
  expect(flow.scene).toMatchObject({ kind: "view", artifact });
});

test("a drag still held when the scene changes (Esc) does nothing in the new scene until a new grab", () => {
  const { flow, c, t } = make({ view: "dome", artifact: 3 });
  const g = feed(c, t, 2, () => ({ hands: one(reading({ x: 300, y: 400 }, PINCH)) }));
  const d = feed(c, g.t, 5, (i) => ({ hands: one(reading({ x: 300 + 20 * (i + 1), y: 400 }, PINCH)) }));
  flow.back(d.t, "key");
  const yaw0 = c.yaw;
  feed(c, flow.readySince(), 10, (i) => ({ hands: one(reading({ x: 400 + 20 * (i + 1), y: 400 }, PINCH)) }));
  expect(c.yaw).toBe(yaw0);
});

test("debug line names the gesture mode and both pinch ratios", () => {
  const { c, t } = make();
  const r = feed(c, t, 3, () => ({ hands: one(reading({ x: 500, y: 400 }, PINCH)) }));
  expect(r.last.debug).toContain("press");
  expect(r.last.debug).toContain("R .20");
  expect(r.last.debug).toContain("L —");
});
