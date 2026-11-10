import { describe, expect, it } from "vitest";
import type { RunnerMode } from "../rank/types";
import { distanceAt, speedAt } from "./course";
import { RunnerGame, type RunnerAction, type RunnerEvent } from "./game";
import type { Cell, Row, RowKind } from "./types";

type Spec = [atS: number, cells: [Cell, Cell, Cell]];

const kindOf = (cells: readonly Cell[]): RowKind =>
  !cells.includes("empty") ? "compound" : cells.includes("barrier") ? "barrier" : "block";

/** 손으로 만든 코스: 배열을 차례로 내주고, 끝나면 아주 먼 빈 줄만 낸다 */
function rows(mode: RunnerMode, specs: Spec[]): { next(): Row } {
  let id = 0;
  return {
    next() {
      const spec = specs[id];
      const atS = spec ? spec[0] : 1e6 + id;
      const cells: [Cell, Cell, Cell] = spec ? spec[1] : ["empty", "empty", "empty"];
      return { id: id++, atS, z: distanceAt(mode, atS), kind: kindOf(cells), cells };
    },
  };
}

function game(mode: RunnerMode, specs: Spec[], best: number | null = null): RunnerGame {
  return new RunnerGame(mode, 1, best, rows(mode, specs));
}

/** 0.05초씩 seconds 만큼 진행. 동작은 첫 걸음에만 넣는다 */
function run(g: RunnerGame, seconds: number, actions: RunnerAction[] = []): RunnerEvent[] {
  const events: RunnerEvent[] = [];
  const steps = Math.round(seconds / 0.05);
  for (let i = 0; i < steps; i++) events.push(...g.step(0.05, i === 0 ? actions : []));
  return events;
}

const types = (events: RunnerEvent[]) => events.map((e) => e.type);
const LEFT: RunnerAction = { type: "move", dir: -1 };
const RIGHT: RunnerAction = { type: "move", dir: 1 };
const OPEN: RunnerAction = { type: "open" };

const GAP: [Cell, Cell, Cell] = ["block", "empty", "block"]; // 가운데(시작 레인)가 빈 줄
const WALL: [Cell, Cell, Cell] = ["empty", "block", "empty"]; // 가운데가 블록
const GATE: [Cell, Cell, Cell] = ["empty", "barrier", "empty"]; // 가운데가 장벽

describe("회피와 충돌", () => {
  it("빈 레인으로 지나면 dodge, 콤보 1, 200점 (무한)", () => {
    const g = game("runnerEndless", [[2, GAP]]);
    const events = run(g, 2.2);
    expect(events).toContainEqual({ type: "evaded", via: "dodge", combo: 1 });
    expect(g.combo).toBe(1);
    expect(g.score).toBe(200);
    expect(g.over).toBe(false);
    expect(g.result().tally).toEqual({ dodged: 1, opened: 0, crashed: 0 });
  });

  it("블록에 닿으면 무한 러닝은 crashed → finished, value 는 거리 내림", () => {
    const g = game("runnerEndless", [[2, WALL]]);
    const events = run(g, 2.2);
    expect(types(events)).toEqual(["crashed", "finished"]);
    expect(g.over).toBe(true);
    expect(g.distanceM).toBeCloseTo(16.2); // 8×2 + 0.05×4
    expect(g.result()).toMatchObject({ mode: "runnerEndless", value: 16, distanceM: 16, score: 0 });
    expect(g.result().tally.crashed).toBe(1);
  });

  it("닫힌 장벽은 충돌", () => {
    const g = game("runnerEndless", [[2, GATE]]);
    expect(types(run(g, 2.2))).toEqual(["crashed", "finished"]);
  });

  it("open 뒤에는 evaded(open) 이고 tally.opened 1", () => {
    const g = game("runnerEndless", [[2, GATE]]);
    const events = run(g, 2.2, [OPEN]);
    expect(events).toEqual([
      { type: "opened", rowId: 0 },
      { type: "evaded", via: "open", combo: 1 },
    ]);
    expect(g.result().tally).toEqual({ dodged: 0, opened: 1, crashed: 0 });
  });

  it("장벽 줄을 옆의 빈 레인으로 지나면 dodge 로 센다", () => {
    const g = game("runnerEndless", [[2, GATE]]);
    const events = run(g, 2.2, [LEFT]);
    expect(events).toContainEqual({ type: "evaded", via: "dodge", combo: 1 });
    expect(g.result().tally).toEqual({ dodged: 1, opened: 0, crashed: 0 });
  });
});

