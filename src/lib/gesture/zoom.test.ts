import { describe, expect, it } from "vitest";
import {
  DEFAULT_ZOOM_OPTIONS,
  ZoomTracker,
  handDistance,
  percentileBand,
  type ZoomFrame,
  type ZoomInput,
} from "./zoom";

const DT = 33; // 30fps
const VIDEO = { width: 1000, height: 1000 };
/** 테스트는 필터 지연 없이 본다 */
const NO_FILTER = { minCutoff: 1e6, beta: 0, dCutoff: 1e6 };
const make = (o: Partial<typeof DEFAULT_ZOOM_OPTIONS> = {}) => new ZoomTracker({ distanceFilter: NO_FILTER, ...o });

type H = [x: number, y: number, ratio: number] | null;
const OPEN = 0.8;
const CLOSED = 0.2;
function input(L: H, R: H, duplicate = false): ZoomInput {
  const h = (v: H) =>
    v ? { visible: true, norm: { x: v[0], y: v[1] }, pinchRatio: v[2] } : { visible: false, norm: null, pinchRatio: null };
  return { Left: h(L), Right: h(R), duplicate };
}
/** 프레임 열을 33ms 간격으로 먹이고 마지막 결과를 돌려준다. t0 로 이어서 먹일 수 있다 */
function feed(t: ZoomTracker, frames: ZoomInput[], t0 = 0): ZoomFrame {
  let f = t.update(frames[0], VIDEO, t0);
  for (let i = 1; i < frames.length; i++) f = t.update(frames[i], VIDEO, t0 + i * DT);
  return f;
}
const rep = (f: ZoomInput, n: number) => Array.from({ length: n }, () => f);
/** 두 손이 x 축으로 d 만큼 떨어져 집게를 잡은 프레임 */
const grab = (d: number) => input([0.5 - d / 2, 0.5, CLOSED], [0.5 + d / 2, 0.5, CLOSED]);
/** 같은 간격으로 손을 편 프레임 */
const open = (d: number) => input([0.5 - d / 2, 0.5, OPEN], [0.5 + d / 2, 0.5, OPEN]);

describe("handDistance", () => {
  it("영상 폭 기준이고 세로는 종횡비로 보정한다", () => {
    expect(handDistance({ x: 0, y: 0 }, { x: 1, y: 0 }, { width: 1280, height: 720 })).toBeCloseTo(1);
    expect(handDistance({ x: 0, y: 0 }, { x: 0, y: 1 }, { width: 1280, height: 720 })).toBeCloseTo(720 / 1280);
  });
});

describe("percentileBand", () => {
  it("3개 미만이면 없다", () => {
    expect(percentileBand([0.1, 0.2])).toBeNull();
  });

  it("10~90 백분위를 선형 보간한다", () => {
    const b = percentileBand([0.5, 0.1, 0.3, 0.2, 0.4])!;
    expect(b[0]).toBeCloseTo(0.14);
    expect(b[1]).toBeCloseTo(0.46);
  });

  it("모두 같은 값이면 폭 0 인 띠", () => {
    expect(percentileBand([0.2, 0.2, 0.2])).toEqual([0.2, 0.2]);
  });
});

