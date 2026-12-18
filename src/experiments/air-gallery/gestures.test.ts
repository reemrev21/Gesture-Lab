import { describe, expect, it } from "vitest";
import type { Hand } from "@/lib/gesture/two-hand";
import { GalleryGestures, formatJudgment, type GestureOp, type GestureOutput, type GestureSettings } from "./gestures";
import type { HandReadings } from "./hands";

const S: GestureSettings = {
  pinch: { close: 0.35, open: 0.55, frames: 2, releaseFrames: 3, graceMs: 800 },
  tapMaxMs: 350,
  tapSlop: 0.25,
  panGain: 1,
  zoomGain: 1,
  velocityWindowMs: 100,
  minFlingSpeed: 60,
  minZoomDistPx: 80,
};

const CLOSED = 0.2;
const OPEN = 0.8;
type In = { x: number; y: number; r?: number };

/** 33ms 간격으로 손을 넣는 도우미. 손바닥은 100px */
class Driver {
  t = 0;
  g = new GalleryGestures(S);
  out!: GestureOutput;
  frame(h: Partial<Record<Hand, In>>, moving = false): GestureOutput {
    this.t += 33;
    const read = (i: In | undefined) =>
      i
        ? { visible: true, ratio: i.r ?? CLOSED, point: { x: i.x, y: i.y }, palmPx: 100 }
        : { visible: false, ratio: null, point: { x: 0, y: 0 }, palmPx: 100 };
    const r: HandReadings = { Left: read(h.Left), Right: read(h.Right) };
    this.out = this.g.update(r, this.t, moving);
    return this.out;
  }
  /** 두 프레임 닫아 잡기 확정 */
  grab(h: Partial<Record<Hand, In>>, moving = false): GestureOutput {
    this.frame(h, moving);
    return this.frame(h, moving);
  }
  /** 세 프레임 펴서 놓기 확정. 이 동안의 움직임은 얼어야 한다 */
  release(hand: Hand, at: In, other?: Partial<Record<Hand, In>>): GestureOp[] {
    const ops: GestureOp[] = [];
    for (let i = 0; i < 3; i++) {
      ops.push(...this.frame({ ...other, [hand]: { x: at.x + i * 20, y: at.y, r: OPEN } }).ops);
    }
    return ops;
  }
}

const pans = (ops: GestureOp[]) => ops.filter((o): o is Extract<GestureOp, { kind: "pan" }> => o.kind === "pan");
const sumDx = (ops: GestureOp[]) => pans(ops).reduce((a, p) => a + p.dx, 0);
const find = <K extends GestureOp["kind"]>(ops: GestureOp[], kind: K) =>
  ops.find((o): o is Extract<GestureOp, { kind: K }> => o.kind === kind);

