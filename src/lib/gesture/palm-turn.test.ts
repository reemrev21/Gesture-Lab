import { describe, expect, it } from "vitest";
import { PalmTurnDetector, followAngle, palmFacing, type TurnInput, type TurnUpdate } from "./palm-turn";
import { openHand } from "./test-hands";
import type { Vec3 } from "./types";

const DT = 1 / 30;

/** y 축 회전: x' = x cos + z sin, z' = −x sin + z cos */
function rotateY(points: Vec3[], deg: number): Vec3[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return points.map((p) => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }));
}

function at(deg: number, extra: Partial<TurnInput> = {}): TurnInput {
  const f = palmFacing(rotateY(openHand(), deg), "Right")!;
  return { facing: f.facing, lateral: f.lateral, open: true, blocked: false, ...extra };
}

/** 30fps 로 각도 열을 먹이고 모든 결과를 돌려준다 */
class Feeder {
  t = 0;
  readonly det: PalmTurnDetector;
  constructor(det = new PalmTurnDetector()) {
    this.det = det;
  }
  feed(degs: (number | null)[], extra: Partial<TurnInput> = {}): TurnUpdate[] {
    return degs.map((d) => {
      const u = this.det.update(d === null ? null : at(d, extra), this.t);
      this.t += DT;
      return u;
    });
  }
  arm(): void {
    this.feed([0, 0, 0, 0, 0, 0]);
    expect(this.det.phase).toBe("armed");
  }
}

const range = (from: number, to: number, step: number): number[] => {
  const out: number[] = [];
  for (let d = from; step > 0 ? d <= to : d >= to; d += step) out.push(d);
  return out;
};
const repeat = (deg: number, n: number): number[] => Array.from({ length: n }, () => deg);

describe("palmFacing", () => {
  it("open hand facing the camera: Right +1, Left -1", () => {
    expect(palmFacing(openHand(), "Right")!.facing).toBeCloseTo(1);
    expect(palmFacing(openHand(), "Left")!.facing).toBeCloseTo(-1);
  });

  it("facing follows cos of the rotation and lateral its sin", () => {
    const f = palmFacing(rotateY(openHand(), 60), "Right")!;
    expect(f.facing).toBeCloseTo(0.5, 2);
    expect(f.lateral).toBeCloseTo(Math.sin(Math.PI / 3), 2);
  });

  it("degenerate hand gives null", () => {
    const flat = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
    expect(palmFacing(flat, "Right")).toBeNull();
  });
});

describe("followAngle", () => {
  it("followAngle pulls in the dead zone", () => {
    expect(followAngle(30)).toBe(0);
    expect(followAngle(45)).toBe(0);
    expect(followAngle(67.5)).toBeCloseTo(45);
    expect(followAngle(90)).toBe(90);
    expect(followAngle(100)).toBe(100);
  });
});