describe("ZoomTracker 배율", () => {
  it("두 손이 보여도 집게가 아니면 배율이 변하지 않는다", () => {
    const f = feed(make(), [...rep(open(0.2), 3), ...rep(open(0.4), 3)]);
    expect(f.grabbing).toBe(false);
    expect(f.scale).toBe(1);
    expect(f.distance).toBeCloseTo(0.4);
  });

  it("잡은 뒤 거리가 2배면 배율도 2배", () => {
    const f = feed(make(), [...rep(grab(0.2), 3), ...rep(grab(0.4), 2)]);
    expect(f.grabbing).toBe(true);
    expect(f.scale).toBeCloseTo(2);
  });

  it("4에서 잘리고, 잘린 뒤 모으면 바로 작아진다", () => {
    const t = make();
    let f = feed(t, [...rep(grab(0.1), 3), ...rep(grab(0.8), 2)]);
    expect(f.scale).toBe(4);
    f = feed(t, [grab(0.4)], 10_000);
    expect(f.scale).toBeCloseTo(2);
  });

  it("1 아래로는 내려가지 않는다", () => {
    expect(feed(make(), [...rep(grab(0.4), 3), ...rep(grab(0.1), 2)]).scale).toBe(1);
  });

  it("놓으면 배율이 유지되고 두 손이 보여도 변하지 않는다", () => {
    const f = feed(make(), [
      ...rep(grab(0.2), 3),
      ...rep(grab(0.4), 2),
      ...rep(open(0.4), 3),
      ...rep(open(0.1), 3),
    ]);
    expect(f.grabbing).toBe(false);
    expect(f.scale).toBeCloseTo(2);
  });

  it("멀리서 다시 잡아도 첫 프레임 배율이 그대로다", () => {
    const t = make();
    feed(t, [...rep(grab(0.2), 3), ...rep(grab(0.4), 2), ...rep(open(0.4), 3)]);
    const f = feed(t, rep(grab(0.1), 3), 10_000);
    expect(f.grabbing).toBe(true);
    expect(f.scale).toBeCloseTo(2);
    expect(feed(t, [grab(0.2)], 20_000).scale).toBeCloseTo(4);
  });

  it("붙은 채로 잡으면 dMin 으로 보호한다", () => {
    const f = feed(make(), [...rep(grab(0), 3), ...rep(grab(0.1), 2)]);
    expect(Number.isFinite(f.scale)).toBe(true);
    expect(f.scale).toBeCloseTo(2); // 0.1 / 0.05
  });

  it("영상 크기가 0 이면 거리가 없다", () => {
    const f = make().update(grab(0.2), { width: 0, height: 0 }, 0);
    expect(f.distance).toBeNull();
    expect(f.scale).toBe(1);
    expect(f.grabbing).toBe(false);
  });

  it("손별 집게 상태와 비율을 낸다", () => {
    const f = feed(make(), rep(input([0.3, 0.5, CLOSED], null), 3));
    expect(f.byHand.Left).toEqual({ pinched: true, ratio: CLOSED });
    expect(f.byHand.Right).toEqual({ pinched: false, ratio: null });
  });
});