describe("GalleryGestures", () => {
  it("no pan without pinch", () => {
    const d = new Driver();
    const all: GestureOp[] = [];
    for (let i = 0; i < 10; i++) all.push(...d.frame({ Right: { x: i * 20, y: 0, r: OPEN } }).ops);
    expect(all).toEqual([]);
    expect(d.out.cursors.Right.state).toBe("open");
  });

  it("slop then pan without jump", () => {
    const d = new Driver();
    const g = d.grab({ Right: { x: 100, y: 100 } });
    expect(find(g.ops, "stop")).toBeDefined();
    expect(g.mode).toBe("press");
    expect(pans(d.frame({ Right: { x: 120, y: 100 } }).ops)).toEqual([]);
    const first = d.frame({ Right: { x: 140, y: 100 } });
    expect(first.mode).toBe("drag");
    expect(sumDx(first.ops)).toBeCloseTo(15, 6);
    expect(sumDx(d.frame({ Right: { x: 150, y: 100 } }).ops)).toBeCloseTo(10, 6);
  });

  it("freeze ignores release movement", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 40, y: 0 } });
    d.frame({ Right: { x: 60, y: 0 } });
    expect(sumDx(d.frame({ Right: { x: 110, y: 0, r: 0.45 } }).ops)).toBe(0);
    expect(d.out.cursors.Right.state).toBe("held");
    expect(sumDx(d.frame({ Right: { x: 110, y: 0 } }).ops)).toBe(0);
    expect(sumDx(d.frame({ Right: { x: 120, y: 0 } }).ops)).toBeCloseTo(10, 6);
  });

  it("fling velocity from last 100ms", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    for (let i = 1; i <= 10; i++) d.frame({ Right: { x: i * 10, y: 0 } });
    const rel = find(d.release("Right", { x: 100, y: 0 }), "release");
    expect(rel?.velocity).not.toBeNull();
    expect(rel!.velocity!.x).toBeGreaterThan(303 * 0.95);
    expect(rel!.velocity!.x).toBeLessThan(303 * 1.05);
    expect(rel!.velocity!.y).toBeCloseTo(0, 6);
  });

  it("single velocity sample gives no fling", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 100, y: 0 } });
    const rel = find(d.release("Right", { x: 100, y: 0 }), "release");
    expect(rel).toEqual({ kind: "release", velocity: null });
  });

  it("slow drag gives no fling", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 40, y: 0 } });
    for (let i = 1; i <= 5; i++) d.frame({ Right: { x: 40 + i, y: 0 } }); // 30px/s
    expect(find(d.release("Right", { x: 45, y: 0 }), "release")?.velocity).toBeNull();
  });

  it("lost ends without fling", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    for (let i = 1; i <= 5; i++) d.frame({ Right: { x: i * 10, y: 0 } });
    const ops: GestureOp[] = [];
    let sawGrace = false;
    for (let i = 0; i < 30; i++) {
      const o = d.frame({});
      ops.push(...o.ops);
      if (o.cursors.Right.state === "grace") sawGrace = true;
    }
    expect(sawGrace).toBe(true);
    expect(find(ops, "release")).toEqual({ kind: "release", velocity: null });
    expect(d.out.mode).toBe("idle");
    expect(d.g.lastJudgment).toEqual({ ok: false, reason: "lost" });
  });

  it("zoom factor and anchor", () => {
    const d = new Driver();
    const g = d.grab({ Left: { x: 100, y: 300 }, Right: { x: 300, y: 300 } });
    expect(find(g.ops, "stop")).toBeDefined();
    expect(find(g.ops, "zoomStart")).toEqual({ kind: "zoomStart", mid: { x: 200, y: 300 } });
    const z = find(d.frame({ Left: { x: 0, y: 340 }, Right: { x: 400, y: 340 } }).ops, "zoom");
    expect(z?.factor).toBeCloseTo(2, 6);
    expect(z?.mid0).toEqual({ x: 200, y: 300 });
    expect(z?.mid).toEqual({ x: 200, y: 340 });
    expect(d.out.mode).toBe("zoom");
  });

  it("zoom distance has a floor", () => {
    const d = new Driver();
    d.grab({ Left: { x: 200, y: 300 }, Right: { x: 210, y: 300 } });
    const z = find(d.frame({ Left: { x: 190, y: 300 }, Right: { x: 230, y: 300 } }).ops, "zoom");
    expect(z?.factor).toBeCloseTo(1, 6); // 10px → 40px 이지만 둘 다 하한 80px 아래
  });

  it("a grab while the other hand is in grace drops it and starts a fresh contact", () => {
    const d = new Driver();
    d.grab({ Right: { x: 500, y: 300 } });
    d.frame({ Left: { x: 100, y: 300 } }); // 오른손 사라짐 (유예), 왼손 닫힘 1프레임
    expect(d.out.cursors.Right.state).toBe("grace");
    const g = d.frame({ Left: { x: 100, y: 300 } }); // 왼손 잡기 확정: 유예 중인 오른손은 버리고 새 묶음
    expect(g.ops).toEqual([{ kind: "release", velocity: null }, { kind: "stop" }]);
    expect(g.judgment).toEqual({ ok: false, reason: "lost" });
    expect(g.cursors.Right.state).toBe("hidden");
    expect(g.mode).toBe("press");
    const ops = d.frame({ Left: { x: 150, y: 300 } }).ops;
    expect(find(ops, "zoomStart")).toBeUndefined();
    expect(sumDx(ops)).toBeCloseTo(25, 6); // 새 접촉이라 탭 여유 25px 를 빼고 따라온다
  });

  it("the remaining hand drags while the other is in grace, zoom restarts on return", () => {
    const d = new Driver();
    d.grab({ Left: { x: 100, y: 300 }, Right: { x: 300, y: 300 } });
    const hold = d.frame({ Left: { x: 50, y: 300 } }); // 오른손 유예: 배율은 멈추고 왼손 끌기 기준을 새로 잡는다
    expect(hold.ops).toEqual([]);
    expect(hold.mode).toBe("drag");
    expect(hold.cursors.Right.state).toBe("grace");
    expect(sumDx(d.frame({ Left: { x: 60, y: 300 } }).ops)).toBeCloseTo(10, 6);
    const back = d.frame({ Left: { x: 60, y: 300 }, Right: { x: 300, y: 300 } }).ops;
    expect(find(back, "zoomStart")).toEqual({ kind: "zoomStart", mid: { x: 180, y: 300 } });
  });

  it("a hand lowered during zoom neither lingers nor swallows the next tap", () => {
    const d = new Driver();
    d.grab({ Left: { x: 100, y: 300 }, Right: { x: 300, y: 300 } });
    d.frame({ Left: { x: 100, y: 300 } }); // 오른손을 내림 (유예)
    expect(d.out.cursors.Right.state).toBe("grace");
    const ops = d.release("Left", { x: 100, y: 300 }); // 왼손을 폄: 오른손 유예가 끝나기를 기다리지 않고 묶음이 끝난다
    expect(find(ops, "release")).toEqual({ kind: "release", velocity: null });
    expect(formatJudgment(d.out.judgment!, "ko")).toBe("탭 아님 · 두 손");
    expect(d.out.mode).toBe("idle");
    expect(d.out.cursors.Right.state).toBe("hidden");
    d.grab({ Left: { x: 120, y: 320 } }); // 바로 왼손으로 탭
    const tap = d.release("Left", { x: 120, y: 320 });
    expect(find(tap, "tap")).toEqual({ kind: "tap", point: { x: 120, y: 320 } });
  });

  it("a single hand in grace keeps its contact until it returns", () => {
    const d = new Driver();
    d.grab({ Right: { x: 100, y: 100 } });
    d.frame({ Right: { x: 200, y: 100 } });
    for (let i = 0; i < 5; i++) expect(d.frame({}).ops).toEqual([]); // 깜빡임: 놓지 않는다
    expect(d.out.cursors.Right.state).toBe("grace");
    expect(d.out.mode).toBe("drag");
    expect(sumDx(d.frame({ Right: { x: 230, y: 100 } }).ops)).toBe(0); // 돌아온 자리에서 기준을 다시 잡는다
    expect(sumDx(d.frame({ Right: { x: 240, y: 100 } }).ops)).toBeCloseTo(10, 6);
  });

  it("two to one rebaselines without jump", () => {
    const d = new Driver();
    d.grab({ Left: { x: 100, y: 300 }, Right: { x: 300, y: 300 } });
    d.frame({ Left: { x: 80, y: 300 }, Right: { x: 320, y: 300 } });
    const during = d.release("Right", { x: 320, y: 300 }, { Left: { x: 80, y: 300 } });
    expect(find(during, "release")).toBeUndefined();
    const after = d.frame({ Left: { x: 90, y: 300 } });
    expect(sumDx(after.ops)).toBeCloseTo(10, 6);
    expect(after.mode).toBe("drag");
  });

  it("tap ok", () => {
    const d = new Driver();
    d.grab({ Right: { x: 100, y: 100 } });
    d.frame({ Right: { x: 103, y: 104 } });
    const ops = d.release("Right", { x: 103, y: 104 });
    expect(find(ops, "release")).toEqual({ kind: "release", velocity: null });
    expect(find(ops, "tap")).toEqual({ kind: "tap", point: { x: 100, y: 100 } });
    const j = d.out.judgment;
    expect(j).toEqual({ ok: true, ms: 132, move: 0.05 });
    expect(formatJudgment(j!, "ko")).toBe("탭 · 132ms · 0.05");
  });

  it("tap long", () => {
    const d = new Driver();
    d.grab({ Right: { x: 100, y: 100 } });
    for (let i = 0; i < 10; i++) d.frame({ Right: { x: 100, y: 100 } });
    const ops = d.release("Right", { x: 100, y: 100 });
    expect(find(ops, "tap")).toBeUndefined();
    expect(d.out.judgment).toEqual({ ok: false, reason: "long", ms: 429 });
    expect(formatJudgment(d.out.judgment!, "ko")).toBe("탭 아님 · 길다 429ms");
  });

  it("tap move", () => {
    const d = new Driver();
    d.grab({ Right: { x: 100, y: 100 } });
    d.frame({ Right: { x: 130, y: 100 } });
    d.release("Right", { x: 130, y: 100 });
    expect(d.out.judgment).toEqual({ ok: false, reason: "move", move: 0.3 });
    expect(formatJudgment(d.out.judgment!, "ko")).toBe("탭 아님 · 움직임 0.30");
  });

  it("tap after zoom is twoHands", () => {
    const d = new Driver();
    d.grab({ Left: { x: 100, y: 300 }, Right: { x: 300, y: 300 } });
    d.release("Right", { x: 300, y: 300 }, { Left: { x: 100, y: 300 } });
    const ops = d.release("Left", { x: 100, y: 300 });
    expect(find(ops, "tap")).toBeUndefined();
    expect(formatJudgment(d.out.judgment!, "ko")).toBe("탭 아님 · 두 손");
  });

  it("fling stop is not a tap", () => {
    const d = new Driver();
    const g = d.grab({ Right: { x: 100, y: 100 } }, true);
    expect(find(g.ops, "stop")).toBeDefined();
    const ops = d.release("Right", { x: 100, y: 100 });
    expect(find(ops, "tap")).toBeUndefined();
    expect(formatJudgment(d.out.judgment!, "ko")).toBe("탭 아님 · 관성 멈춤");
  });

  it("lost judgment text", () => {
    expect(formatJudgment({ ok: false, reason: "lost" }, "ko")).toBe("탭 아님 · 놓침");
  });

  it("judgment text in english", () => {
    expect(formatJudgment({ ok: true, ms: 132.4, move: 0.05 }, "en")).toBe("Tap · 132ms · 0.05");
    expect(formatJudgment({ ok: false, reason: "long", ms: 429 }, "en")).toBe("Not a tap · too long 429ms");
    expect(formatJudgment({ ok: false, reason: "lost" }, "en")).toBe("Not a tap · hand lost");
  });

  it("reset requires a fresh grab", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 50, y: 0 } });
    d.g.reset();
    const f1 = d.frame({ Right: { x: 80, y: 0 } });
    expect(f1.ops).toEqual([]);
    expect(f1.mode).toBe("idle");
    const f2 = d.frame({ Right: { x: 90, y: 0 } });
    expect(f2.ops).toEqual([{ kind: "stop" }]);
    expect(sumDx(d.frame({ Right: { x: 100, y: 0 } }).ops)).toBe(0); // 다시 탭 여유부터
  });

  it("settings change applies new pinch thresholds", () => {
    const d = new Driver();
    d.g.setSettings({ ...S, pinch: { ...S.pinch, close: 0.1 } });
    d.frame({ Right: { x: 0, y: 0, r: OPEN } });
    d.grab({ Right: { x: 0, y: 0 } }); // 0.2 는 이제 닫힘이 아님
    expect(d.out.mode).toBe("idle");
  });

  it("non-pinch settings change keeps the contact", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 100, y: 0 } }); // 끌기 시작
    d.g.setSettings({ ...S, panGain: 2 });
    const f = d.frame({ Right: { x: 110, y: 0 } });
    expect(f.mode).toBe("drag");
    expect(find(f.ops, "release")).toBeUndefined();
    expect(sumDx(f.ops)).toBeCloseTo(20, 6);
  });

  it("pinch settings change mid-contact releases without fling or tap", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.frame({ Right: { x: 100, y: 0 } });
    d.g.setSettings({ ...S, pinch: { ...S.pinch, close: 0.3 } });
    const f = d.frame({ Right: { x: 110, y: 0 } });
    expect(find(f.ops, "release")).toEqual({ kind: "release", velocity: null });
    expect(f.judgment).toBeNull();
    expect(f.mode).toBe("idle");
  });

  it("after a pinch settings change a held pinch must open before it grabs again", () => {
    const d = new Driver();
    d.grab({ Right: { x: 0, y: 0 } });
    d.g.setSettings({ ...S, pinch: { ...S.pinch, close: 0.3 } });
    const held: GestureOp[] = [];
    for (let i = 0; i < 5; i++) held.push(...d.frame({ Right: { x: 0, y: 0 } }).ops);
    expect(find(held, "stop")).toBeUndefined();
    d.frame({ Right: { x: 0, y: 0, r: OPEN } });
    expect(d.grab({ Right: { x: 0, y: 0 } }).ops).toEqual([{ kind: "stop" }]);
  });
});
