import { describe, expect, it } from "vitest";
import type { Vec2 } from "@/lib/gesture/types";
import { BeanGame } from "./game";
import type { Layout } from "./layout";
import { createLoopState, debugText, edgeContact, type GameInput, hintFor, hudText, type LoopEvent, type LoopState, stepGame } from "./loop";

function layout(beans: { x: number; y: number }[]): Layout {
  return {
    beans,
    bowl: { x: 600, y: 300, r: 50 },
    beanR: 10,
    grabR: 24,
    roll: { min: 20, max: 40 },
    bounds: { x0: 0, y0: 0, x1: 800, y1: 800 },
  };
}

const BOWL = { x: 600, y: 300 };
const BEAN0 = { x: 100, y: 100 };
const BEAN1 = { x: 130, y: 100 };
/** 인식 간격(ms). 30fps */
const DT = 33;

function input(over: Partial<GameInput> = {}): GameInput {
  return { ratio: 0.8, point: { x: 0, y: 0 }, visible: true, detectCount: 0, ...over };
}

/** 이벤트를 모으는 핸들러 */
function recorder() {
  const events: LoopEvent[] = [];
  return { events, on: (e: LoopEvent) => events.push(e) };
}

/**
 * 인식 프레임을 순서대로 넣는 도우미. 호출마다 detectCount 가 1 늘고 시각이 DT 만큼 간다.
 * ratio 가 null 이면 손이 안 보이는 프레임(visible false, point 는 마지막 값 유지).
 */
function feeder(game: BeanGame, state: LoopState, on: (e: LoopEvent) => void) {
  let detectCount = 0;
  let now = 1000;
  return {
    feed(ratio: number | null, point: Vec2) {
      detectCount += 1;
      now += DT;
      return stepGame(game, { ratio, point, visible: ratio !== null, detectCount }, now, state, on);
    },
    /** 인식 없이 rAF 만 한 번 더 돈 프레임 */
    repeat(ratio: number | null, point: Vec2) {
      now += 16;
      return stepGame(game, { ratio, point, visible: ratio !== null, detectCount }, now, state, on);
    },
    now: () => now,
  };
}

function grabBean(f: ReturnType<typeof feeder>, at: Vec2) {
  f.feed(0.2, at);
  f.feed(0.2, at);
}

describe("stepGame 집기", () => {
  it("비율이 close 아래로 두 인식 프레임 연속이면 집고, 콩이 잡혔을 때만 grab 이벤트", () => {
    const game = new BeanGame("time10", layout([BEAN0, BEAN1]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    f.feed(0.2, BEAN0);
    expect(r.events).toEqual([]);
    expect(game.heldId).toBeNull();

    f.feed(0.2, BEAN0);
    expect(r.events).toEqual(["grab"]);
    expect(game.heldId).toBe(0);
    expect(state.held).toBe(true);
  });

  it("콩이 없는 곳에서 집으면 손은 held 지만 콩은 없고 이벤트도 없다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, { x: 500, y: 500 });
    expect(r.events).toEqual([]);
    expect(game.heldId).toBeNull();
    expect(state.held).toBe(true);
  });

  it("detectCount 가 그대로면(인식 없이 rAF 만 돈 프레임) 판정을 다시 돌리지 않는다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    f.feed(0.2, BEAN0);
    f.repeat(0.2, BEAN0);
    f.repeat(0.2, BEAN0);
    f.repeat(0.2, BEAN0);
    expect(r.events).toEqual([]);

    f.feed(0.2, BEAN0);
    expect(r.events).toEqual(["grab"]);
  });

  it("콩 없는 곳에서 쥔 채로 콩 위를 지나가면 그때 집힌다 (끌어 잡기)", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, { x: 500, y: 500 });
    f.feed(0.2, { x: 300, y: 300 });
    expect(r.events).toEqual([]);
    expect(state.held).toBe(true);

    f.feed(0.2, BEAN0);
    expect(r.events).toEqual(["grab"]);
    expect(game.heldId).toBe(0);
  });

  it("벌린 채로 콩 위를 지나가면 집히지 않는다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    f.feed(0.8, BEAN0);
    f.feed(0.8, BEAN0);
    f.feed(0.8, BEAN0);
    expect(r.events).toEqual([]);
    expect(game.heldId).toBeNull();
  });

  it("게임 전용 판정은 전역값보다 너그럽다: 0.3 도 집고, 0.5 에서는 놓지 않는다", () => {
    const game = new BeanGame("time10", layout([BEAN0, BEAN1]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    f.feed(0.3, BEAN0);
    f.feed(0.3, BEAN0);
    expect(r.events).toEqual(["grab"]);

    for (let i = 0; i < 4; i++) f.feed(0.5, BOWL);
    expect(r.events).toEqual(["grab"]);
    expect(state.held).toBe(true);

    f.feed(0.6, BOWL);
    f.feed(0.6, BOWL);
    f.feed(0.6, BOWL);
    expect(r.events).toEqual(["grab", "score"]);
  });
});

