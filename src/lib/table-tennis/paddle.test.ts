import { describe, expect, it } from "vitest";
import type { HandSample } from "@/lib/frame";
import { INPUT } from "./constants";
import { PaddleHandReader, PaddleTracker, toPlane } from "./paddle";

const VIDEO = { width: 1280, height: 720 };
const DT = 1 / 30;

describe("toPlane", () => {
  it("영역 모서리 → 타격면 모서리 (거울)", () => {
    expect(toPlane({ x: 0.15, y: 0.15 })).toEqual({ x: INPUT.plane.xMax, y: INPUT.plane.yMax });
    const p = toPlane({ x: 0.85, y: 0.85 });
    expect(p.x).toBeCloseTo(INPUT.plane.xMin, 9);
    expect(p.y).toBeCloseTo(INPUT.plane.yMin, 9);
  });
  it("범위 밖은 자른다", () => {
    expect(toPlane({ x: -1, y: 2 })).toEqual({ x: INPUT.plane.xMax, y: INPUT.plane.yMin });
  });
});

describe("PaddleHandReader", () => {
  const hand = (handedness: "Left" | "Right", x: number, score = 0.9): HandSample => ({
    landmarks: Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0, visibility: 1 })),
    world: Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0, visibility: 1 })),
    handedness,
    score,
  });
  const { handoffS } = INPUT.hands;
  const expectRead = (got: { pt: { x: number }; switched: boolean } | null, x: number, switched: boolean) => {
    expect(got?.pt.x).toBeCloseTo(x, 9);
    expect(got?.switched).toBe(switched);
  };

  it("아무 손도 안 보이면 null, 처음 보인 손이 라켓", () => {
    const r = new PaddleHandReader();
    expect(r.read([], 0)).toBeNull();
    expect(r.hand).toBeNull();
    expectRead(r.read([hand("Left", 0.3)], DT), 0.3, false);
    expect(r.hand).toBe("Left");
  });
  it("처음에 두 손이 함께 보이면 오른손", () => {
    const r = new PaddleHandReader();
    expect(r.read([hand("Left", 0.2), hand("Right", 0.7)], 0)?.pt.x).toBeCloseTo(0.7, 9);
    expect(r.hand).toBe("Right");
  });
  it("라켓 손이 보이는 동안은 다른 손이 같이 보여도 그대로", () => {
    const r = new PaddleHandReader();
    r.read([hand("Right", 0.7)], 0);
    expect(r.read([hand("Left", 0.2), hand("Right", 0.72)], DT)?.pt.x).toBeCloseTo(0.72, 9);
    expect(r.read([hand("Left", 0.2, 0.99), hand("Right", 0.74, 0.5)], 2 * DT)?.pt.x).toBeCloseTo(0.74, 9);
    expect(r.hand).toBe("Right");
  });
  it("라켓 손만 보이다 좌우 라벨이 한 프레임 뒤바뀌어도 이어 간다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Right", 0.7)], 0);
    expect(r.read([hand("Left", 0.71)], DT)?.pt.x).toBeCloseTo(0.71, 9);
    expect(r.read([hand("Right", 0.72)], 2 * DT)?.pt.x).toBeCloseTo(0.72, 9);
    expect(r.hand).toBe("Right");
  });
  it("두 손의 라벨이 서로 바뀌어도 위치로 라켓 손을 잇는다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Left", 0.2), hand("Right", 0.7)], 0);
    expect(r.read([hand("Right", 0.2), hand("Left", 0.71)], DT)?.pt.x).toBeCloseTo(0.71, 9);
    expect(r.hand).toBe("Right");
  });
  it("라켓 손이 잠깐(유예 안) 안 보이면 null — 쉬는 손이 가져가지 않는다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Left", 0.2), hand("Right", 0.7)], 0);
    expect(r.read([hand("Left", 0.2)], DT)).toBeNull();
    expect(r.read([hand("Left", 0.2)], handoffS - DT)).toBeNull();
    expect(r.read([hand("Left", 0.2), hand("Right", 0.6)], handoffS - DT / 2)?.pt.x).toBeCloseTo(0.6, 9);
    expect(r.hand).toBe("Right");
  });
  it("라켓 손이 유예 넘게 안 보이고 다른 손이 보이면 그 손으로 넘긴다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Left", 0.2), hand("Right", 0.7)], 0);
    expectRead(r.read([hand("Left", 0.2)], handoffS), 0.2, true);
    expect(r.hand).toBe("Left");
    // 넘긴 뒤에는 원래 손이 다시 보여도 새 손이 라켓
    expectRead(r.read([hand("Left", 0.22), hand("Right", 0.7)], handoffS + DT), 0.22, false);
    expect(r.hand).toBe("Left");
  });
  it("손을 다 내렸다가 다른 손만 들어도 넘긴다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Right", 0.7)], 0);
    expect(r.read([], 0.2)).toBeNull();
    expect(r.read([hand("Left", 0.3)], 1)?.switched).toBe(true);
    expect(r.hand).toBe("Left");
  });
  it("오래 안 보이던 라켓 손은 라벨로 다시 찾는다", () => {
    const r = new PaddleHandReader();
    r.read([hand("Right", 0.7)], 0);
    expect(r.read([], 0.2)).toBeNull();
    expectRead(r.read([hand("Right", 0.4)], 1), 0.4, false);
    expect(r.hand).toBe("Right");
  });
});

