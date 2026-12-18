import { describe, expect, it } from "vitest";
import type { RunnerAction } from "./game";
import { advanceTutorial, motionNote } from "./tutorial";

const LEFT: RunnerAction = { type: "move", dir: -1 };
const RIGHT: RunnerAction = { type: "move", dir: 1 };
const OPEN: RunnerAction = { type: "open" };

describe("advanceTutorial", () => {
  it("left 에서 move −1 → right, move +1 은 그대로 left", () => {
    expect(advanceTutorial("left", [LEFT])).toBe("right");
    expect(advanceTutorial("left", [RIGHT])).toBe("left");
    expect(advanceTutorial("left", [OPEN])).toBe("left");
    expect(advanceTutorial("left", [])).toBe("left");
  });

  it("right 에서 move +1 → chop", () => {
    expect(advanceTutorial("right", [RIGHT])).toBe("chop");
    expect(advanceTutorial("right", [LEFT])).toBe("right");
    expect(advanceTutorial("right", [OPEN])).toBe("right");
  });

  it("chop 에서 open → done, 쳐내기만으로는 chop 유지", () => {
    expect(advanceTutorial("chop", [OPEN])).toBe("done");
    expect(advanceTutorial("chop", [])).toBe("chop");
    expect(advanceTutorial("chop", [LEFT, RIGHT])).toBe("chop");
  });

  it("한 프레임에 한 단계만 넘어간다", () => {
    expect(advanceTutorial("left", [LEFT, RIGHT, OPEN])).toBe("right");
    expect(advanceTutorial("right", [RIGHT, OPEN])).toBe("chop");
  });

  it("done 은 무엇이 와도 done", () => {
    expect(advanceTutorial("done", [LEFT, RIGHT, OPEN])).toBe("done");
    expect(advanceTutorial("done", [])).toBe("done");
  });
});

describe("motionNote", () => {
  it("쳐내기 단계: 느림·덜 꺾음만 알려 주고 되돌림과 인정은 조용하다", () => {
    expect(motionNote("left", { kind: "flick", verdict: "slow", dir: -1, t: 0 }, "ko")).toBe("조금 더 빠르게 쳐내 보세요");
    expect(motionNote("right", { kind: "flick", verdict: "short", dir: 1, t: 0 }, "ko")).toBe("손목을 조금 더 크게 꺾어 보세요");
    expect(motionNote("left", { kind: "flick", verdict: "return", dir: 1, t: 0 })).toBeNull();
    expect(motionNote("left", { kind: "flick", verdict: "flick", dir: 1, t: 0 })).toBeNull();
    expect(motionNote("left", { kind: "chop", verdict: "slow", t: 0 })).toBeNull();
  });

  it("내려치기 단계: 느림·짧음·비스듬을 알려 주고 쳐내기 기각은 조용하다", () => {
    expect(motionNote("chop", { kind: "chop", verdict: "slow", t: 0 }, "ko")).toBe("조금 더 빠르게 내려쳐 보세요");
    expect(motionNote("chop", { kind: "chop", verdict: "short", t: 0 }, "ko")).toBe("조금 더 길게 내려쳐 보세요");
    expect(motionNote("chop", { kind: "chop", verdict: "diagonal", t: 0 }, "ko")).toBe("똑바로 아래로 내려쳐 보세요");
    expect(motionNote("chop", { kind: "chop", verdict: "chop", t: 0 })).toBeNull();
    expect(motionNote("chop", { kind: "flick", verdict: "slow", dir: 1, t: 0 })).toBeNull();
  });

  it("영어", () => {
    expect(motionNote("left", { kind: "flick", verdict: "slow", dir: -1, t: 0 }, "en")).toBe("Flick a little faster");
    expect(motionNote("chop", { kind: "chop", verdict: "diagonal", t: 0 }, "en")).toBe("Chop straight down");
    expect(motionNote("chop", { kind: "chop", verdict: "chop", t: 0 }, "en")).toBeNull();
  });
});
