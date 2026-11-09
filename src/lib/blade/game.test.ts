import { describe, expect, it } from "vitest";
import { BladeGame, type Fruit, type GameEvent, type HandCut } from "./game";
import { BLADE } from "./options";
import { seeded } from "./spawn.test";

const VIEW = { width: 1280, height: 720 };

/** 과일을 가로로 관통하는 빠른 칼날 */
function through(f: { x: number; y: number; r: number }, strokeId = 1, extra: Partial<HandCut> = {}): HandCut {
  return {
    hand: "Right",
    cutting: true,
    bladeOn: false,
    swinging: true,
    started: false,
    speed: 2,
    strokeId,
    segment: { a: { x: f.x - 2 * f.r, y: f.y }, b: { x: f.x + 2 * f.r, y: f.y } },
    ...extra,
  };
}

const idle: HandCut = { hand: "Right", cutting: true, bladeOn: false, swinging: false, started: false, speed: 0, strokeId: 1, segment: null };

const types = (ev: GameEvent[]) => ev.map((e) => e.type);

/** 준비 수박을 베어 play 로 넘긴 게임 */
function started(): BladeGame {
  const g = new BladeGame(VIEW, seeded(7));
  g.step(0, [through(g.fruits[0], 1)]);
  g.step(0, [idle]);
  expect(g.phase).toBe("play");
  return g;
}

/** 화면 가운데 근처 줄에 겹치지 않게 띄운다 */
function place(g: BladeGame, i: number, kind: Fruit["kind"] = "orange"): Fruit {
  return g.spawnAt(kind, 100 + (i % 10) * 110, 200 + Math.floor(i / 10) * 200);
}

/** 과일 하나를 새 스윙 하나로 벤다 */
function cutOne(g: BladeGame, f: Fruit, strokeId: number): GameEvent[] {
  const ev = g.step(0, [through(f, strokeId)]);
  return ev.concat(g.step(0, [{ ...idle, strokeId }]));
}

describe("준비 → 시작", () => {
  it("느린 손은 시작 수박을 못 벤다", () => {
    const g = new BladeGame(VIEW, seeded(1));
    const w = g.fruits[0];
    const slow: HandCut = { ...idle, move: { a: { x: w.x - 2 * w.r, y: w.y }, b: { x: w.x + 2 * w.r, y: w.y } }, speed: 0.4 };
    expect(g.step(0.016, [slow])).toEqual([]);
    expect(g.phase).toBe("ready");
    expect(g.log.at(-1)).toContain("느림");
  });

  it("빠른 칼날로 베면 play, 점수는 없다", () => {
    const g = new BladeGame(VIEW, seeded(1));
    const ev = g.step(0, [through(g.fruits[0])]);
    expect(types(ev)).toEqual(["slice", "start"]);
    expect(g.phase).toBe("play");
    expect(g.score).toBe(0);
    expect(g.halves).toHaveLength(2);
    expect(g.fruits).toHaveLength(0);
  });

  it("첫 파도는 1초 뒤", () => {
    const g = started();
    for (let i = 0; i < 19; i++) g.step(0.05, null);
    expect(g.fruits).toHaveLength(0);
    for (let i = 0; i < 8; i++) g.step(0.05, null);
    expect(g.fruits.length).toBeGreaterThan(0);
  });
});

