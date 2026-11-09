import { describe, expect, it } from "vitest";
import {
  PokeDetector,
  type PokeEvent,
  type PokePhase,
  type PokeRejectReason,
  type PokeSample,
  type PokeUpdate,
} from "./poke";

const DT = 1 / 30;
const OPTS = { depthSmoothing: 1 };

function s(depth: number, x = 100, pointing = true): PokeSample {
  return { pointing, tip: { x, y: 100 }, depth, palmWidthPx: 120 };
}

function run(d: PokeDetector, samples: (PokeSample | null)[], t0 = 0) {
  const pokes: PokeEvent[] = [];
  const rejects: PokeRejectReason[] = [];
  const phases: PokePhase[] = [];
  let last!: PokeUpdate;
  samples.forEach((sample, i) => {
    last = d.update(sample, t0 + i * DT);
    if (last.poke) pokes.push(last.poke);
    if (last.rejected) rejects.push(last.rejected);
    phases.push(last.phase);
  });
  return { pokes, rejects, last, phases };
}

const POKE_DEPTHS = [0.6, 0.6, 0.58, 0.555, 0.55, 0.57, 0.58];
/** x 는 100,101,102,… */
const poke = (): PokeSample[] => POKE_DEPTHS.map((d, i) => s(d, 100 + i));

describe("PokeDetector", () => {
  it("4cm 다가갔다 절반 이상 돌아오면 찌르기를 낸다", () => {
    const r = run(new PokeDetector(OPTS), poke());
    expect(r.pokes.length).toBe(1);
    expect(r.last.poke).not.toBeNull();
    expect(r.pokes[0].depthDrop).toBeCloseTo(0.05, 5);
  });

  it("이벤트는 시작 시점 손끝 좌표를 담는다", () => {
    const r = run(new PokeDetector(OPTS), poke());
    expect(r.pokes[0].tip).toEqual({ x: 101, y: 100 });
    expect(r.pokes[0].startS).toBeCloseTo(DT, 5);
  });

  it("3cm 만 다가가면 아니다", () => {
    const r = run(new PokeDetector(OPTS), [0.6, 0.58, 0.57, 0.58, 0.6].map((d) => s(d)));
    expect(r.pokes.length).toBe(0);
    expect(r.phases).not.toContain("pushing");
  });

  it("돌아오지 않으면 maxDurationS 뒤 timeout", () => {
    const r = run(new PokeDetector(OPTS), [0.6, 0.55, ...Array(14).fill(0.55)].map((d) => s(d)));
    expect(r.pokes.length).toBe(0);
    expect(r.rejects).toContain("timeout");
    expect(r.last.phase).toBe("idle");
  });

  it("천천히 다가가기만 하면 찌르기가 아니다", () => {
    const depths = Array.from({ length: 31 }, (_, i) => 0.6 - 0.002 * i);
    const r = run(new PokeDetector(OPTS), depths.map((d) => s(d)));
    expect(r.pokes.length).toBe(0);
    expect(r.phases).not.toContain("pushing");
  });

  it("찌르는 동안 손끝이 많이 움직이면 버린다", () => {
    const samples = poke().map((p, i) => (i >= 4 ? s(POKE_DEPTHS[i], 200) : p));
    const r = run(new PokeDetector(OPTS), samples);
    expect(r.rejects).toContain("drift");
    expect(r.pokes.length).toBe(0);
  });

  it("가리키기가 아니면 시작하지 않는다", () => {
    const r = run(new PokeDetector(OPTS), POKE_DEPTHS.map((d, i) => s(d, 100 + i, false)));
    expect(r.pokes.length).toBe(0);
    expect(r.phases.every((p) => p === "idle")).toBe(true);
  });

  it("찌르는 중 pointingGraceS 안의 OFF 는 이어 간다", () => {
    const samples = POKE_DEPTHS.map((d, i) => s(d, 100 + i, !(i === 4 || i === 5)));
    const r = run(new PokeDetector(OPTS), samples);
    expect(r.pokes.length).toBe(1);
  });

  it("OFF 가 pointingGraceS 를 넘기면 버린다", () => {
    const samples = [
      ...[0.6, 0.6, 0.58, 0.555, 0.55].map((d, i) => s(d, 100 + i)),
      ...Array.from({ length: 7 }, () => s(0.55, 105, false)),
    ];
    const r = run(new PokeDetector(OPTS), samples);
    expect(r.rejects).toContain("pointing-off");
    expect(r.pokes.length).toBe(0);
  });

  it("손이 사라지면 버린다", () => {
    const samples: (PokeSample | null)[] = poke();
    samples[5] = null;
    const r = run(new PokeDetector(OPTS), samples);
    expect(r.rejects).toContain("lost");
    expect(r.last.phase).toBe("idle");
  });

  it("cooldownS 안에는 다시 잡지 않는다", () => {
    const d1 = new PokeDetector(OPTS);
    expect(run(d1, [...poke(), ...poke()]).pokes.length).toBe(1);
    const d2 = new PokeDetector(OPTS);
    const gap = Array.from({ length: 10 }, () => s(0.6));
    expect(run(d2, [...poke(), ...gap, ...poke()]).pokes.length).toBe(2);
  });

  it("depthSmoothing 으로 깊이를 평활화한다", () => {
    const r = run(new PokeDetector({ depthSmoothing: 0.5 }), [s(0.6), s(0.5)]);
    expect(r.last.depth).toBeCloseTo(0.55, 5);
  });

  it("progress 는 창 안 최대 깊이에서 내려온 비율", () => {
    const r = run(new PokeDetector(OPTS), [s(0.6), s(0.58)]);
    expect(r.last.progress).toBeCloseTo(0.5, 5);
  });

  it("프레임 간격이 maxGapS 를 넘기면 처음부터", () => {
    const d = new PokeDetector(OPTS);
    const head = poke().slice(0, 4);
    run(d, head);
    const last = d.update(s(0.58), 3 * DT + 0.5);
    expect(last.poke).toBeNull();
    expect(last.rejected).toBeNull();
    expect(last.phase).toBe("idle");
  });

  it("pointingGraceS 가 0 이면 OFF 첫 프레임에서 바로 버린다", () => {
    const samples = poke();
    samples[4] = { ...samples[4], pointing: false };
    const r = run(new PokeDetector({ ...OPTS, pointingGraceS: 0 }), samples);
    expect(r.pokes.length).toBe(0);
    expect(r.rejects).toContain("pointing-off");
  });

  it("호출자가 같은 tip 객체를 매 프레임 재사용해도 이벤트의 시작 좌표는 안 바뀐다", () => {
    const shared = { x: 100, y: 100 };
    const d = new PokeDetector(OPTS);
    let last!: PokeUpdate;
    POKE_DEPTHS.forEach((depth, i) => {
      shared.x = 100 + i;
      last = d.update({ pointing: true, tip: shared, depth, palmWidthPx: 120 }, i * DT);
    });
    expect(last.poke?.tip).toEqual({ x: 101, y: 100 });
  });
});