describe("stepGame 놓기", () => {
  it("열림이 세 인식 프레임 연속이면 놓는다: 그릇 위는 score, 밖은 drop", () => {
    const game = new BeanGame("time10", layout([BEAN0, BEAN1]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    f.feed(0.6, BOWL);
    f.feed(0.6, BOWL);
    expect(r.events).toEqual(["grab"]);
    expect(state.held).toBe(true);
    f.feed(0.6, BOWL);
    expect(r.events).toEqual(["grab", "score"]);
    expect(game.inBowl).toBe(1);
    expect(state.held).toBe(false);
    expect(state.lastRelease).toBe("released");

    grabBean(f, BEAN1);
    f.feed(0.6, { x: 300, y: 300 });
    f.feed(0.6, { x: 300, y: 300 });
    f.feed(0.6, { x: 300, y: 300 });
    expect(r.events).toEqual(["grab", "score", "grab", "drop"]);
  });

  it("빠르게 움직여 비율이 한두 프레임 튀어도 놓지 않는다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    f.feed(0.7, { x: 200, y: 150 });
    f.feed(0.7, { x: 300, y: 200 });
    f.feed(0.2, { x: 400, y: 250 });
    f.feed(0.7, { x: 500, y: 280 });
    f.feed(0.7, { x: 550, y: 290 });
    expect(r.events).toEqual(["grab"]);
    expect(state.held).toBe(true);
    expect(game.beans[0]).toMatchObject({ state: "held", x: 550, y: 290 });
  });

  it("손이 사라져도 800ms 안에는 들고 있고, 넘기면 lost 로 떨어진다(그릇 위여도)", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    const lastSeen = f.now();

    let frames = 0;
    while (state.held && frames < 100) {
      f.feed(null, BOWL);
      frames += 1;
    }
    expect(f.now() - lastSeen).toBeGreaterThanOrEqual(800);
    expect(f.now() - lastSeen).toBeLessThan(800 + DT);
    expect(r.events).toEqual(["grab", "drop"]);
    expect(state.lastRelease).toBe("lost");
    expect(game.inBowl).toBe(0);
    expect(game.beans[0].state).toBe("table");
  });

  it("손이 잠깐 사라졌다 돌아오면 계속 들고 있다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    for (let i = 0; i < 10; i++) f.feed(null, { x: 300, y: 300 });
    f.feed(0.2, { x: 320, y: 300 });
    expect(state.held).toBe(true);
    expect(r.events).toEqual(["grab"]);
    expect(game.beans[0]).toMatchObject({ state: "held", x: 320, y: 300 });
  });
});

