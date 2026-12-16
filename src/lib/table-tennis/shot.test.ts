import { describe, expect, it } from "vitest";
import { Opponent } from "./ai";
import { HIT, TT, type Difficulty } from "./constants";
import { simulate, stepBall, type Ball, type PhysEvent } from "./physics";
import { mulberry32 } from "./rng";
import { classify, playerShot, SPIN_LABEL, type ShotKind } from "./shot";
import type { SwingSample } from "./paddle";
import { v3 } from "./vec";

const DEG = Math.PI / 180;
const swingAt = (deg: number, speedNorm: number, up = true, right = true): SwingSample => ({
  speed: 1 + 3 * speedNorm,
  dir: { x: (right ? 1 : -1) * Math.cos(deg * DEG), y: (up ? -1 : 1) * Math.sin(deg * DEG) },
  speedNorm,
});

const incoming: Ball = { p: v3(0, 1.0, 1.37), v: v3(0, -1, 7), w: v3(60, 0, 0) };

/** 랠리 타구 결과: 상대 쪽 착지 / 네트 / 아웃 */
function rallyOutcome(b: Ball): "in" | "net" | "out" {
  const stop = (e: PhysEvent) => e.type !== "net" || !e.cord;
  const { events } = simulate(b, 3, stop);
  const e = events.find(stop);
  if (e?.type === "table" && e.side === "opp") return "in";
  if (e?.type === "net") return "net";
  return "out";
}

function serveOk(b: Ball): boolean {
  const seq: PhysEvent[] = [];
  simulate(b, 3, (e) => {
    if (e.type === "net" && e.cord) return false;
    seq.push(e);
    return seq.length >= 2;
  });
  return seq[0]?.type === "table" && seq[0].side === "player" && seq[1]?.type === "table" && seq[1].side === "opp";
}

function rates(kind: ShotKind, swing: SwingSample | null, n = 1000, at = v3(0.1, 1.0, 1.37)) {
  const rng = mulberry32(42);
  const c = { in: 0, net: 0, out: 0 };
  for (let i = 0; i < n; i++) {
    const s = playerShot({ kind, swing, at, incoming, serve: false }, rng);
    c[rallyOutcome({ p: { ...at }, v: s.v, w: s.w })]++;
  }
  return { in: c.in / n, net: c.net / n, out: c.out / n };
}

describe("classify", () => {
  it("수평에서 30° 넘게 위면 톱스핀, 아래면 백스핀", () => {
    expect(classify(swingAt(40, 0.5, true), false)).toBe("topspin");
    expect(classify(swingAt(40, 0.5, false), false)).toBe("backspin");
  });
  it("수평 쪽은 랠리 드라이브, 서브 사이드스핀", () => {
    expect(classify(swingAt(20, 0.5), false)).toBe("drive");
    expect(classify(swingAt(20, 0.5), true)).toBe("sidespin");
  });
  it("스윙 없으면 블록", () => {
    expect(classify(null, false)).toBe("block");
    expect(SPIN_LABEL.ko.block).toBe("블록");
  });
});