/** 짧은 변/초 speed 로 y 방향(dirY 부호) 이동하는 표본 열을 먹인다 */
function feed(t: PaddleTracker, start: { x: number; y: number; t: number }, speeds: number[], dirY = 1) {
  const { x } = start;
  let { y, t: tS } = start;
  const out: { started: boolean; swinging: boolean }[] = [];
  for (const s of speeds) {
    y += dirY * s * DT; // 짧은 변이 높이(720)라 정규화 y 이동 = speed·dt
    tS += DT;
    t.update({ x, y }, tS, tS * 1000, VIDEO);
    out.push({ started: t.started, swinging: t.swinging });
  }
  return { out, end: { x, y, t: tS } };
}

describe("PaddleTracker", () => {
  it("1.2 로 시작(1번), 0.7 유지, 0.4 해제", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.2 }, 0, 0, VIDEO);
    expect(t.visible).toBe(true);
    const { out } = feed(t, { x: 0.5, y: 0.2, t: 0 }, [1.2, 1.2, 0.7, 0.7, 0.4]);
    expect(out.filter((o) => o.started)).toHaveLength(1);
    expect(out.map((o) => o.swinging)).toEqual([true, true, true, true, false]);
  });

  it("스윙 중 swing 은 최근 평균, speedNorm 0~1", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.2 }, 0, 0, VIDEO);
    feed(t, { x: 0.5, y: 0.2, t: 0 }, [2.5, 2.5, 2.5]);
    expect(t.swing?.speed).toBeCloseTo(2.5, 3);
    expect(t.swing?.speedNorm).toBeCloseTo((2.5 - 1) / (4 - 1), 3);
    expect(t.swing?.dir.y).toBeCloseTo(1, 3);
  });

  it("위로 빠르게 움직이면 dir.y < 0", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.8 }, 0, 0, VIDEO);
    feed(t, { x: 0.5, y: 0.8, t: 0 }, [2, 2], -1);
    expect(t.swing!.dir.y).toBeLessThan(-0.9);
  });

  it("0.3초 끊긴 뒤 첫 표본은 스윙이 아니다", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.2 }, 0, 0, VIDEO);
    t.update({ x: 0.5, y: 0.5 }, 0.3, 300, VIDEO);
    expect(t.swinging).toBe(false);
    expect(t.started).toBe(false);
  });

  it("점프는 무시", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.1 }, 0, 0, VIDEO);
    t.update({ x: 0.5, y: 0.6 }, DT, DT * 1000, VIDEO); // 0.5 짧은 변 > jumpFrac
    expect(t.swinging).toBe(false);
  });

  it("손이 사라지면 visible false, 스윙 해제", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.2 }, 0, 0, VIDEO);
    feed(t, { x: 0.5, y: 0.2, t: 0 }, [2, 2]);
    t.update(null, 0.2, 200, VIDEO);
    expect(t.visible).toBe(false);
    expect(t.swinging).toBe(false);
    expect(t.swing).toBeNull();
  });

  it("pos 는 타격면 범위 안", () => {
    const t = new PaddleTracker();
    t.update({ x: 0.5, y: 0.5 }, 0, 0, VIDEO);
    expect(t.pos.x).toBeCloseTo(0, 6);
    expect(t.pos.y).toBeCloseTo((INPUT.plane.yMin + INPUT.plane.yMax) / 2, 6);
  });
});