describe("여는 뒤집기", () => {
  it("가장 가까운 닫힌 장벽 줄만 연다: 장벽 줄 둘이 보일 때 한 번 열면 첫 줄만 opened", () => {
    const g = game("runnerEndless", [[2, GATE], [4, ["barrier", "barrier", "empty"]]]);
    expect(g.step(0, [OPEN])).toEqual([{ type: "opened", rowId: 0 }]);
    expect(g.rows.map((r) => r.opened)).toEqual([true, false]);
    expect(g.step(0, [OPEN])).toEqual([{ type: "opened", rowId: 1 }]);
    expect(g.rows.map((r) => r.opened)).toEqual([true, true]);
    expect(g.step(0, [OPEN])).toEqual([]);
  });

  it("블록 줄은 건너뛰고 그 뒤의 장벽 줄을 연다", () => {
    const g = game("runnerEndless", [[2, GAP], [4, GATE]]);
    expect(g.step(0, [OPEN])).toEqual([{ type: "opened", rowId: 1 }]);
  });

  it("보이는 장벽이 없을 때 open 은 이벤트가 없고 점수·콤보가 그대로", () => {
    const g = game("runnerEndless", [[2, GAP]]);
    expect(g.step(0, [OPEN])).toEqual([]);
    expect(g.score).toBe(0);
    expect(g.combo).toBe(0);
  });

  it("viewDistanceM 밖의 장벽 줄은 open 대상이 아니고 rows 에도 없다", () => {
    const g = game("runnerEndless", [[10, GATE]]); // z = 85m > 60m
    expect(g.rows).toEqual([]);
    expect(g.step(0, [OPEN])).toEqual([]);
    run(g, 5); // 22.5m 지점 → 남은 거리 62.5m... 조금 더
    run(g, 1);
    expect(g.rows.map((r) => r.id)).toEqual([0]);
    expect(g.step(0, [OPEN])).toEqual([{ type: "opened", rowId: 0 }]);
  });
});

describe("레인 이동", () => {
  it("가운데 레인에서 시작한다", () => {
    const g = game("runnerEndless", []);
    expect(g.lane).toBe(1);
    expect(g.laneX).toBe(1);
  });

  it("끝 레인에서 바깥 이동은 bumped, lane 은 0~2 를 벗어나지 않는다 (왼쪽 3번·오른쪽 5번)", () => {
    const g = game("runnerEndless", []);
    expect(g.step(0, [LEFT, LEFT, LEFT])).toEqual([
      { type: "moved", lane: 0 },
      { type: "bumped", dir: -1 },
      { type: "bumped", dir: -1 },
    ]);
    expect(g.lane).toBe(0);
    expect(types(g.step(0, [RIGHT, RIGHT, RIGHT, RIGHT, RIGHT]))).toEqual(["moved", "moved", "bumped", "bumped", "bumped"]);
    expect(g.lane).toBe(2);
  });

  it("laneX 는 이동 직후 이전 값, 0.15초 뒤 목적지", () => {
    const g = game("runnerEndless", []);
    g.step(0, [RIGHT]);
    expect(g.lane).toBe(2);
    expect(g.laneX).toBeCloseTo(1);
    g.step(0.075, []);
    expect(g.laneX).toBeGreaterThan(1);
    expect(g.laneX).toBeLessThan(2);
    g.step(0.075, []);
    expect(g.laneX).toBeCloseTo(2);
    g.step(1, []);
    expect(g.laneX).toBe(2);
  });

  it("판정은 쓸기 확정 즉시 목적지 레인으로 한다 (미끄러지는 중에도)", () => {
    const g = game("runnerEndless", [[2, WALL]]);
    run(g, 1.95);
    const events = [...g.step(0.02, [LEFT]), ...run(g, 0.2)];
    expect(events).toContainEqual({ type: "evaded", via: "dodge", combo: 1 });
  });
});