describe("playerShot (시드 1000회)", () => {
  it("보통 드라이브는 95% 이상 상대 쪽에", () => {
    expect(rates("drive", swingAt(10, 0.5)).in).toBeGreaterThanOrEqual(0.95);
  });
  it("보통 톱스핀도 95% 이상 상대 쪽에", () => {
    expect(rates("topspin", swingAt(50, 0.5)).in).toBeGreaterThanOrEqual(0.95);
  });
  it("최대 세기는 가끔 아웃 (5%~50%)", () => {
    const r = rates("drive", swingAt(10, 1.0));
    expect(r.out).toBeGreaterThan(0.05);
    expect(r.out).toBeLessThan(0.5);
  });
  it("약한 백스핀은 가끔 네트 (> 5%)", () => {
    expect(rates("backspin", swingAt(50, 0.15, false)).net).toBeGreaterThan(0.05);
  });
  it("블록은 대부분 상대 쪽에", () => {
    expect(rates("block", null).in).toBeGreaterThan(0.8);
  });
  for (const d of ["easy", "normal", "hard"] as Difficulty[]) {
    it(`${d}: 상대의 실제 공(센 회전 포함)을 블록해도 97% 이상 상대 쪽에`, { timeout: 60_000 }, () => {
      const ai = new Opponent(d, mulberry32(7));
      const rng = mulberry32(3);
      let n = 0;
      let inCount = 0;
      for (let i = 0; i < 1000; i++) {
        const opp: Ball = { p: v3(((i % 7) - 3) * 0.2, 1.0, -1.37), v: v3(0, 0.5, -(5 + (i % 5))), w: v3(((i % 3) - 1) * 80, (i % 2 ? 1 : -1) * 30, 0) };
        ai.pos = { x: opp.p.x, y: opp.p.y };
        const r = ai.tryHit(opp);
        if (!r || r.error) continue;
        // 게임의 블록 시점: 공이 끝선 HIT.approach 앞에 오면 창이 열리고, 유예(graceS) 동안 늦춘 시간(slow)만큼 더 간다
        const b: Ball = { p: { ...opp.p }, v: r.v, w: r.w };
        let k = 0;
        while (k++ < 720 && !(b.v.z > 0 && b.p.z >= TT.table.halfL - HIT.approach)) stepBall(b, TT.dt);
        if (k >= 720) continue;
        for (let j = Math.round((HIT.graceS * HIT.slow) / TT.dt); j > 0; j--) stepBall(b, TT.dt);
        const s = playerShot({ kind: "block", swing: null, at: { ...b.p }, incoming: b, serve: false }, rng);
        n++;
        if (rallyOutcome({ p: { ...b.p }, v: s.v, w: s.w }) === "in") inCount++;
      }
      expect(n).toBeGreaterThan(800);
      expect(inCount / n).toBeGreaterThanOrEqual(0.97);
    });
  }
  it("오른쪽으로 휘두르면 오른쪽(+x)으로 간다", () => {
    const rng = mulberry32(3);
    const at = v3(0, 1.0, 1.37);
    let sum = 0;
    for (let i = 0; i < 100; i++) sum += playerShot({ kind: "drive", swing: swingAt(5, 0.5, true, true), at, incoming, serve: false }, rng).v.x;
    expect(sum / 100).toBeGreaterThan(0);
  });
  it("속력은 세기에 비례 (랠리 4~14)", () => {
    const s = playerShot({ kind: "drive", swing: swingAt(10, 1.0), at: v3(0, 1, 1.37), incoming, serve: false }, mulberry32(1));
    expect(s.speed).toBeCloseTo(14, 6);
    expect(s.kind).toBe("drive");
  });
  it("톱스핀은 w.x < 0, 백스핀은 w.x > 0", () => {
    const top = playerShot({ kind: "topspin", swing: swingAt(50, 0.5), at: v3(0, 1, 1.37), incoming, serve: false }, mulberry32(1));
    const back = playerShot({ kind: "backspin", swing: swingAt(50, 0.5, false), at: v3(0, 1, 1.37), incoming, serve: false }, mulberry32(1));
    expect(top.w.x).toBeLessThan(0);
    expect(back.w.x).toBeGreaterThan(0);
  });
});

describe("서브 (시드 1000회)", { timeout: 30_000 }, () => {
  const serveRate = (kind: ShotKind, swing: SwingSample) => {
    const rng = mulberry32(7);
    const at = v3(0.2, HIT.tossY, HIT.serveZ);
    let ok = 0;
    for (let i = 0; i < 1000; i++) {
      const s = playerShot({ kind, swing, at, incoming: { p: at, v: v3(0, 0, 0), w: v3(0, 0, 0) }, serve: true }, rng);
      if (serveOk({ p: { ...at }, v: s.v, w: s.w })) ok++;
    }
    return ok / 1000;
  };
  it("보통 사이드스핀 서브는 90% 이상 성공", () => {
    expect(serveRate("sidespin", swingAt(10, 0.5))).toBeGreaterThanOrEqual(0.9);
  });
  it("보통 백스핀 서브는 90% 이상 성공", () => {
    expect(serveRate("backspin", swingAt(50, 0.5, false))).toBeGreaterThanOrEqual(0.9);
  });
  it("보통 톱스핀 서브는 90% 이상 성공", () => {
    expect(serveRate("topspin", swingAt(50, 0.5))).toBeGreaterThanOrEqual(0.9);
  });
});

describe("낮은 공", () => {
  // 늦추기 창은 끝선 0.25m 앞에서 열리므로, 막 튀어 오른 낮은 공을 칠 때가 많다
  for (const [kind, swing] of [
    ["topspin", swingAt(50, 0.5)],
    ["drive", swingAt(10, 0.5)],
  ] as const) {
    it(`대 위 7cm·끝선 안쪽 공도 보통 ${kind} 는 90% 이상 들어간다`, () => {
      const r = rates(kind, swing, 300, v3(0.2, 0.85, 1.12));
      expect(r.in).toBeGreaterThan(0.9);
    });
  }
});

