import { describe, expect, it } from "vitest";
import { SmashRun, impactPoint, toScreenPoint, type PunchOutcome } from "./run";

const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};
const C = { x: 800, y: 500 };

/** 붕괴할 때까지 칸 중심을 차례로 친다. 마지막 결과와 시각을 돌려준다. */
function smashAll(run: SmashRun, power: number, startT = 0) {
  let t = startT;
  let last: PunchOutcome = { kind: "miss" };
  let hits = 0;
  for (let i = 0; i < 40 && run.phase !== "collapsed"; i++) {
    last = run.punch(run.grid.cellCenter(i), power, (t += 300));
    if (last.kind === "hit") hits++;
  }
  return { last, t, hits };
}

describe("SmashRun", () => {
  it("miss는 시작하지 않는다", () => {
    const run = new SmashRun();
    expect(run.punch(null, 2000, 1000)).toEqual({ kind: "miss" });
    expect(run.phase).toBe("ready");
    expect(run.elapsedMs(5000)).toBe(0);
    expect(run.summary()).toBeNull();
  });

  it("첫 hit 에서 타이머가 시작된다", () => {
    const run = new SmashRun();
    run.punch(C, 1000, 1000);
    expect(run.phase).toBe("playing");
    expect(run.elapsedMs(1500)).toBe(500);
    expect(run.summary()).toBeNull();
  });

  it("연출 방식은 rng 로 crack·burst·lcd 를 고른다", () => {
    const run = new SmashRun(seq(0, 0.4, 0.9));
    const styles = [0, 1, 2].map((i) => run.punch({ x: 100 + i * 600, y: 100 }, 400, i));
    expect(styles.map((o) => o.kind === "hit" && o.style)).toEqual(["crack", "burst", "lcd"]);
  });

  it("같은 시각 두 펀치는 둘 다 센다", () => {
    const run = new SmashRun(() => 0.1);
    const a = run.punch({ x: 100, y: 100 }, 800, 1000);
    const b = run.punch({ x: 1500, y: 900 }, 1200, 1000);
    expect(a.kind).toBe("hit");
    expect(b.kind).toBe("hit");
    expect(run.elapsedMs(1000)).toBe(0);
    const { hits } = smashAll(run, 1500, 1000);
    expect(run.phase).toBe("collapsed");
    expect(run.summary()).toMatchObject({ hits: hits + 2, bestPowerN: 1500 });
  });

  it("bestPowerN 은 hit 파워의 최대값이고 miss·비정상 값은 무시한다", () => {
    const run = new SmashRun(() => 0.1);
    run.punch(null, 9999, 0);
    run.punch({ x: 100, y: 100 }, 1800, 10);
    run.punch({ x: 100, y: 100 }, Number.NaN, 20);
    run.punch({ x: 100, y: 100 }, 900, 30);
    smashAll(run, 1500, 30);
    expect(run.summary()?.bestPowerN).toBe(1800);
  });

  it("파워가 비정상이어도 위치가 맞으면 hit(k=0)이다", () => {
    const run = new SmashRun(() => 0.1);
    const o = run.punch(C, Number.NaN, 0);
    expect(o).toMatchObject({ kind: "hit", k: 0 });
    expect(run.phase).toBe("playing");
  });

  it("붕괴 hit 에만 finale 이 있고, 시간은 그 순간에 멈춘다", () => {
    const run = new SmashRun(() => 0.1);
    const first = run.punch(run.grid.cellCenter(0), 2300, 300);
    expect(first).toMatchObject({ kind: "hit", finale: null });
    const { last, t } = smashAll(run, 2300, 300);
    expect(last).toMatchObject({ kind: "hit", finale: "fall" });
    expect(run.summary()).toMatchObject({ timeMs: t - 300 });
    expect(run.elapsedMs(t + 9999)).toBe(t - 300);
  });

  it("finale 은 rng 두 번째 값으로 fall·burst 를 고른다", () => {
    // 매 hit 스타일용 0.1, 붕괴 hit 에서만 finale 용 0.9
    const holder: { run?: SmashRun } = {};
    const run = new SmashRun((): number => (holder.run?.grid.collapsed ? 0.9 : 0.1));
    holder.run = run;
    // 붕괴 직전까지는 0.1 만 소비되므로 finale 판정(0.9)은 붕괴 hit 에서 호출된다
    const { last } = smashAll(run, 2300);
    expect(last).toMatchObject({ kind: "hit", finale: "burst" });
  });

  it("rng 는 hit 당 한 번, 붕괴 hit 에서만 한 번 더 부른다", () => {
    let n = 0;
    const run = new SmashRun(() => {
      n++;
      return 0.1;
    });
    run.punch(null, 1000, 0);
    expect(n).toBe(0);
    const { hits } = smashAll(run, 2300);
    expect(n).toBe(hits + 1);
    run.punch(C, 2300, 99999);
    expect(n).toBe(hits + 1);
  });

  it("붕괴 뒤에는 debris 이고 기록은 바뀌지 않는다", () => {
    const run = new SmashRun(() => 0.1);
    smashAll(run, 2300);
    const before = run.summary();
    expect(before).not.toBeNull();
    const o = run.punch({ x: 400, y: 300 }, 2300, 99999);
    expect(o).toEqual({ kind: "debris", at: { x: 400, y: 300 }, k: 1 });
    expect(run.punch(null, 2300, 99999)).toEqual({ kind: "miss" });
    expect(run.summary()).toEqual(before);
    expect(run.phase).toBe("collapsed");
  });

  it("reset 은 ready 로 돌아간다", () => {
    const run = new SmashRun(() => 0.1);
    smashAll(run, 2300);
    run.reset();
    expect(run.phase).toBe("ready");
    expect(run.summary()).toBeNull();
    expect(run.elapsedMs(99999)).toBe(0);
    expect(run.grid.collapsed).toBe(false);
    expect(run.grid.brokenRatio).toBe(0);
    expect(run.punch(C, 1000, 5000)).toMatchObject({ kind: "hit" });
    expect(run.elapsedMs(5100)).toBe(100);
  });
});

