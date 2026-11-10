import { describe, expect, it } from "vitest";
import { HIT } from "./constants";
import { TableTennisGame, type GameEvent, type PaddleInput } from "./game";
import type { SwingSample } from "./paddle";
import { mulberry32 } from "./rng";

const SW: SwingSample = { speed: 2.5, dir: { x: 0.3, y: -0.95 }, speedNorm: 0.5 };
const idle = (pos = { x: 0, y: 1.0 }, visible = true): PaddleInput => ({ visible, pos, swinging: false, started: false, swing: null });
const swingAt = (pos: { x: number; y: number }): PaddleInput => ({ visible: true, pos, swinging: true, started: true, swing: SW });
const atBall = (g: TableTennisGame) => (g.ball ? { x: g.ball.p.x, y: g.ball.p.y } : { x: 0, y: 1.0 });

/** until 이 true 가 될 때까지(최대 maxFrames) 돌리며 이벤트를 모은다 */
function run(
  g: TableTennisGame,
  input: (g: TableTennisGame) => PaddleInput,
  until: (e: GameEvent[]) => boolean,
  dt = 1 / 60,
  maxFrames = 2000,
): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < maxFrames; i++) {
    all.push(...g.step(dt, input(g)));
    if (until(all)) break;
  }
  return all;
}

const has = (t: GameEvent["type"]) => (es: GameEvent[]) => es.some((e) => e.type === t);
const newGame = (firstServer: "player" | "opp" = "player") =>
  new TableTennisGame({ difficulty: "normal", rng: mulberry32(3), firstServer });

describe("플레이어 서브", () => {
  it("토스 중 라켓을 공에 두고 휘두르면 hit, rally 로 간다", () => {
    const g = newGame();
    expect(g.phase).toBe("ready");
    run(g, () => idle(), has("toss"));
    expect(g.phase).toBe("toss");
    const es = run(g, (g) => (g.ball && g.ball.v.y < 0 ? swingAt(atBall(g)) : idle(atBall(g))), has("hit"));
    const hit = es.find((e) => e.type === "hit");
    expect(hit && hit.type === "hit" && hit.by).toBe("player");
    expect(g.phase).toBe("rally");
  });

  it("토스에 헛스윙하면 retoss, 점수 그대로", () => {
    const g = newGame();
    run(g, () => idle(), has("toss"));
    const es = run(g, () => swingAt({ x: -0.9, y: 0.76 }), has("retoss"));
    expect(has("retoss")(es)).toBe(true);
    expect(has("hit")(es)).toBe(false);
    expect(g.score.points).toEqual({ player: 0, opp: 0 });
  });
});

describe("받기: 너그러운 판정", () => {
  /** 상대 서브가 와서 늦추기 창이 열릴 때까지 공을 따라간다 */
  function untilWindow(g: TableTennisGame, dt = 1 / 60) {
    return run(g, (g) => idle(atBall(g)), (es) => g.slowFactor < 1 || has("point")(es), dt);
  }

  it("창 안 0.08초 뒤 시작한 스윙도 맞는다 (창 동안 0.35배, 끝나면 1)", () => {
    const g = newGame("opp");
    untilWindow(g);
    expect(g.slowFactor).toBe(HIT.slow);
    let t = 0;
    const es: GameEvent[] = [];
    while (t < 0.08 - 1e-9) {
      es.push(...g.step(1 / 60, idle(atBall(g))));
      t += 1 / 60;
      expect(g.slowFactor).toBe(HIT.slow);
    }
    expect(has("hit")(es)).toBe(false);
    es.push(...g.step(1 / 60, swingAt(atBall(g))));
    const hit = es.find((e) => e.type === "hit");
    expect(hit && hit.type === "hit" && hit.by).toBe("player");
    expect(hit && hit.type === "hit" && hit.kind).not.toBe("block");
    expect(g.slowFactor).toBe(1);
  });

  it("창 끝까지 스윙이 없으면 블록", () => {
    const g = newGame("opp");
    untilWindow(g);
    const es = run(g, (g) => idle(atBall(g)), has("hit"), 1 / 60, 30);
    const hit = es.find((e) => e.type === "hit");
    expect(hit && hit.type === "hit" && hit.kind).toBe("block");
    expect(g.slowFactor).toBe(1);
  });

  it("한 프레임(0.15초 끊김) 사이에 끝선을 넘어도 창이 열리고 블록으로 받는다", () => {
    const g = newGame("opp");
    // 상대 서브가 플레이어 쪽으로 와서 판정 구간(끝선 0.25m 앞) 바로 전까지
    run(g, (g) => idle(atBall(g)), () => g.phase === "rally" && !!g.ball && g.ball.v.z > 0 && g.ball.p.z > 0.95);
    const z0 = g.ball!.p.z;
    expect(z0).toBeLessThan(1.37 - HIT.approach);
    const es = g.step(0.15, idle(atBall(g)));
    expect(has("point")(es)).toBe(false);
    expect(g.slowFactor).toBe(HIT.slow);
    es.push(...run(g, (g) => idle(atBall(g)), (es) => has("hit")(es) || has("point")(es)));
    const hit = es.find((e) => e.type === "hit");
    expect(hit && hit.type === "hit" && hit.by).toBe("player");
    expect(hit && hit.type === "hit" && hit.kind).toBe("block");
  });

  it("라켓이 멀면 못 받음, 상대 득점", () => {
    const g = newGame("opp");
    const es = run(g, () => idle({ x: -0.9, y: 1.36 }), has("point"));
    const p = es.find((e) => e.type === "point");
    expect(p && p.type === "point" && p.reason).toBe("missed");
    expect(p && p.type === "point" && p.winner).toBe("opp");
    expect(g.phase).toBe("point");
  });
});

describe("경기", () => {
  it("11점 먼저 낸 쪽에서 over 가 한 번 나오고, 가장 긴 랠리가 기록된다", { timeout: 120_000 }, () => {
    const g = newGame();
    const bot = (g: TableTennisGame) =>
      g.ball && (g.phase === "toss" ? g.ball.v.y < 0 : g.ball.v.z > 0) ? swingAt(atBall(g)) : idle(atBall(g));
    const es = run(g, bot, has("over"), 1 / 60, 400_000);
    expect(es.filter((e) => e.type === "over")).toHaveLength(1);
    expect(g.phase).toBe("over");
    const { player, opp } = g.score.points;
    expect(Math.max(player, opp)).toBeGreaterThanOrEqual(11);
    expect(Math.abs(player - opp)).toBeGreaterThanOrEqual(2);
    expect(g.stats.longestRally).toBeGreaterThanOrEqual(1);
    // 끝난 뒤에는 더 나오지 않는다
    expect(run(g, bot, () => false, 1 / 60, 200).filter((e) => e.type === "over")).toHaveLength(0);
  });
});