describe("stepGame 이동·진행", () => {
  it("held 면 인식이 없는 프레임에서도 든 콩을 옮긴다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    f.repeat(0.2, { x: 250, y: 260 });
    expect(game.beans[0]).toMatchObject({ x: 250, y: 260, state: "held" });
  });

  it("time10 마지막 콩이 들어가면 score 뒤 finish 를 내고 done 을 돌려준다", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    const r = recorder();
    const f = feeder(game, state, r.on);

    grabBean(f, BEAN0);
    const startedAt = f.now();
    f.feed(0.6, BOWL);
    f.feed(0.6, BOWL);
    const out = f.feed(0.6, BOWL);
    expect(out).toBe("done");
    expect(r.events).toEqual(["grab", "score", "finish"]);
    expect(game.result()).toEqual({ mode: "time10", ms: f.now() - startedAt });

    // 끝난 뒤에는 아무 일도 없다
    expect(f.feed(0.2, BEAN0)).toBeNull();
    expect(f.feed(0.2, BEAN0)).toBeNull();
    expect(r.events).toHaveLength(3);
  });

  it("count30: 남은 3초·2초·1초를 처음 지날 때 tick 을 한 번씩, 30초에 finish", () => {
    const game = new BeanGame("count30", layout([BEAN0, BEAN1]));
    const state = createLoopState();
    const r = recorder();
    stepGame(game, input({ ratio: 0.2, point: BEAN0, detectCount: 1 }), 967, state, r.on);
    stepGame(game, input({ ratio: 0.2, point: BEAN0, detectCount: 2 }), 1000, state, r.on);
    expect(r.events).toEqual(["grab"]);
    // 인식 없이 rAF 만 도는 프레임들 (detectCount 그대로)
    const held = input({ ratio: 0.2, point: { x: 200, y: 200 }, detectCount: 2 });

    stepGame(game, held, 27_999, state, r.on);
    expect(r.events).toEqual(["grab"]);
    stepGame(game, held, 28_000, state, r.on);
    stepGame(game, held, 28_033, state, r.on);
    expect(r.events).toEqual(["grab", "tick"]);
    stepGame(game, held, 29_010, state, r.on);
    stepGame(game, held, 30_050, state, r.on);
    expect(r.events).toEqual(["grab", "tick", "tick", "tick"]);

    expect(stepGame(game, held, 31_000, state, r.on)).toBe("done");
    expect(r.events).toEqual(["grab", "tick", "tick", "tick", "finish"]);
    expect(game.result()).toEqual({ mode: "count30", count: 0, lastInMs: 0 });
  });
});

describe("hudText", () => {
  it("time10: 경과 시간과 '넣은 수 / 전체'", () => {
    const game = new BeanGame("time10", layout([BEAN0, BEAN1]));
    expect(hudText(game, 500)).toEqual({ timer: "00:00.00", count: "0 / 2" });
    game.grab(BEAN0, 1000);
    game.release(BOWL, 2500, "released");
    expect(hudText(game, 3700)).toEqual({ timer: "00:02.70", count: "1 / 2" });
  });

  it("count30: 남은 시간과 '넣은 수알'", () => {
    const game = new BeanGame("count30", layout([BEAN0]));
    expect(hudText(game, 500, "ko")).toEqual({ timer: "00:30.00", count: "0알" });
    game.grab(BEAN0, 1000);
    game.release(BOWL, 2500, "released");
    expect(hudText(game, 11_000, "ko")).toEqual({ timer: "00:20.00", count: "1알" });
  });

  it("count30 영어: 단수·복수", () => {
    const game = new BeanGame("count30", layout([BEAN0]));
    expect(hudText(game, 500, "en").count).toBe("0 beans");
    game.grab(BEAN0, 1000);
    game.release(BOWL, 2500, "released");
    expect(hudText(game, 11_000, "en").count).toBe("1 bean");
  });
});

describe("hintFor", () => {
  it("손이 없으면 none, 시작 전이면 ready, 그 뒤는 playing", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    expect(hintFor(game, { visible: false })).toBe("none");
    expect(hintFor(game, { visible: true })).toBe("ready");
    game.grab(BEAN0, 1000);
    expect(hintFor(game, { visible: true })).toBe("playing");
    expect(hintFor(game, { visible: false })).toBe("none");
  });
});