describe("콤보와 배율", () => {
  const many = (n: number): Spec[] => Array.from({ length: n }, (_, i) => [1 + i * 0.5, GAP] as Spec);

  it("콤보 5 에서 ×1.5 와 multUp, 회피 점수는 오른 뒤의 배율로", () => {
    const g = game("runnerEndless", many(5));
    const events = run(g, 3.5);
    expect(g.combo).toBe(5);
    expect(g.mult).toBe(1.5);
    expect(events.filter((e) => e.type === "multUp")).toEqual([{ type: "multUp", mult: 1.5 }]);
    expect(g.score).toBe(4 * 200 + 300);
    expect(g.result().maxCombo).toBe(5);
  });

  it("콤보 30 이상은 ×4 고정", () => {
    const g = game("runnerEndless", many(40));
    run(g, 16);
    expect(g.combo).toBeGreaterThanOrEqual(30);
    expect(g.mult).toBe(4);
    run(g, 5.5);
    expect(g.combo).toBe(40);
    expect(g.mult).toBe(4);
  });
});

describe("30초 챌린지", () => {
  it("충돌: 500점 감점·콤보 0·끝나지 않음", () => {
    const g = game("runner30", [[2, GAP], [4, GAP], [6, WALL]]);
    run(g, 5.9);
    expect(g.combo).toBe(2);
    const before = g.score;
    const events = run(g, 0.2);
    expect(types(events)).toEqual(["crashed"]);
    expect(g.over).toBe(false);
    expect(g.combo).toBe(0);
    expect(g.score).toBeLessThan(before - 400);
    expect(g.score).toBeGreaterThan(before - 500); // 그 사이 달린 거리 점수만큼만 덜 빠진다
  });

  it("감점으로 0 아래로 내려가지 않는다", () => {
    const g = game("runner30", [[1, WALL]]); // 그때까지 거리 점수 약 91점
    run(g, 0.95);
    g.step(0.06, []);
    expect(g.score).toBeGreaterThanOrEqual(0);
    expect(g.score).toBeLessThan(5);
  });

  it("충돌 뒤 0.8초간 속도 절반, 그 뒤 원래 곡선", () => {
    const g = game("runner30", [[6, WALL]]);
    run(g, 6.1);
    expect(g.speed).toBeCloseTo(speedAt("runner30", g.timeS) * 0.5);
    run(g, 0.6);
    expect(g.speed).toBeCloseTo(speedAt("runner30", g.timeS) * 0.5);
    run(g, 0.2);
    expect(g.speed).toBeCloseTo(speedAt("runner30", g.timeS));
  });

  it("1.0초 무적 중 지난 줄은 tally 에 안 잡히고, 무적이 끝난 뒤의 블록은 다시 충돌", () => {
    const g = game("runner30", [[6, WALL], [6.4, WALL], [9, WALL]]);
    run(g, 6.1);
    expect(g.invulnerable).toBe(true);
    const during = run(g, 1.5); // 두 번째 줄은 무적 중에 지난다
    expect(during).toEqual([]);
    expect(g.invulnerable).toBe(false);
    expect(g.result().tally).toEqual({ dodged: 0, opened: 0, crashed: 1 });
    expect(g.combo).toBe(0);
    expect(types(run(g, 2))).toEqual(["crashed"]);
    expect(g.result().tally.crashed).toBe(2);
  });

  it("timeS 30 에서 finished, 점수 = 10×거리 (반올림), remainingS 는 줄어든다", () => {
    const g = game("runner30", []);
    expect(g.remainingS).toBeCloseTo(30);
    run(g, 10);
    expect(g.remainingS).toBeCloseTo(20);
    const events = run(g, 20.5);
    expect(types(events)).toEqual(["finished"]);
    expect(g.over).toBe(true);
    expect(g.timeS).toBeCloseTo(30);
    expect(g.remainingS).toBe(0);
    expect(g.distanceM).toBeCloseTo(405);
    expect(g.result()).toMatchObject({ mode: "runner30", value: 4050, score: 4050, distanceM: 405 });
  });

  it("점수 = 회피 점수 + 10×거리 − 감점, 감속한 만큼 거리가 줄어든다", () => {
    const g = game("runner30", [[2, GAP], [6, WALL]]);
    run(g, 31);
    const lost = 0.5 * (distanceAt("runner30", 6.8) - distanceAt("runner30", 6));
    expect(g.distanceM).toBeCloseTo(405 - lost, 3);
    expect(g.result().score).toBe(Math.round(200 + 10 * g.distanceM - 500));
    expect(g.result().value).toBe(g.result().score);
  });

  it("무한 러닝의 remainingS 는 null", () => {
    expect(game("runnerEndless", []).remainingS).toBeNull();
  });
});