describe("ZoomTracker 기록", () => {
  it("두 손이 보이다 한 손만 남으면 끊김, 거리는 직전 거리", () => {
    const f = feed(make(), [...rep(open(0.3), 3), input([0.35, 0.5, OPEN], null)]);
    expect(f.records).toEqual([{ kind: "drop", distance: expect.closeTo(0.3), t: 3 * DT }]);
    expect(f.counts).toEqual({ drop: 1, duplicate: 0, flicker: 0, total: 1 });
  });

  it("기록 거리는 필터를 거치지 않은 직전 프레임의 실제 거리다", () => {
    // 거의 멈춘 필터(0.01Hz): 0.2 에서 시작해 0.6 으로 벌려도 필터 값은 0.2 근처에 머문다
    const t = new ZoomTracker({ distanceFilter: { minCutoff: 0.01, beta: 0, dCutoff: 1 } });
    const f = feed(t, [grab(0.2), grab(0.2), grab(0.6), input(null, [0.8, 0.5, CLOSED])]);
    expect(f.records).toHaveLength(1);
    expect(f.records[0].kind).toBe("drop");
    expect(f.records[0].distance).toBeCloseTo(0.6);
  });

  it("두 손이 함께 사라지면 끊김이 아니다", () => {
    expect(feed(make(), [...rep(open(0.3), 3), input(null, null)]).records).toHaveLength(0);
  });

  it("가장자리에서 사라진 손은 끊김으로 세지 않는다", () => {
    const f = feed(make(), [...rep(input([0.05, 0.5, OPEN], [0.6, 0.5, OPEN]), 3), input(null, [0.6, 0.5, OPEN])]);
    expect(f.records).toHaveLength(0);
  });

  it("같은 손 분류는 거리와 함께 기록한다", () => {
    const f = feed(make(), [
      ...rep(open(0.3), 3),
      input(null, [0.5, 0.5, OPEN], true),
      input(null, [0.5, 0.5, OPEN], true),
    ]);
    expect(f.records.map((r) => r.kind)).toEqual(["duplicate"]);
    expect(f.records[0].distance).toBeCloseTo(0.3);
  });

  it("같은 손과 끊김이 한 프레임에 겹치면 같은 손만 남는다", () => {
    const f = feed(make(), [...rep(open(0.3), 3), input([0.35, 0.5, OPEN], null, true)]);
    expect(f.records.map((r) => r.kind)).toEqual(["duplicate"]);
  });

  it("거리 없이 같은 손이 되면 기록하지 않는다", () => {
    const f = feed(make(), [input(null, [0.5, 0.5, OPEN]), input(null, [0.5, 0.5, OPEN], true)]);
    expect(f.records).toHaveLength(0);
  });

  it("잡는 중 놓았다가 300ms 안에 다시 잡으면 깜빡임", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    // 왼손만 벌렸다(놓임) 두 프레임 → 다시 집게 두 프레임 (총 4 프레임 = 132ms)
    const f = feed(t, [...rep(input([0.35, 0.5, OPEN], [0.65, 0.5, CLOSED]), 2), ...rep(grab(0.3), 2)], 3 * DT);
    expect(f.records.map((r) => r.kind)).toEqual(["flicker"]);
    expect(f.records[0].distance).toBeCloseTo(0.3);
    expect(f.grabbing).toBe(true);
  });

  it("300ms 를 넘겨 다시 잡으면 깜빡임이 아니다", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    feed(t, rep(input([0.35, 0.5, OPEN], [0.65, 0.5, CLOSED]), 2), 3 * DT);
    const f = feed(t, rep(grab(0.3), 2), 3 * DT + 400);
    expect(f.records).toHaveLength(0);
  });

  it("사라져서 놓인 것은 깜빡임이 아니다", () => {
    const t = make();
    feed(t, rep(grab(0.3), 3));
    // 왼손이 유예(300ms)보다 오래 사라짐 → lost. 거리 0.3 에서 사라졌으니 끊김 1개만
    feed(t, rep(input(null, [0.65, 0.5, CLOSED]), 12), 3 * DT);
    const f = feed(t, rep(grab(0.3), 3), 3 * DT + 12 * DT);
    expect(f.records.map((r) => r.kind)).toEqual(["drop"]);
    expect(f.scale).toBe(1);
  });

  it("기록은 200개까지만 남기고 total 은 계속 센다", () => {
    const t = make();
    for (let i = 0; i < 205; i++) {
      t.update(open(0.3), VIDEO, i * 2 * DT);
      t.update(input([0.35, 0.5, OPEN], null), VIDEO, (i * 2 + 1) * DT);
    }
    const f = t.update(input(null, null), VIDEO, 500 * DT);
    expect(f.records).toHaveLength(200);
    expect(f.counts.total).toBe(205);
  });

  it("reset 으로 기록·배율·잡음이 모두 지워진다", () => {
    const t = make();
    feed(t, [...rep(grab(0.2), 3), ...rep(grab(0.4), 2), input([0.3, 0.5, CLOSED], null)]);
    t.reset();
    const f = t.update(input(null, null), VIDEO, 10_000);
    expect(f.scale).toBe(1);
    expect(f.grabbing).toBe(false);
    expect(f.distance).toBeNull();
    expect(f.records).toEqual([]);
    expect(f.counts).toEqual({ drop: 0, duplicate: 0, flicker: 0, total: 0 });
    expect(f.byHand.Left.pinched).toBe(false);
  });
});
