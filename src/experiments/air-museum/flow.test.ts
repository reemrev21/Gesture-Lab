import { expect, test } from "vitest";
import { MuseumFlow, type Scene } from "./flow";

const opts = { transitionS: 1, backCooldownS: 0.5 };

test("starts at entrance; enter → hall section 0", () => {
  const f = new MuseumFlow(opts);
  expect(f.scene).toEqual({ kind: "entrance" });
  expect(f.enter("dome", 0)).toBe(true);
  expect(f.scene).toEqual({ kind: "hall", space: "dome", section: 0, facing: 0 });
});

test("gesture input is ignored while busy", () => {
  const f = new MuseumFlow({ transitionS: 1, backCooldownS: 0.5 });
  f.enter("corridor", 0);
  expect(f.busy(0.5)).toBe(true);
  expect(f.select(3, 0.5)).toBe(false);
  expect(f.back(0.9, "gesture")).toBe(false);
  expect(f.advance(0.9, 4)).toBe(false);
  expect(f.busy(1.01)).toBe(false);
  expect(f.readySince()).toBe(1);
  expect(f.select(3, 1.01)).toBe(true);
  expect(f.scene).toEqual({ kind: "view", space: "corridor", section: 0, artifact: 3 });
});

test("back steps one level: view → hall facing the artifact, hall → entrance", () => {
  const f = new MuseumFlow(opts);
  f.enter("corridor", 0);
  f.advance(2, 4);
  f.select(5, 4);
  expect(f.back(6, "gesture")).toBe(true);
  expect(f.scene).toEqual({ kind: "hall", space: "corridor", section: 1, facing: 5 });
  expect(f.back(8, "gesture")).toBe(true);
  expect(f.scene).toEqual({ kind: "entrance" });
  expect(f.back(10, "gesture")).toBe(false);
  expect(f.scene).toEqual({ kind: "entrance" });
});

test("gesture back is ignored within backCooldownS after a back", () => {
  const f = new MuseumFlow({ transitionS: 0.1, backCooldownS: 0.5 });
  f.enter("dome", 0);
  f.select(2, 1);
  expect(f.back(2, "gesture")).toBe(true);
  expect(f.busy(2.3)).toBe(false);
  expect(f.back(2.3, "gesture")).toBe(false);
  expect(f.scene.kind).toBe("hall");
  expect(f.back(2.6, "gesture")).toBe(true);
  expect(f.scene.kind).toBe("entrance");
});

test("keys work while busy", () => {
  const f = new MuseumFlow(opts);
  f.enter("dome", 0);
  f.select(1, 2);
  expect(f.back(2.2, "key")).toBe(true);
  expect(f.scene).toEqual({ kind: "hall", space: "dome", section: 0, facing: 1 });
  expect(f.back(2.3, "key")).toBe(true);
  expect(f.scene).toEqual({ kind: "entrance" });

  const g = new MuseumFlow(opts);
  g.enter("corridor", 0);
  g.select(0, 1.5);
  expect(g.toEntrance(1.6)).toBe(true);
  expect(g.scene).toEqual({ kind: "entrance" });
  expect(g.toEntrance(1.7)).toBe(false); // 이미 입구
});

test("advance wraps from the last section to 0 and is hall-corridor only", () => {
  const f = new MuseumFlow(opts);
  f.enter("corridor", 0);
  expect(f.advance(2, 3)).toBe(true);
  expect(f.advance(4, 3)).toBe(true);
  expect(f.scene).toMatchObject({ kind: "hall", section: 2 });
  expect(f.advance(6, 3)).toBe(true);
  expect(f.scene).toEqual({ kind: "hall", space: "corridor", section: 0, facing: 0 });

  const d = new MuseumFlow(opts);
  d.enter("dome", 0);
  expect(d.advance(2, 3)).toBe(false);
  expect(d.scene).toEqual({ kind: "hall", space: "dome", section: 0, facing: 0 });
});

test("select is only valid in hall, enter only at entrance", () => {
  const f = new MuseumFlow(opts);
  expect(f.select(1, 0)).toBe(false);
  expect(f.scene).toEqual({ kind: "entrance" });
  f.enter("dome", 0);
  expect(f.enter("corridor", 2)).toBe(false);
  expect(f.scene).toEqual({ kind: "hall", space: "dome", section: 0, facing: 0 });
  f.select(4, 2);
  expect(f.select(5, 4)).toBe(false);
  expect(f.advance(4, 3)).toBe(false);
  expect(f.scene).toEqual({ kind: "view", space: "dome", section: 0, artifact: 4 });
});

test("onChange is called once per change with prev scene", () => {
  const calls: [Scene, Scene][] = [];
  const f = new MuseumFlow(opts, (s, prev) => calls.push([s, prev]));
  f.enter("dome", 0);
  f.select(2, 0.5); // busy → 무시
  f.select(2, 2);
  f.back(2.1, "gesture"); // busy → 무시
  f.back(4, "key");
  expect(calls).toEqual([
    [{ kind: "hall", space: "dome", section: 0, facing: 0 }, { kind: "entrance" }],
    [{ kind: "view", space: "dome", section: 0, artifact: 2 }, { kind: "hall", space: "dome", section: 0, facing: 0 }],
    [{ kind: "hall", space: "dome", section: 0, facing: 2 }, { kind: "view", space: "dome", section: 0, artifact: 2 }],
  ]);
});