describe("최고 기록", () => {
  it("best 를 넘는 순간 newRecord 를 한 번만 낸다 (무한: 거리)", () => {
    const g = game("runnerEndless", [], 10);
    const events = run(g, 5);
    expect(events.filter((e) => e.type === "newRecord")).toHaveLength(1);
    expect(types(run(g, 5))).toEqual([]);
    expect(g.result()).toMatchObject({ newRecord: true, firstRecord: false });
  });

  it("best 와 같은 값에서는 아직 아니다", () => {
    const g = game("runnerEndless", [[2, WALL]], 16); // 16.2m 에서 끝남 → value 16
    expect(types(run(g, 2.2))).toEqual(["crashed", "finished"]);
    expect(g.result().newRecord).toBe(false);
  });

  it("챌린지는 점수로 본다: best 1000", () => {
    const g = game("runner30", [], 1000);
    const events = run(g, 30.5);
    expect(events.filter((e) => e.type === "newRecord")).toHaveLength(1);
    expect(g.result().newRecord).toBe(true);
  });

  it("best null 이면 newRecord 는 안 나오고 result.firstRecord", () => {
    const g = game("runnerEndless", [[5, WALL]]);
    const events = run(g, 5.2);
    expect(types(events)).toEqual(["crashed", "finished"]);
    expect(g.result()).toMatchObject({ newRecord: false, firstRecord: true });
  });

  it("value 0 이면 firstRecord 도 아니다", () => {
    const g = game("runnerEndless", [[0.05, WALL]]);
    run(g, 0.2);
    expect(g.result()).toMatchObject({ value: 0, newRecord: false, firstRecord: false });
  });
});

describe("큰 dt 와 끝난 뒤", () => {
  it("큰 dt(5초) 한 번에도 그 사이의 줄을 순서대로 모두 판정한다 (무한: 첫 블록에서 끝남)", () => {
    const g = game("runnerEndless", [[2, GAP], [3, WALL], [4, GAP]]);
    const events = g.step(5, []);
    expect(events).toEqual([{ type: "evaded", via: "dodge", combo: 1 }, { type: "crashed" }, { type: "finished" }]);
    expect(g.distanceM).toBeCloseTo(distanceAt("runnerEndless", 3));
    expect(g.timeS).toBeCloseTo(3);
    expect(g.result().tally).toEqual({ dodged: 1, opened: 0, crashed: 1 });
  });

  it("큰 dt 에서도 챌린지는 줄을 건너뛰지 않는다", () => {
    const g = game("runner30", [[2, GAP], [3, GAP], [4, GAP]]);
    const events = g.step(5, []);
    expect(events.filter((e) => e.type === "evaded")).toHaveLength(3);
    expect(g.timeS).toBeCloseTo(5);
  });

  it("over 뒤 step 은 [] 이고 상태가 변하지 않는다", () => {
    const g = game("runnerEndless", [[2, WALL]]);
    run(g, 2.2);
    const snapshot = { t: g.timeS, d: g.distanceM, lane: g.lane, score: g.score };
    expect(g.step(1, [LEFT, OPEN])).toEqual([]);
    expect({ t: g.timeS, d: g.distanceM, lane: g.lane, score: g.score }).toEqual(snapshot);
  });

  it("course 를 주지 않으면 시드로 만든 코스를 달린다", () => {
    const g = new RunnerGame("runnerEndless", 5, null);
    run(g, 1);
    expect(g.rows.length).toBeGreaterThan(0);
    expect(g.rows[0].id).toBe(0);
  });
});