describe("toScreenPoint", () => {
  const rect = { left: 100, top: 50, width: 800, height: 500 };
  it("영역 안의 점을 논리 좌표로 바꾼다", () =>
    expect(toScreenPoint({ x: 500, y: 300 }, rect)).toEqual({ x: 800, y: 500 }));
  it("경계는 포함한다", () => {
    expect(toScreenPoint({ x: 100, y: 50 }, rect)).toEqual({ x: 0, y: 0 });
    expect(toScreenPoint({ x: 900, y: 550 }, rect)).toEqual({ x: 1600, y: 1000 });
  });
  it("영역 밖은 null", () => {
    expect(toScreenPoint({ x: 99, y: 300 }, rect)).toBeNull();
    expect(toScreenPoint({ x: 901, y: 300 }, rect)).toBeNull();
    expect(toScreenPoint({ x: 500, y: 551 }, rect)).toBeNull();
  });
  it("slack 안쪽으로 빗나간 점은 가장 가까운 테두리 점으로 붙인다", () => {
    // 짧은 변 500 × 0.1 = 50px 여유
    expect(toScreenPoint({ x: 60, y: 300 }, rect, 0.1)).toEqual({ x: 0, y: 500 });
    expect(toScreenPoint({ x: 940, y: 590 }, rect, 0.1)).toEqual({ x: 1600, y: 1000 });
    expect(toScreenPoint({ x: 500, y: 0 }, rect, 0.1)).toEqual({ x: 800, y: 0 });
    expect(toScreenPoint({ x: 500, y: 300 }, rect, 0.1)).toEqual({ x: 800, y: 500 });
  });
  it("slack 보다 더 밖은 null", () => {
    expect(toScreenPoint({ x: 49, y: 300 }, rect, 0.1)).toBeNull();
    expect(toScreenPoint({ x: 500, y: 601 }, rect, 0.1)).toBeNull();
    expect(toScreenPoint({ x: 500, y: 300 }, rect, Number.NaN)).toBeNull();
  });
  it("크기 0, NaN 이면 null", () => {
    expect(toScreenPoint({ x: 0, y: 0 }, { ...rect, width: 0 })).toBeNull();
    expect(toScreenPoint({ x: 0, y: 0 }, { ...rect, height: -1 })).toBeNull();
    expect(toScreenPoint({ x: Number.NaN, y: 300 }, rect)).toBeNull();
    expect(toScreenPoint({ x: 500, y: Infinity }, rect)).toBeNull();
    expect(toScreenPoint({ x: 500, y: 300 }, { ...rect, left: Number.NaN })).toBeNull();
  });
});

describe("impactPoint", () => {
  it("빈 path는 손 위치로 대신한다", () => {
    expect(impactPoint({ path: [] }, { x: 3, y: 4 })).toEqual({ x: 3, y: 4 });
    expect(impactPoint({ path: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }, { x: 3, y: 4 })).toEqual({ x: 9, y: 9 });
  });
});
