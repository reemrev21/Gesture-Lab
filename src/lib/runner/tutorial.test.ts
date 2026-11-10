import { describe, expect, it } from "vitest";
import type { RunnerAction } from "./game";
import { advanceTutorial } from "./tutorial";

const LEFT: RunnerAction = { type: "move", dir: -1 };
const RIGHT: RunnerAction = { type: "move", dir: 1 };
const OPEN: RunnerAction = { type: "open" };

describe("advanceTutorial", () => {
  it("left 에서 move −1 → right, move +1 은 그대로 left", () => {
    expect(advanceTutorial("left", [LEFT], "busy")).toBe("right");
    expect(advanceTutorial("left", [RIGHT], "busy")).toBe("left");
    expect(advanceTutorial("left", [OPEN], "back")).toBe("left");
    expect(advanceTutorial("left", [], "ready")).toBe("left");
  });

  it("right 에서 move +1 → flip", () => {
    expect(advanceTutorial("right", [RIGHT], "busy")).toBe("flip");
    expect(advanceTutorial("right", [LEFT], "busy")).toBe("right");
    expect(advanceTutorial("right", [OPEN], "back")).toBe("right");
  });

  it("flip 에서 open → return, open 없이 hand ready 여도 flip 유지", () => {
    expect(advanceTutorial("flip", [OPEN], "back")).toBe("return");
    expect(advanceTutorial("flip", [], "ready")).toBe("flip");
    expect(advanceTutorial("flip", [LEFT, RIGHT], "ready")).toBe("flip");
  });

  it("return 에서 hand ready → done, back·busy·none 은 return 유지", () => {
    expect(advanceTutorial("return", [], "ready")).toBe("done");
    expect(advanceTutorial("return", [], "back")).toBe("return");
    expect(advanceTutorial("return", [], "busy")).toBe("return");
    expect(advanceTutorial("return", [], "none")).toBe("return");
    expect(advanceTutorial("return", [OPEN], "back")).toBe("return");
  });

  it("한 프레임에 한 단계만 넘어간다", () => {
    expect(advanceTutorial("left", [LEFT, RIGHT, OPEN], "ready")).toBe("right");
    expect(advanceTutorial("flip", [OPEN], "ready")).toBe("return");
  });

  it("done 은 무엇이 와도 done", () => {
    expect(advanceTutorial("done", [LEFT, RIGHT, OPEN], "ready")).toBe("done");
    expect(advanceTutorial("done", [], "none")).toBe("done");
  });
});