describe("베기 · 콤보", () => {
  it("과일 하나에 +1, 게이지 +1, 연속 +1", () => {
    const g = started();
    const ev = cutOne(g, place(g, 0), 2);
    expect(types(ev)).toEqual(["slice"]);
    expect(g.score).toBe(1);
    expect(g.gauge).toBe(1);
    expect(g.streak).toBe(1);
  });

  it("칼날 자세가 아니면(주먹) 안 벤다", () => {
    const g = started();
    const f = place(g, 0);
    g.step(0, [through(f, 2, { cutting: false })]);
    expect(g.fruits).toContain(f);
  });

  it("한 스윙에 3개면 스윙이 끝날 때 +3 보너스", () => {
    const g = started();
    const a = g.spawnAt("orange", 300, 300);
    g.spawnAt("apple", 500, 300);
    g.spawnAt("kiwi", 700, 300);
    const ev1 = g.step(0, [{ ...through(a, 2), segment: { a: { x: 100, y: 300 }, b: { x: 900, y: 300 } } }]);
    expect(types(ev1)).toEqual(["slice", "slice", "slice"]);
    expect(g.score).toBe(3);
    const ev2 = g.step(0, [{ ...idle, strokeId: 2 }]);
    expect(ev2).toEqual([{ type: "combo", count: 3, bonus: 3, x: 700, y: 300 }]);
    expect(g.score).toBe(6);
    expect(g.result().maxCombo).toBe(3);
  });

  it("두 스윙에 나눠 벤 것은 콤보가 아니다", () => {
    const g = started();
    for (let i = 0; i < 3; i++) cutOne(g, place(g, i), 10 + i);
    expect(g.score).toBe(3);
  });
});

describe("놓침 · 폭탄 · 끝", () => {
  it("안 벤 과일이 아래로 떨어지면 놓침 1, 연속 0", () => {
    const g = started();
    cutOne(g, place(g, 0), 2);
    const f = g.spawnAt("lemon", 400, VIEW.height + 80, 0, 100);
    const ev = g.step(0.016, null);
    expect(types(ev)).toContain("miss");
    expect(g.fruits).not.toContain(f);
    expect(g.strikes).toBe(1);
    expect(g.streak).toBe(0);
  });

  it("떨어지는 폭탄은 아무 일도 아니다", () => {
    const g = started();
    g.spawnAt("bomb", 400, VIEW.height + 70, 0, 100);
    g.step(0.016, null);
    expect(g.strikes).toBe(0);
  });

  it("폭탄을 베면 목숨 하나, 연속 0", () => {
    const g = started();
    cutOne(g, place(g, 0), 2);
    const ev = cutOne(g, g.spawnAt("bomb", 600, 300), 3);
    expect(types(ev)).toEqual(["bomb"]);
    expect(g.strikes).toBe(1);
    expect(g.streak).toBe(0);
  });

  it("다섯 번째에 over, 0.8초 뒤 done", () => {
    const g = started();
    for (let i = 0; i < 4; i++) cutOne(g, g.spawnAt("bomb", 600, 300), 10 + i);
    expect(g.phase).toBe("play");
    const ev = cutOne(g, g.spawnAt("bomb", 600, 300), 20);
    expect(types(ev)).toContain("over");
    expect(g.phase).toBe("over");
    const later: GameEvent[] = [];
    for (let i = 0; i < 15; i++) later.push(...g.step(0.05, null));
    expect(g.phase).toBe("over");
    for (let i = 0; i < 2; i++) later.push(...g.step(0.05, null));
    expect(g.phase).toBe("done");
    expect(types(later).filter((t) => t === "done")).toHaveLength(1);
    // over 뒤에는 베기도 놓침도 없다
    expect(types(later)).not.toContain("miss");
  });
});

describe("피버", () => {
  function toFever(g: BladeGame): GameEvent[] {
    const ev: GameEvent[] = [];
    for (let i = 0; i < BLADE.fever.streak; i++) ev.push(...cutOne(g, place(g, i % 20), 100 + i));
    return ev;
  }

  it("연속 20개면 피버, 점수 2배, 놓침 무시, 10초 뒤 끝나고 연속 0", () => {
    const g = started();
    const ev = toFever(g);
    expect(types(ev).filter((t) => t === "fever-in")).toHaveLength(1);
    expect(g.fever).toBe(true);
    expect(g.result().fevers).toBe(1);

    const before = g.score;
    cutOne(g, place(g, 0), 500);
    expect(g.score).toBe(before + 2);

    g.spawnAt("lemon", 400, VIEW.height + 80, 0, 100);
    g.step(0.016, null);
    expect(g.strikes).toBe(0);

    const later: GameEvent[] = [];
    for (let i = 0; i < 220; i++) later.push(...g.step(0.05, null));
    expect(types(later)).toContain("fever-out");
    expect(types(later)).not.toContain("bomb");
    expect(g.fever).toBe(false);
    // 피버 중에 나온 과일은 피버가 끝난 뒤 떨어져도 놓침이 아니다
    expect(g.strikes).toBe(0);
    expect(g.streak).toBe(0);
  });
});

