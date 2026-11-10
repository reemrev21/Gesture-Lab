import { describe, expect, it } from "vitest";
import { landsDeep, solveLaunch, solveServe, solveServeDeep } from "./aim";
import { TT } from "./constants";
import { simulate, stepBall, type Ball } from "./physics";
import { v3, type Vec3 } from "./vec";

function firstBounce(p: Vec3, v: Vec3, w: Vec3) {
  const { events } = simulate({ p, v, w }, 3, (e) => e.type === "table");
  const t = events.find((e) => e.type === "table");
  if (!t || t.type !== "table") throw new Error("no bounce");
  return t.p;
}

describe("solveLaunch", () => {
  const from = v3(0, 1.0, 1.37);
  const target = { x: 0.3, z: -0.8 };
  const spins: [string, Vec3][] = [
    ["무회전", v3(0, 0, 0)],
    ["톱스핀", v3(-150, 0, 0)],
    ["백스핀", v3(150, 0, 0)],
  ];
  for (const [name, w] of spins) {
    it(`${name} 공의 첫 바운드가 목표 2cm 이내`, () => {
      const v = solveLaunch(from, target, 8, w);
      expect(v).not.toBeNull();
      expect(Math.hypot(v!.x, v!.y, v!.z)).toBeCloseTo(8, 6);
      const p = firstBounce(from, v!, w);
      expect(Math.hypot(p.x - target.x, p.z - target.z)).toBeLessThan(0.02);
    });
  }

  it("대 밖 목표도 노린다 (테이블 높이를 지나는 점이 목표)", () => {
    const w = v3(-100, 0, 0);
    const v = solveLaunch(from, { x: 0, z: -1.55 }, 12, w);
    expect(v).not.toBeNull();
    const b = { p: { ...from }, v: { ...v! }, w: { ...w } };
    let hit: Vec3 | null = null;
    for (let i = 0; i < 720 && !hit; i++) {
      const prevY = b.p.y;
      const prevZ = b.p.z;
      const ev = stepBall(b, TT.dt);
      expect(ev.some((e) => e.type === "table")).toBe(false);
      const top = TT.table.top + TT.ball.r;
      if (prevY >= top && b.p.y < top) hit = v3(0, top, prevZ + ((b.p.z - prevZ) * (prevY - top)) / (prevY - b.p.y));
    }
    expect(hit).not.toBeNull();
    expect(Math.abs(hit!.z + 1.55)).toBeLessThan(0.02);
  });

  it("속력이 모자라면 null", () => {
    expect(solveLaunch(from, { x: 0, z: -1.3 }, 2, v3(0, 0, 0))).toBeNull();
  });
});

describe("solveServe", () => {
  it("첫 바운드를 서버 쪽 z=0.8 에 맞춘다", () => {
    const from = v3(0.2, 0.95, 1.5);
    const w = v3(-80, 0, 0);
    const v = solveServe(from, { x: 0.1, z: 0.8 }, 5, w);
    expect(v).not.toBeNull();
    const p = firstBounce(from, v!, w);
    expect(Math.hypot(p.x - 0.1, p.z - 0.8)).toBeLessThan(0.02);
  });
});

describe("solveServeDeep", () => {
  for (const [name, w] of [["무회전", v3(0, 0, 0)], ["톱스핀", v3(-100, 0, 0)], ["백스핀", v3(100, 0, 0)]] as const) {
    it(`${name}: 첫 바운드 내 쪽, 둘째 바운드 상대 쪽 목표 깊이`, () => {
      const from = v3(0.2, 1.0, 1.5);
      const r = solveServeDeep(from, { x: 0.1, z: 1.0 }, -0.8, w);
      expect(r).not.toBeNull();
      const seq = simulate({ p: from, v: r!.v, w }, 3, () => false).events.filter((e) => !(e.type === "net" && e.cord));
      expect(seq[0].type === "table" && seq[0].side).toBe("player");
      expect(seq[1].type === "table" && seq[1].side).toBe("opp");
      expect(Math.abs(seq[1].p.z + 0.8)).toBeLessThan(0.05);
      expect(r!.speed).toBeCloseTo(Math.hypot(r!.v.x, r!.v.y, r!.v.z), 6);
    });
  }
});

describe("landsDeep", () => {
  it("네트 근처 짧은 백스핀 공은 false", () => {
    const ball: Ball = { p: v3(0, 0.98, -0.3), v: v3(0, 0.3, 1.6), w: v3(-150, 0, 0) };
    expect(landsDeep(ball, "player")).toBe(false);
  });
  it("보통 드라이브는 true", () => {
    const ball: Ball = { p: v3(0, 1.0, -1.6), v: v3(0, 1.2, 8), w: v3(100, 0, 0) };
    expect(landsDeep(ball, "player")).toBe(true);
  });
  it("상대 쪽에 먼저 떨어지면 false", () => {
    const ball: Ball = { p: v3(0, 1.0, -1.6), v: v3(0, 0, 3), w: v3(0, 0, 0) };
    expect(landsDeep(ball, "player")).toBe(false);
  });
});