describe("debugText", () => {
  it("비율·집게 상태·가장 가까운 콩까지 거리/집기 반경·마지막 놓기 이유를 한 줄로", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    /** BEAN0 까지 300px */
    const far = { x: 400, y: 100 };
    expect(debugText(game, input({ ratio: null, point: far }), state, "ko")).toBe("집게 — ○ · 콩 300/24px");
    expect(debugText(game, input({ ratio: 0.1834, point: { x: 110, y: 100 } }), state, "ko")).toBe("집게 0.18 ○ · 콩 10/24px");
    state.held = true;
    expect(debugText(game, input({ ratio: 0.2, point: far }), state, "ko")).toBe("집게 0.20 ● · 콩 300/24px");
    state.held = false;
    state.lastRelease = "lost";
    expect(debugText(game, input({ ratio: null, point: far }), state, "ko")).toBe("집게 — ○ · 콩 300/24px · 놓기 lost");
    state.lastRelease = "released";
    expect(debugText(game, input({ ratio: 0.5, point: far }), state, "ko")).toBe("집게 0.50 ○ · 콩 300/24px · 놓기 released");
  });

  it("탁자에 콩이 없으면 거리 대신 —", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    game.grab(BEAN0, 1000);
    const state = createLoopState();
    state.held = true;
    expect(debugText(game, input({ ratio: 0.2, point: BEAN0 }), state, "ko")).toBe("집게 0.20 ● · 콩 —");
  });

  it("영어", () => {
    const game = new BeanGame("time10", layout([BEAN0]));
    const state = createLoopState();
    state.lastRelease = "lost";
    expect(debugText(game, input({ ratio: null, point: { x: 400, y: 100 } }), state, "en")).toBe(
      "pinch — ○ · bean 300/24px · release lost",
    );
  });
});

describe("edgeContact", () => {
  const bounds = { x0: 100, y0: 100, x1: 900, y1: 700 };
  const grabR = 40;

  it("가장자리에서 집기 반경보다 멀면 닿지 않은 것", () => {
    expect(edgeContact(bounds, { x: 500, y: 400 }, grabR)).toEqual({ side: null, strength: 0 });
    // 정확히 반경만큼 떨어진 곳도 아직 닿지 않음
    expect(edgeContact(bounds, { x: 140, y: 400 }, grabR)).toEqual({ side: null, strength: 0 });
  });

  it("집기 링이 변에 걸치면 그 변과 세기(0~1). 반경의 절반 안쪽이면 0.5", () => {
    expect(edgeContact(bounds, { x: 120, y: 400 }, grabR)).toEqual({ side: "left", strength: 0.5 });
    expect(edgeContact(bounds, { x: 890, y: 400 }, grabR)).toEqual({ side: "right", strength: 0.75 });
    expect(edgeContact(bounds, { x: 500, y: 110 }, grabR)).toEqual({ side: "top", strength: 0.75 });
    expect(edgeContact(bounds, { x: 500, y: 680 }, grabR)).toEqual({ side: "bottom", strength: 0.5 });
  });

  it("변 위나 바깥이면 세기 1", () => {
    expect(edgeContact(bounds, { x: 100, y: 400 }, grabR)).toEqual({ side: "left", strength: 1 });
    expect(edgeContact(bounds, { x: 30, y: 400 }, grabR)).toEqual({ side: "left", strength: 1 });
    expect(edgeContact(bounds, { x: 500, y: 950 }, grabR)).toEqual({ side: "bottom", strength: 1 });
  });

  it("모서리 근처에서는 더 가까운 변을 고른다", () => {
    expect(edgeContact(bounds, { x: 130, y: 110 }, grabR).side).toBe("top");
    expect(edgeContact(bounds, { x: 110, y: 130 }, grabR).side).toBe("left");
  });
});
