import { describe, expect, it } from "vitest";
import type { PinchState } from "@/lib/frame";
import { BeanGame } from "./game";
import type { Layout } from "./layout";
import { createLoopState, hintFor, hudText, stepGame, type LoopEvent } from "./loop";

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

function pinch(over: Partial<PinchState> = {}): PinchState {
  return { visible: true, point: { x: 0, y: 0 }, held: false, grabs: 0, releases: 0, lastRelease: null, ...over };
}

/** 이벤트를 모으는 핸들러 */
function recorder() {
  const events: LoopEvent[] = [];
  return { events, on: (e: LoopEvent) => events.push(e) };
}

describe("stepGame", () => {
  it("grabs 가 늘면 집기를 시도하고, 콩을 잡았을 때만 grab 이벤트", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();

    stepGame(game, pinch({ grabs: 1, point: { x: 500, y: 500 } }), 1000, state, r.on);
    expect(r.events).toEqual([]);
    expect(game.heldId).toBeNull();

    stepGame(game, pinch({ grabs: 2, held: true, point: { x: 100, y: 100 } }), 1100, state, r.on);
    expect(r.events).toEqual(["grab"]);
    expect(game.heldId).toBe(0);

    // 같은 grabs 값이면 다시 집지 않는다
    stepGame(game, pinch({ grabs: 2, held: true, point: { x: 130, y: 100 } }), 1200, state, r.on);
    expect(r.events).toEqual(["grab"]);
  });

  it("releases 가 늘면 그릇 위는 score, 밖은 drop", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();

    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 100, y: 100 } }), 1000, state, r.on);
    stepGame(game, pinch({ grabs: 1, releases: 1, lastRelease: "released", point: BOWL }), 2000, state, r.on);
    expect(r.events).toEqual(["grab", "score"]);
    expect(game.inBowl).toBe(1);

    stepGame(game, pinch({ grabs: 2, held: true, point: { x: 130, y: 100 } }), 3000, state, r.on);
    stepGame(game, pinch({ grabs: 2, releases: 2, lastRelease: "released", point: { x: 300, y: 300 } }), 4000, state, r.on);
    expect(r.events).toEqual(["grab", "score", "grab", "drop"]);
  });

  it("lost 로 놓이면 그릇 위여도 drop", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();
    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 100, y: 100 } }), 1000, state, r.on);
    stepGame(game, pinch({ grabs: 1, releases: 1, lastRelease: "lost", point: BOWL, visible: false }), 2000, state, r.on);
    expect(r.events).toEqual(["grab", "drop"]);
  });

  it("held 면 매 프레임 든 콩을 옮긴다", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();
    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 100, y: 100 } }), 1000, state, r.on);
    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 250, y: 260 } }), 1033, state, r.on);
    expect(game.beans[0]).toMatchObject({ x: 250, y: 260, state: "held" });
  });

  it("time10 마지막 콩이 들어가면 score 뒤 finish 를 내고 done 을 돌려준다", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();
    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 100, y: 100 } }), 1000, state, r.on);
    const out = stepGame(game, pinch({ grabs: 1, releases: 1, lastRelease: "released", point: BOWL }), 3500, state, r.on);
    expect(out).toBe("done");
    expect(r.events).toEqual(["grab", "score", "finish"]);
    expect(game.result()).toEqual({ mode: "time10", ms: 2500 });

    // 끝난 뒤에는 아무 일도 없다
    expect(stepGame(game, pinch({ grabs: 2, releases: 1, point: { x: 100, y: 100 } }), 4000, state, r.on)).toBeNull();
    expect(r.events).toHaveLength(3);
  });

  it("count30: 남은 3초·2초·1초를 처음 지날 때 tick 을 한 번씩, 30초에 finish", () => {
    const game = new BeanGame("count30", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    const state = createLoopState(pinch());
    const r = recorder();
    stepGame(game, pinch({ grabs: 1, held: true, point: { x: 100, y: 100 } }), 1000, state, r.on);
    const held = pinch({ grabs: 1, held: true, point: { x: 200, y: 200 } });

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
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }, { x: 130, y: 100 }]));
    expect(hudText(game, 500)).toEqual({ timer: "00:00.00", count: "0 / 2" });
    game.grab({ x: 100, y: 100 }, 1000);
    game.release(BOWL, 2500, "released");
    expect(hudText(game, 3700)).toEqual({ timer: "00:02.70", count: "1 / 2" });
  });

  it("count30: 남은 시간과 '넣은 수알'", () => {
    const game = new BeanGame("count30", layout([{ x: 100, y: 100 }]));
    expect(hudText(game, 500)).toEqual({ timer: "00:30.00", count: "0알" });
    game.grab({ x: 100, y: 100 }, 1000);
    game.release(BOWL, 2500, "released");
    expect(hudText(game, 11_000)).toEqual({ timer: "00:20.00", count: "1알" });
  });
});

describe("hintFor", () => {
  it("손이 없으면 none, 시작 전이면 ready, 그 뒤는 playing", () => {
    const game = new BeanGame("time10", layout([{ x: 100, y: 100 }]));
    expect(hintFor(game, pinch({ visible: false }))).toBe("none");
    expect(hintFor(game, pinch())).toBe("ready");
    game.grab({ x: 100, y: 100 }, 1000);
    expect(hintFor(game, pinch())).toBe("playing");
    expect(hintFor(game, pinch({ visible: false }))).toBe("none");
  });
});
