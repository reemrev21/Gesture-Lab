import { describe, expect, it } from "vitest";
import { landsDeep } from "./aim";
import { Opponent } from "./ai";
import { DIFF, OPP_MAX_CROSS_X, type Difficulty } from "./constants";
import { simulate, type Ball, type PhysEvent } from "./physics";
import { mulberry32 } from "./rng";
import { v3 } from "./vec";

const DIFFS: Difficulty[] = ["easy", "normal", "hard"];

/** 상대 끝선(z=−1.37)에 막 닿은, 상대 쪽에 한 번 튄 공 */
const incoming = (w: [number, number, number] = [0, 0, 0], speed = 7): Ball => ({
  p: v3(0.1, 1.0, -1.37),
  v: v3(0, 0.5, -speed),
  w: v3(...w),
});

/** 첫 의미 있는 사건: 네트 막힘/자기(상대) 쪽 바운드는 "net", 플레이어 쪽 바운드 "in", 그 밖 "out" */
function outcome(b: Ball): "net" | "in" | "out" {
  const stop = (e: PhysEvent) => !(e.type === "net" && e.cord);
  const e = simulate(b, 3, stop).events.find(stop);
  if (e?.type === "net") return "net";
  if (e?.type === "table") return e.side === "player" ? "in" : "net";
  return "out";
}

describe("Opponent 리턴", () => {
  for (const d of DIFFS) {
    it(`${d}: 정상 리턴은 1000회 모두 플레이어 타격면까지 닿는다`, { timeout: 60_000 }, () => {
      const rng = mulberry32(11);
      const ai = new Opponent(d, rng);
      let normal = 0;
      for (let i = 0; i < 1000; i++) {
        const ball = incoming([(i % 3 - 1) * 80, 0, 0], 5 + (i % 5));
        ai.pos = { x: ball.p.x, y: ball.p.y };
        const r = ai.tryHit(ball);
        expect(r).not.toBeNull();
        if (r!.error) continue;
        normal++;
        expect(landsDeep({ p: ball.p, v: r!.v, w: r!.w }, "player")).toBe(true);
      }
      expect(normal).toBeGreaterThan(500);
    });
  }

  it("reach 밖이면 null (헛침)", () => {
    const ai = new Opponent("normal", mulberry32(1));
    ai.pos = { x: 0.1 + DIFF.normal.reach + 0.05, y: 1.0 };
    expect(ai.tryHit(incoming())).toBeNull();
  });

  it("같은 공에서 hard 는 easy 보다 실수가 적다", { timeout: 60_000 }, () => {
    const errRate = (d: Difficulty) => {
      const ai = new Opponent(d, mulberry32(5));
      let err = 0;
      for (let i = 0; i < 1000; i++) {
        const ball = incoming([60, 0, 0], 10);
        ai.pos = { x: ball.p.x, y: ball.p.y };
        if (ai.tryHit(ball)!.error) err++;
      }
      return err / 1000;
    };
    expect(errRate("hard")).toBeLessThan(errRate("easy"));
  });

  it("백스핀 공 실수는 네트 쪽, 톱스핀 공 실수는 아웃으로 끝난다", { timeout: 60_000 }, () => {
    const ai = new Opponent("easy", mulberry32(9));
    let backErr = 0;
    let topErr = 0;
    for (let i = 0; i < 2000 && (backErr < 20 || topErr < 20); i++) {
      const back = incoming([180, 0, 0], 12);
      ai.pos = { x: back.p.x, y: back.p.y };
      const rb = ai.tryHit(back)!;
      if (rb.error) {
        backErr++;
        expect(outcome({ p: back.p, v: rb.v, w: rb.w })).toBe("net");
      }
      const top = incoming([-180, 0, 0], 12);
      ai.pos = { x: top.p.x, y: top.p.y };
      const rt = ai.tryHit(top)!;
      if (rt.error) {
        topErr++;
        expect(outcome({ p: top.p, v: rt.v, w: rt.w })).toBe("out");
      }
    }
    expect(backErr).toBeGreaterThan(0);
    expect(topErr).toBeGreaterThan(0);
  });
});