describe("일섬", () => {
  function fillGauge(g: BladeGame): void {
    for (let i = 0; i < BLADE.gaugeMax; i++) cutOne(g, place(g, i), 100 + i);
    expect(g.gaugeFull).toBe(true);
  }

  const bladeSwing = (strokeId: number, speed = 2): HandCut => ({
    hand: "Left",
    cutting: false,
    bladeOn: true,
    swinging: true,
    started: true,
    speed,
    strokeId,
    segment: { a: { x: 100, y: 600 }, b: { x: 200, y: 600 } },
  });

  it("게이지 15 + 손날 + 속도 1.8 → 0.25초 멈춘 뒤 모든 과일을 베고 폭탄은 무벌점", () => {
    const g = started();
    fillGauge(g);
    const score = g.score;
    const fruits = [g.spawnAt("orange", 300, 200), g.spawnAt("apple", 600, 250), g.spawnAt("kiwi", 900, 300)];
    const bomb = g.spawnAt("bomb", 700, 400);
    const ev = g.step(0, [bladeSwing(200)]);
    expect(types(ev)).toContain("special-start");
    expect(g.gauge).toBe(0);

    const y = fruits[0].y;
    // step 은 한 번에 0.05초까지만 진행한다
    expect(g.step(0.05, null).concat(g.step(0.05, null))).toEqual([]);
    expect(fruits[0].y).toBe(y);
    const ev2 = g.step(0.05, null).concat(g.step(0.05, null), g.step(0.05, null));
    expect(types(ev2).filter((t) => t === "slice")).toHaveLength(3);
    expect(types(ev2)).toContain("defuse");
    const sp = ev2.find((e) => e.type === "special");
    expect(sp).toMatchObject({ type: "special", count: 3, points: 6 });
    expect(g.score).toBe(score + 6);
    expect(g.strikes).toBe(0);
    expect(bomb.defused).toBe(true);
    for (const f of fruits) expect(g.fruits).not.toContain(f);
  });

  it("느린 손날 스윙은 일섬이 아니다", () => {
    const g = started();
    fillGauge(g);
    g.step(0, [bladeSwing(200, 1.5)]);
    expect(g.freeze).toBe(0);
    expect(g.gauge).toBe(BLADE.gaugeMax);
  });

  it("게이지가 덜 찼으면 손날은 아무것도 안 베고 스윙마다 gauge-empty 한 번", () => {
    const g = started();
    const f = g.spawnAt("orange", 150, 600);
    const e1 = g.step(0, [bladeSwing(200)]);
    const e2 = g.step(0, [{ ...bladeSwing(200), started: false }]);
    expect(types(e1)).toEqual(["swish", "gauge-empty"]);
    expect(types(e2)).toEqual([]);
    expect(g.fruits).toContain(f);
    const e3 = g.step(0, [bladeSwing(201)]);
    expect(types(e3)).toContain("gauge-empty");
  });
});

describe("창 크기 변경", () => {
  it("시작 수박은 새 가운데·새 크기로 옮기고, 이상한 크기는 무시한다", () => {
    const g = new BladeGame(VIEW, seeded(1));
    g.resize({ width: 800, height: 1000 });
    const w = g.fruits[0];
    expect(g.view).toEqual({ width: 800, height: 1000 });
    expect(w.x).toBe(400);
    expect(w.r).toBeCloseTo(0.13 * 800);
    g.resize({ width: 0, height: 0 });
    expect(g.view).toEqual({ width: 800, height: 1000 });
  });
});
