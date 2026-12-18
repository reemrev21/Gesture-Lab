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
    const g = new BladeGame(VIEW, seeded(1), "ko");
    const w = g.fruits[0];
    const slow: HandCut = { ...idle, move: { a: { x: w.x - 2 * w.r, y: w.y }, b: { x: w.x + 2 * w.r, y: w.y } }, speed: 0.4 };
    expect(g.step(0.016, [slow])).toEqual([]);
    expect(g.phase).toBe("ready");
    expect(g.log.at(-1)).toContain("느림");
  });

  it("판정 기록은 영어로도 남는다", () => {
    const g = new BladeGame(VIEW, seeded(1), "en");
    const w = g.fruits[0];
    const slow: HandCut = { ...idle, move: { a: { x: w.x - 2 * w.r, y: w.y }, b: { x: w.x + 2 * w.r, y: w.y } }, speed: 0.4 };
    g.step(0.016, [slow]);
    expect(g.log.at(-1)).toMatch(/slow 0\.40 </);
    g.step(0, [through(g.fruits[0])]);
    expect(g.log.at(-1)).toMatch(/cut start watermelon/);
    expect(g.log.join("\n")).not.toMatch(/[가-힣]/);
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
  it("과일 하나에 +1, 연속 +1", () => {
    const g = started();
    const ev = cutOne(g, place(g, 0), 2);
    expect(types(ev)).toEqual(["slice"]);
    expect(ev[0]).toMatchObject({ wide: false });
    expect(g.score).toBe(1);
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

  it("연속 fever.streak 개면 피버, 점수 2배, 놓침 무시, 10초 뒤 끝나고 연속 0", () => {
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

describe("손날 (피버 중 넓은 칼날)", () => {
  function toFever(g: BladeGame): void {
    for (let i = 0; i < BLADE.fever.streak; i++) cutOne(g, place(g, i % 20), 100 + i);
    expect(g.fever).toBe(true);
  }

  /** y=600 줄을 가로로 지나는 손날 스윙 */
  const bladeSwing = (strokeId: number, extra: Partial<HandCut> = {}): HandCut => ({
    hand: "Left",
    cutting: false,
    bladeOn: true,
    swinging: true,
    started: true,
    speed: 2,
    strokeId,
    segment: { a: { x: 100, y: 600 }, b: { x: 900, y: 600 } },
    ...extra,
  });

  const short = Math.min(VIEW.width, VIEW.height);

  it("피버가 아니면 손날은 아무것도 안 베고 휘두름 소리도 없다", () => {
    const g = started();
    const f = g.spawnAt("orange", 300, 600);
    const ev = g.step(0, [bladeSwing(200)]);
    expect(ev).toEqual([]);
    expect(g.fruits).toContain(f);
    expect(g.score).toBe(0);
  });

  it("피버 중 손날은 판정원보다 bladeReach 만큼 넓게 벤다", () => {
    const g = started();
    toFever(g);
    const near = g.spawnAt("orange", 300, 600);
    // 손가락이면 빗나갈 거리: 판정원 밖, 넓힌 폭 안
    const off = near.hitR + BLADE.fever.bladeReach * short * 0.8;
    const wideOnly = g.spawnAt("apple", 600, 600 - off);
    const far = g.spawnAt("kiwi", 800, 600 - wideOnly.hitR - BLADE.fever.bladeReach * short - 10);

    const score = g.score;
    const ev = g.step(0, [bladeSwing(300)]);
    expect(types(ev)).toEqual(["swish", "slice", "slice"]);
    expect(ev.find((e) => e.type === "swish")).toMatchObject({ blade: true });
    expect(ev.filter((e) => e.type === "slice").every((e) => e.type === "slice" && e.wide)).toBe(true);
    expect(g.fruits).not.toContain(near);
    expect(g.fruits).not.toContain(wideOnly);
    expect(g.fruits).toContain(far);
    expect(g.score).toBe(score + 2 * BLADE.fever.mul);
  });

  it("같은 폭이라도 손가락은 넓게 베지 않는다", () => {
    const g = started();
    toFever(g);
    const f = g.spawnAt("apple", 600, 0);
    f.y = 600 - f.hitR - BLADE.fever.bladeReach * short * 0.8;
    g.step(0, [{ ...bladeSwing(300), bladeOn: false, cutting: true, hand: "Right" }]);
    expect(g.fruits).toContain(f);
  });

  it("멈춤 없이 바로 다음 스윙으로 또 벤다, 한 스윙 3개면 콤보", () => {
    const g = started();
    toFever(g);
    for (const x of [300, 500, 700]) g.spawnAt("orange", x, 600);
    expect(types(g.step(0, [bladeSwing(300)])).filter((t) => t === "slice")).toHaveLength(3);
    expect(types(g.step(0.016, [{ ...bladeSwing(300), started: false, swinging: false, segment: null }]))).toContain("combo");
    const next = g.spawnAt("kiwi", 400, 600);
    g.step(0.016, [bladeSwing(301)]);
    expect(g.fruits).not.toContain(next);
  });

  it("스윙이 아닌 손날은 피버라도 안 벤다", () => {
    const g = started();
    toFever(g);
    const f = g.spawnAt("orange", 300, 600);
    g.step(0, [bladeSwing(300, { swinging: false, started: false, segment: null })]);
    expect(g.fruits).toContain(f);
  });

  it("시작 수박은 손날로 못 벤다", () => {
    const g = new BladeGame(VIEW, seeded(1));
    const w = g.fruits[0];
    g.step(0, [bladeSwing(1, { segment: { a: { x: w.x - 2 * w.r, y: w.y }, b: { x: w.x + 2 * w.r, y: w.y } } })]);
    expect(g.phase).toBe("ready");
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
