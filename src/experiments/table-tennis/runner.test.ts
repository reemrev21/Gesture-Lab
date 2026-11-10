import { describe, expect, it } from "vitest";
import { handHint, MatchRunner, reasonText, scoreText, shotText } from "./runner";
import { PULL_S } from "./Scene";

describe("HUD 문구", () => {
  it("타구: 속도와 회전 이름, 상대 공이면 앞에 '상대'", () => {
    expect(shotText({ by: "player", kind: "backspin", kmh: 33.6 })).toBe("34 km/h · 백스핀!");
    expect(shotText({ by: "opp", kind: "topspin", kmh: 20 })).toBe("상대 20 km/h · 톱스핀!");
  });
  it("실점 이유: 상대가 실점했으면 '상대 ' 를 붙인다", () => {
    expect(reasonText({ winner: "opp", reason: "net" })).toBe("네트");
    expect(reasonText({ winner: "player", reason: "out" })).toBe("상대 아웃");
  });
  it("손 안내는 고른 손 이름", () => {
    expect(handHint("Right")).toBe("오른손을 화면에 보여 주세요");
    expect(handHint("Left")).toBe("왼손을 화면에 보여 주세요");
  });
  it("점수", () => {
    expect(scoreText({ player: 3, opp: 2 })).toBe("나 3 : 2 상대");
  });
});

describe("MatchRunner 라켓 당김", () => {
  const els = { score: null, serveMe: null, serveOpp: null, shot: null, reason: null, hint: null, debug: null };

  it("그리기 시간만큼 줄고, 일시정지 중에는 그대로다", () => {
    const r = new MatchRunner({ hand: "Right", difficulty: "normal" }, 1);
    r.fx.pull = PULL_S;
    r.fx.pullTo = { x: 0, y: 1, z: 1.37 };
    expect(r.tick(0.03, els)).toBe(0.03);
    expect(r.fx.pull).toBeCloseTo(PULL_S - 0.03, 6);
    r.setPaused(true);
    expect(r.tick(0.03, els)).toBe(0);
    expect(r.fx.pull).toBeCloseTo(PULL_S - 0.03, 6);
    r.setPaused(false);
    r.tick(0.1, els);
    expect(r.fx.pull).toBe(0);
    r.dispose();
  });
});