describe("PalmTurnDetector", () => {
  it("arms after armHoldS facing the camera", () => {
    const f = new Feeder();
    const us = f.feed([0, 0, 0, 0]);
    expect(us[2].phase).toBe("idle");
    expect(us[3].phase).toBe("armed");
    expect(us[3].side).toBe(1);
  });

  it("does not turn without arming", () => {
    const f = new Feeder();
    const us = f.feed([...repeat(70, 5), ...range(70, 120, 10)]);
    expect(us.every((u) => u.phase === "idle" && u.flip === null && u.outcome === null)).toBe(true);
  });

  it("turns past 45° and flips past 100° with dir from lateral", () => {
    for (const sign of [1, -1]) {
      const f = new Feeder();
      f.arm();
      const us = f.feed(range(0, 150 * sign, 10 * sign));
      const turning = us.findIndex((u) => u.phase === "turning");
      const flipped = us.findIndex((u) => u.flip !== null);
      expect(turning).toBeGreaterThan(0);
      expect(flipped).toBeGreaterThan(turning);
      expect(us[flipped].flip).toEqual({ dir: sign });
      expect(us[flipped].outcome?.verdict).toBe("flip");
      expect(us[flipped].phase).toBe("idle");
      expect(Math.sign(us[turning].angle) === sign || us[turning].angle === 0).toBe(true);
      expect(us.filter((u) => u.flip).length).toBe(1);
    }
  });

  it("angle follows the hand while turning", () => {
    const f = new Feeder();
    f.arm();
    const us = f.feed(range(0, 90, 10));
    const last = us[us.length - 1];
    expect(last.phase).toBe("turning");
    expect(last.angle).toBeGreaterThan(30);
    expect(last.angle).toBeLessThanOrEqual(90);
  });

  it("returning before 100° is abort with maxAngle", () => {
    const f = new Feeder();
    f.arm();
    const us = f.feed([...range(0, 80, 10), ...repeat(80, 6), ...range(70, 0, -10), 0, 0]);
    const outs = us.filter((u) => u.outcome).map((u) => u.outcome!);
    expect(outs).toHaveLength(1);
    expect(outs[0].verdict).toBe("abort");
    expect(outs[0].maxAngle).toBeGreaterThan(75);
    expect(outs[0].maxAngle).toBeLessThan(85);
    expect(f.det.phase).toBe("armed");
  });

  it("staying tilted longer than timeoutS is timeout", () => {
    const f = new Feeder();
    f.arm();
    const us = f.feed(repeat(70, Math.ceil(2.2 / DT)));
    const outs = us.filter((u) => u.outcome).map((u) => u.outcome!);
    expect(outs).toHaveLength(1);
    expect(outs[0].verdict).toBe("timeout");
    expect(outs[0].durationS).toBeGreaterThan(2);
    expect(f.det.phase).toBe("idle");
  });

  it("blocked hand neither arms nor starts turning", () => {
    const f = new Feeder();
    f.feed(repeat(0, 6), { blocked: true });
    expect(f.det.phase).toBe("idle");
    f.arm();
    f.feed([0], { blocked: true });
    expect(f.det.phase).toBe("idle");
  });

  it("closed hand does not arm and armed hand closing goes idle", () => {
    const f = new Feeder();
    f.feed(repeat(0, 6), { open: false });
    expect(f.det.phase).toBe("idle");
    f.arm();
    f.feed([0], { open: false });
    expect(f.det.phase).toBe("idle");
  });

  it("turning ignores open", () => {
    const f = new Feeder();
    f.arm();
    f.feed(range(0, 60, 10));
    expect(f.det.phase).toBe("turning");
    f.feed([60, 60, 60], { open: false });
    expect(f.det.phase).toBe("turning");
  });

  it("after flip the hand finishing its turn records nothing", () => {
    const f = new Feeder();
    f.arm();
    const us = f.feed([...range(0, 180, 10), ...repeat(180, 10)]);
    expect(us.filter((u) => u.flip).length).toBe(1);
    const outs = us.filter((u) => u.outcome).map((u) => u.outcome!.verdict);
    expect(outs).toEqual(["flip"]);
    const last = us[us.length - 1];
    expect(last.phase).toBe("armed");
    expect(last.side).toBe(-1);
  });

  it("can flip back from the back of the hand", () => {
    const f = new Feeder();
    f.arm();
    f.feed([...range(0, 180, 10), ...repeat(180, 10)]);
    const us = f.feed(range(180, 0, -10));
    expect(us.filter((u) => u.flip).length).toBe(1);
  });

  it("short loss during turning keeps the turn", () => {
    const f = new Feeder();
    f.arm();
    const before = f.feed(range(0, 70, 10));
    expect(f.det.phase).toBe("turning");
    const angle = before[before.length - 1].angle;
    const lost = f.feed([null, null, null]);
    expect(lost.every((u) => u.phase === "turning" && u.angle === angle)).toBe(true);
    f.feed([70]);
    expect(f.det.phase).toBe("turning");
    const longLoss = f.feed(repeat(0, 8).map(() => null));
    expect(longLoss[longLoss.length - 1].phase).toBe("idle");
    expect(longLoss.every((u) => u.outcome === null)).toBe(true);
  });

  it("losing an armed hand goes idle at once", () => {
    const f = new Feeder();
    f.arm();
    f.feed([null]);
    expect(f.det.phase).toBe("idle");
  });
});
