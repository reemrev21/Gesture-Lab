import { describe, expect, it } from "vitest";
import type { PhysEvent } from "./physics";
import { MatchScore, Referee, REASON_LABEL, type Player, type Verdict } from "./rules";
import { v3 } from "./vec";

const P = v3(0, 0.78, 0);
const tbl = (side: "player" | "opp"): PhysEvent => ({ type: "table", side, p: v3(0, 0.78, side === "player" ? 0.5 : -0.5), speed: 5 });
const net = (cord: boolean): PhysEvent => ({ type: "net", p: P, speed: 5, cord });
const floor: PhysEvent = { type: "floor", p: v3(0, 0.02, 0), speed: 3 };
const cross = (plane: "player" | "opp"): PhysEvent => ({ type: "cross", plane, p: v3(0, 0.9, plane === "player" ? 1.37 : -1.37), tFrac: 0.5 });

type Step = PhysEvent | { hit: Player };

function run(server: Player, steps: Step[]): (Verdict | null)[] {
  const r = new Referee();
  r.startServe(server);
  return steps.map((s) => ("hit" in s ? r.onHit(s.hit) : r.onPhys(s)));
}
const last = (vs: (Verdict | null)[]) => vs.filter(Boolean);

describe("Referee 서브", () => {
  it("서버 쪽 바운드 없이 리시버 쪽에 떨어지면 no-own-bounce", () => {
    expect(last(run("player", [tbl("opp")]))).toEqual([{ kind: "point", winner: "opp", loser: "player", reason: "no-own-bounce" }]);
  });
  it("서버 쪽 두 번이면 double", () => {
    expect(last(run("player", [tbl("player"), tbl("player")]))).toEqual([{ kind: "point", winner: "opp", loser: "player", reason: "double" }]);
  });
  it("네트에 막히면 net", () => {
    expect(last(run("player", [tbl("player"), net(false)]))).toEqual([{ kind: "point", winner: "opp", loser: "player", reason: "net" }]);
  });
  it("네트 윗변을 스치고 리시버 쪽에 들어가면 let", () => {
    expect(last(run("player", [tbl("player"), net(true), tbl("opp")]))).toEqual([{ kind: "let" }]);
  });
  it("상대 서브도 같은 규칙 (서버 쪽 바운드 없음)", () => {
    expect(last(run("opp", [tbl("player")]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "no-own-bounce" }]);
  });
});

describe("Referee 랠리", () => {
  const serve: Step[] = [tbl("player"), tbl("opp")];

  it("정상 서브 → 리턴 → 리턴은 판정 없음", () => {
    const vs = run("player", [...serve, { hit: "opp" }, net(true), tbl("player"), { hit: "player" }, tbl("opp")]);
    expect(last(vs)).toEqual([]);
  });
  it("리시버가 못 치고 끝선을 지나면 missed", () => {
    expect(last(run("player", [...serve, cross("opp")]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "missed" }]);
  });
  it("리시버 쪽 두 번이면 리시버 double", () => {
    expect(last(run("player", [...serve, tbl("opp")]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "double" }]);
  });
  it("친 공이 상대 쪽 바운드 없이 끝선을 지나면 친 쪽 out", () => {
    expect(last(run("player", [...serve, { hit: "opp" }, cross("player")]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "out" }]);
  });
  it("친 공이 바닥에 떨어지면 친 쪽 out", () => {
    expect(last(run("player", [...serve, { hit: "opp" }, floor]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "out" }]);
  });
  it("친 공이 네트에 막히면 친 쪽 net", () => {
    expect(last(run("player", [...serve, { hit: "opp" }, net(false)]))).toEqual([{ kind: "point", winner: "player", loser: "opp", reason: "net" }]);
  });
  it("바운드 전에 치면 volley", () => {
    expect(last(run("player", [...serve, { hit: "opp" }, { hit: "player" }]))).toEqual([{ kind: "point", winner: "opp", loser: "player", reason: "volley" }]);
  });
  it("판정 뒤 이벤트는 무시", () => {
    const vs = run("player", [tbl("opp"), tbl("opp"), floor]);
    expect(last(vs)).toHaveLength(1);
  });
  it("이유 문구", () => {
    expect(REASON_LABEL.ko["no-own-bounce"]).toBe("내 쪽에 안 튐");
    expect(REASON_LABEL.ko.volley).toBe("튀기 전에 침");
  });
});

describe("MatchScore", () => {
  const play = (seq: Player[]) => {
    const m = new MatchScore();
    for (const w of seq) m.add(w);
    return m;
  };
  it("서브는 2점마다 교대", () => {
    expect(play([]).server()).toBe("player");
    expect(play(["player"]).server()).toBe("player");
    expect(play(["player", "opp"]).server()).toBe("opp");
    expect(play(["player", "opp", "opp"]).server()).toBe("opp");
    expect(play(["player", "opp", "opp", "player"]).server()).toBe("player");
  });
  it("10:10 이후 매 점 교대", () => {
    const tenAll = [...Array(10).fill("player"), ...Array(10).fill("opp")] as Player[];
    expect(play(tenAll).server()).toBe("player");
    expect(play([...tenAll, "player"]).server()).toBe("opp");
    expect(play([...tenAll, "player", "opp"]).server()).toBe("player");
  });
  it("11점 2점 차로 끝", () => {
    const nine = [...Array(9).fill("opp")] as Player[];
    expect(play([...nine, ...Array(11).fill("player")]).over()).toBe("player");
    const ten = [...Array(10).fill("opp")] as Player[];
    expect(play([...ten, ...Array(11).fill("player")]).over()).toBeNull();
    expect(play([...ten, ...Array(12).fill("player")]).over()).toBe("player");
    expect(play([]).over()).toBeNull();
  });
});
