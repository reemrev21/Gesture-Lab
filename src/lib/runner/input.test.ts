import { describe, expect, it } from "vitest";
import type { MotionFrame } from "./shoo";
import { createInputState, handStatus, readActions } from "./input";

const motion = (over: Partial<MotionFrame> = {}): MotionFrame => ({
  visible: true,
  flicks: 0,
  lastFlickDir: 1,
  chops: 0,
  seq: 0,
  last: null,
  ...over,
});

describe("readActions", () => {
  it("시작 때 카운터가 이미 쌓여 있어도 첫 readActions 는 []", () => {
    const m = motion({ flicks: 7, chops: 3 });
    const state = createInputState(m);
    expect(readActions(m, state)).toEqual([]);
  });

  it("flicks +1, lastFlickDir −1 → move −1 / +1 → move +1", () => {
    const m = motion();
    const state = createInputState(m);
    m.flicks += 1;
    m.lastFlickDir = -1;
    expect(readActions(m, state)).toEqual([{ type: "move", dir: -1 }]);
    expect(readActions(m, state)).toEqual([]);
    m.flicks += 1;
    m.lastFlickDir = 1;
    expect(readActions(m, state)).toEqual([{ type: "move", dir: 1 }]);
  });

  it("flicks 가 한 프레임에 2 늘어도 move 는 하나", () => {
    const m = motion();
    const state = createInputState(m);
    m.flicks += 2;
    expect(readActions(m, state)).toEqual([{ type: "move", dir: 1 }]);
    expect(readActions(m, state)).toEqual([]);
  });

  it("chops +1 → open", () => {
    const m = motion();
    const state = createInputState(m);
    m.chops += 1;
    expect(readActions(m, state)).toEqual([{ type: "open" }]);
    expect(readActions(m, state)).toEqual([]);
  });

  it("같은 프레임의 쳐내기와 내려치기는 move 다음 open", () => {
    const m = motion();
    const state = createInputState(m);
    m.flicks += 1;
    m.lastFlickDir = -1;
    m.chops += 1;
    expect(readActions(m, state)).toEqual([{ type: "move", dir: -1 }, { type: "open" }]);
  });

  it("카운터가 줄면(인식기를 새로 만듦) 동작 없이 기준만 다시 맞춘다", () => {
    const m = motion({ flicks: 5, chops: 5 });
    const state = createInputState(m);
    m.flicks = 0;
    m.chops = 0;
    expect(readActions(m, state)).toEqual([]);
    m.flicks = 1;
    expect(readActions(m, state)).toEqual([{ type: "move", dir: 1 }]);
  });
});

describe("handStatus", () => {
  it("손이 안 보이면 none, 보이면 ready", () => {
    expect(handStatus(motion({ visible: false }))).toBe("none");
    expect(handStatus(motion())).toBe("ready");
  });
});
