import { describe, expect, it } from "vitest";
import { TT } from "./constants";
import { bounceTable, simulate, stepBall, type Ball, type PhysEvent } from "./physics";
import { v3 } from "./vec";

const ball = (p: [number, number, number], v: [number, number, number], w: [number, number, number] = [0, 0, 0]): Ball => ({
  p: v3(...p),
  v: v3(...v),
  w: v3(...w),
});

function firstTable(b: Ball): Extract<PhysEvent, { type: "table" }> {
  const { events } = simulate(b, 2, (e) => e.type === "table");
  const e = events.find((x) => x.type === "table");
  if (!e || e.type !== "table") throw new Error("no table bounce");
  return e;
}

describe("공 물리", () => {
  it("무회전 공은 상대 쪽에 떨어진다", () => {
    expect(firstTable(ball([0, 1.0, 1.2], [0, 1, -6])).side).toBe("opp");
  });

  it("톱스핀은 무회전보다 짧게, 백스핀은 길게 간다", () => {
    const flat = firstTable(ball([0, 1.0, 1.2], [0, 1, -6])).p.z;
    const top = firstTable(ball([0, 1.0, 1.2], [0, 1, -6], [-150, 0, 0])).p.z;
    const back = firstTable(ball([0, 1.0, 1.2], [0, 1, -6], [150, 0, 0])).p.z;
    expect(top).toBeGreaterThan(flat + 0.03);
    expect(back).toBeLessThan(flat - 0.03);
  });

  it("바운드는 수직 속도를 e 배로 뒤집는다", () => {
    const b = ball([0, TT.table.top + TT.ball.r, 0.5], [0, -3, 0]);
    bounceTable(b);
    expect(b.v.y).toBeCloseTo(3 * TT.bounce.e, 6);
  });

  it("0.3m 에서 떨어뜨리면 튀어 오른 높이 비는 e² 에 공기저항 손실만큼 작다", () => {
    const b = ball([0, TT.table.top + TT.ball.r + 0.3, 0.5], [0, 0, 0]);
    let maxAfter = 0;
    let bounced = false;
    for (let i = 0; i < 240; i++) {
      const ev = stepBall(b, TT.dt);
      if (ev.some((e) => e.type === "table")) bounced = true;
      if (bounced) maxAfter = Math.max(maxAfter, b.p.y - TT.ball.r - TT.table.top);
    }
    const ratio = maxAfter / 0.3;
    expect(ratio).toBeGreaterThan(0.68);
    expect(ratio).toBeLessThan(TT.bounce.e ** 2);
  });

  it("바운드 뒤 수평 속도: 톱스핀은 무회전보다 빠르고 백스핀은 느리다", () => {
    const after = (w: [number, number, number]) => {
      const b = ball([0, TT.table.top + TT.ball.r, -0.5], [0, -4, -4], w);
      bounceTable(b);
      return -b.v.z;
    };
    const flat = after([0, 0, 0]);
    expect(after([-150, 0, 0])).toBeGreaterThan(flat + 0.1);
    expect(after([150, 0, 0])).toBeLessThan(flat - 0.1);
  });

  it("사이드스핀 공은 w × v 방향(−x)으로 휜다", () => {
    expect(firstTable(ball([0, 1.0, 1.2], [0, 1, -6], [0, 100, 0])).p.x).toBeLessThan(-0.01);
  });

  it("30m/s 공도 네트를 뚫지 않는다", () => {
    const { events } = simulate(ball([0, TT.table.top + 0.05, 0.5], [0, 0, -30]), 0.1);
    expect(events.filter((e) => e.type === "net")).toHaveLength(1);
  });

  it("플레이어 끝선을 바깥으로 지나면 cross 이벤트가 한 번", () => {
    const { events } = simulate(ball([0, 1.0, 0], [0, 0.5, 6]), 0.5);
    const cross = events.filter((e) => e.type === "cross");
    expect(cross).toHaveLength(1);
    expect(cross[0].type === "cross" && cross[0].plane).toBe("player");
  });

  it("중력은 실제 값", () => {
    expect(TT.air.g).toBe(9.81);
  });
});