describe("Opponent 서브", () => {
  for (const d of DIFFS) {
    it(`${d}: 서브 1000회 모두 상대 쪽→플레이어 쪽, 타격면까지 닿는다`, { timeout: 120_000 }, () => {
      const ai = new Opponent(d, mulberry32(21));
      for (let i = 0; i < 1000; i++) {
        const b = ai.serve();
        const seq = simulate(b, 3, () => false).events.filter((e) => !(e.type === "net" && e.cord));
        expect(seq[0]?.type === "table" && seq[0].side).toBe("opp");
        // 첫 바운드 뒤 상태로 landsDeep: 서브는 두 번째 바운드가 플레이어 쪽이고 끝선까지 닿아야 한다
        expect(seq[1]?.type === "table" && seq[1].side).toBe("player");
        expect(seq.some((e) => e.type === "cross" && e.plane === "player" && e.p.y > 0.78)).toBe(true);
      }
    });
  }
});

/** 공이 플레이어 타격면(z=+1.37)을 지나는 x. 못 지나면 null */
function playerCrossX(b: Ball): number | null {
  const e = simulate(b, 3, (ev) => ev.type === "cross" && ev.plane === "player").events.find(
    (ev) => ev.type === "cross" && ev.plane === "player",
  );
  return e ? e.p.x : null;
}

describe("Opponent 공은 손이 닿는 가운데로", () => {
  it("가로 한계는 테이블 반폭보다 확실히 좁다", () => {
    expect(OPP_MAX_CROSS_X).toBeLessThanOrEqual(0.3);
  });
  for (const d of DIFFS) {
    it(`${d}: 정상 리턴 1000회 모두 타격면을 가운데 ±한계 안으로 지난다`, { timeout: 60_000 }, () => {
      const ai = new Opponent(d, mulberry32(31));
      for (let i = 0; i < 1000; i++) {
        const ball = incoming([(i % 3 - 1) * 80, (i % 2 ? 1 : -1) * 30, 0], 5 + (i % 5));
        ball.p.x = ((i % 7) - 3) * 0.2;
        ai.pos = { x: ball.p.x, y: ball.p.y };
        const r = ai.tryHit(ball);
        if (!r || r.error) continue;
        const x = playerCrossX({ p: ball.p, v: r.v, w: r.w });
        expect(x).not.toBeNull();
        expect(Math.abs(x!)).toBeLessThanOrEqual(OPP_MAX_CROSS_X + 1e-9);
      }
    });
    it(`${d}: 서브 1000회 모두 타격면을 가운데 ±한계 안으로 지난다`, { timeout: 120_000 }, () => {
      const ai = new Opponent(d, mulberry32(41));
      for (let i = 0; i < 1000; i++) {
        const x = playerCrossX(ai.serve());
        expect(x).not.toBeNull();
        expect(Math.abs(x!)).toBeLessThanOrEqual(OPP_MAX_CROSS_X + 1e-9);
      }
    });
  }
});

describe("Opponent 움직임", () => {
  it("반응 지연 동안은 움직이지 않는다", () => {
    const ai = new Opponent("normal", mulberry32(1));
    const start = { ...ai.pos };
    const ball: Ball = { p: v3(0.4, 1.0, 1.0), v: v3(0, 1, -7), w: v3(0, 0, 0) };
    const steps = Math.floor(DIFF.normal.reactionS / (1 / 60)) - 1;
    for (let i = 0; i < steps; i++) ai.track(ball, 1 / 60);
    expect(ai.pos).toEqual(start);
    for (let i = 0; i < 30; i++) ai.track(ball, 1 / 60);
    expect(ai.pos.x).toBeGreaterThan(start.x);
  });

  it("공이 멀어지면 가운데로 돌아간다", () => {
    const ai = new Opponent("normal", mulberry32(1));
    ai.pos = { x: 0.6, y: 1.2 };
    const away: Ball = { p: v3(0, 1, -0.5), v: v3(0, 1, 6), w: v3(0, 0, 0) };
    for (let i = 0; i < 120; i++) ai.track(away, 1 / 60);
    expect(Math.abs(ai.pos.x)).toBeLessThan(0.05);
  });
});
