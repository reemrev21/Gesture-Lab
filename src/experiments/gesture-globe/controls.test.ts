import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import type { Vec2 } from "@/lib/gesture/types";
import { GlobeControls } from "./controls";
import type { GlobeHand } from "./hand";
import { Orbit } from "./orbit";
import type { PickHit } from "./pick";
import type { HandShape } from "./shape";

const vp = { width: 1000, height: 800 };
const DT = 1 / 30;

// x 좌표로 나라를 돌려주는 가짜 pick: <200 KOR, <400 JPN, <500 ocean, <600 territory, 나머지 space
function pick(p: Vec2): PickHit {
  if (p.x < 200) return { kind: "country", code: "KOR" };
  if (p.x < 400) return { kind: "country", code: "JPN" };
  if (p.x < 500) return { kind: "ocean" };
  if (p.x < 600) return { kind: "territory", code: "XXX" };
  return { kind: "space" };
}

function hand(shape: HandShape, o: Partial<GlobeHand> = {}): GlobeHand {
  return {
    handedness: "Right",
    shape,
    settling: false,
    changed: false,
    palm: { x: 500, y: 400 },
    tip: { x: 100, y: 400 },
    pinchRatio: 1,
    depth: 0.5,
    palmWidthPx: 100,
    features: { curls: [0, 0, 0, 0], thumbOut: 0, pinchRatio: 1 } as unknown as GlobeHand["features"],
    ...o,
  };
}

function make() {
  const orbit = new Orbit(config.globe.orbit);
  orbit.view.lat = 0;
  orbit.view.lon = 0;
  return { orbit, c: new GlobeControls(orbit, config.globe) };
}

/** 검지 손: 손끝 x, 깊이를 정해 n 프레임 넣고 이벤트를 모은다. */
function feed(c: GlobeControls, t0: number, n: number, mk: (i: number) => GlobeHand | null, pk = pick) {
  const events: ReturnType<GlobeControls["update"]>["events"] = [];
  let last!: ReturnType<GlobeControls["update"]>;
  for (let i = 0; i < n; i++) {
    last = c.update(mk(i), pk, vp, t0 + i * DT);
    events.push(...last.events);
  }
  return { events, last, t: t0 + n * DT };
}

describe("GlobeControls", () => {
  it("open hand drag rotates", () => {
    const { orbit, c } = make();
    feed(c, 0, 10, (i) => hand("open", { palm: { x: 500 + i * 10, y: 400 } }));
    expect(orbit.view.lon).toBeLessThan(0);
  });

  it("settling frames do nothing", () => {
    const { orbit, c } = make();
    const r = feed(c, 0, 10, (i) => hand("open", { settling: true, palm: { x: 500 + i * 10, y: 400 } }));
    expect(orbit.view.lon).toBe(0);
    expect(r.last.action).toBe("none");
  });

  it("pinch hand changes zoom", () => {
    const { orbit, c } = make();
    feed(c, 0, 10, (i) => hand("pinch", { pinchRatio: 0.3 + i * 0.1 }));
    expect(orbit.view.zoom).toBeGreaterThan(1);
  });

  it("dwell 0.8 s over country selects once; leaving and returning re-arms", () => {
    const { c } = make();
    const n = Math.ceil(0.9 / DT);
    const a = feed(c, 0, n, () => hand("point", { tip: { x: 100, y: 400 } }));
    expect(a.events).toEqual([{ type: "select", code: "KOR", via: "dwell" }]);
    const b = feed(c, a.t, n, () => hand("point", { tip: { x: 100, y: 400 } }));
    expect(b.events).toEqual([]);
    const away = feed(c, b.t, 3, () => hand("point", { tip: { x: 300, y: 400 } }));
    const back = feed(c, away.t, 3, () => hand("point", { tip: { x: 100, y: 400 } }));
    const again = feed(c, back.t, n, () => hand("point", { tip: { x: 100, y: 400 } }));
    expect(again.events).toEqual([{ type: "select", code: "KOR", via: "dwell" }]);
  });

  describe("dwell while the globe flies after a select", () => {
    /** 커서 아래 나라가 지구 회전에 따라 바뀐다: x<400 이면 lon>0.5 일 때 JPN, 아니면 KOR. x≥400 은 CHN. */
    function setup() {
      const { orbit, c } = make();
      const pickOrbit = (p: Vec2): PickHit =>
        p.x >= 400
          ? { kind: "country", code: "CHN" }
          : { kind: "country", code: orbit.view.lon > 0.5 ? "JPN" : "KOR" };
      /** 장면처럼: 조작 → select 면 flyTo → step */
      const run = (t0: number, n: number, x: number) => {
        const events: ReturnType<GlobeControls["update"]>["events"] = [];
        let maxProgress = 0;
        let lastProgress = 0;
        for (let i = 0; i < n; i++) {
          const t = t0 + i * DT;
          const f = c.update(hand("point", { tip: { x, y: 400 } }), pickOrbit, vp, t);
          for (const e of f.events) {
            events.push(e);
              if (e.type === "select") orbit.flyTo({ lat: 0, lon: 1, zoom: 2, offsetX: -0.1 }, t);
          }
          if (orbit.flying && f.events.length === 0) maxProgress = Math.max(maxProgress, f.dwellProgress);
          lastProgress = f.dwellProgress;
          orbit.step(DT, t);
        }
        return { events, t: t0 + n * DT, maxProgress, lastProgress };
      };
      return { orbit, run };
    }

    it("still cursor: no further select for 1.6 s after the fly", () => {
      const { orbit, run } = setup();
      const a = run(0, Math.ceil(0.9 / DT), 100);
      expect(a.events).toEqual([{ type: "select", code: "KOR", via: "dwell" }]);
      expect(orbit.flying).toBe(true);
      const b = run(a.t, Math.ceil((config.globe.orbit.flyS + 1.6) / DT), 100);
      expect(orbit.flying).toBe(false);
      expect(b.events).toEqual([]);
      // 날아와서 커서 아래에 온 나라는 고른 것이 아니므로 진행 고리도 비어 있다
      expect(b.lastProgress).toBe(0);
    });

    it("dwell progress stays 0 while flying", () => {
      const { orbit, run } = setup();
      const a = run(0, Math.ceil(0.9 / DT), 100);
      expect(orbit.flying).toBe(true);
      const b = run(a.t, Math.ceil(config.globe.orbit.flyS / DT) - 5, 100);
      expect(orbit.flying).toBe(true);
      expect(b.maxProgress).toBe(0);
    });

    it("after the fly, moving to another country selects it after 0.8 s; returning re-arms", () => {
      const { run } = setup();
      const a = run(0, Math.ceil(0.9 / DT), 100);
      const b = run(a.t, Math.ceil((config.globe.orbit.flyS + 0.2) / DT), 100);
      expect(b.events).toEqual([]);
      const c1 = run(b.t, Math.ceil(0.9 / DT), 450);
      expect(c1.events).toEqual([{ type: "select", code: "CHN", via: "dwell" }]);
      const c2 = run(c1.t, Math.ceil((config.globe.orbit.flyS + 0.2) / DT), 450);
      expect(c2.events).toEqual([]);
      const back = run(c2.t, Math.ceil(0.9 / DT), 100);
      expect(back.events).toEqual([{ type: "select", code: "JPN", via: "dwell" }]);
    });
  });

  describe("brief slips off a country onto the sea while pointing", () => {
    const n = (s: number) => Math.round(s / DT);
    const kor = () => hand("point", { tip: { x: 100, y: 400 } });
    const jpn = () => hand("point", { tip: { x: 300, y: 400 } });
    const sea = () => hand("point", { tip: { x: 450, y: 400 } });

    it("a gap shorter than graceS keeps the dwell and hover on the same country", () => {
      const { c } = make();
      const a = feed(c, 0, n(0.3), kor);
      const g1 = feed(c, a.t, n(0.1), sea);
      expect(g1.last.hover).toEqual({ kind: "country", code: "KOR" });
      expect(g1.last.dwellProgress).toBeGreaterThan(0.3);
      const b = feed(c, g1.t, n(0.3), kor);
      const g2 = feed(c, b.t, n(0.1), sea);
      const d = feed(c, g2.t, n(0.3), kor);
      const all = [...a.events, ...g1.events, ...b.events, ...g2.events, ...d.events];
      expect(all).toEqual([{ type: "select", code: "KOR", via: "dwell" }]);
    });

    it("a gap longer than graceS resets the dwell", () => {
      const { c } = make();
      const a = feed(c, 0, n(0.3), kor);
      const g = feed(c, a.t, n(0.4), sea);
      expect(g.last.hover).toEqual({ kind: "ocean" });
      expect(g.last.dwellProgress).toBe(0);
      const b = feed(c, g.t, n(0.7), kor);
      expect([...a.events, ...g.events, ...b.events]).toEqual([]);
      const d = feed(c, b.t, n(0.2), kor);
      expect(d.events).toEqual([{ type: "select", code: "KOR", via: "dwell" }]);
    });

    it("moving straight onto another country switches at once with no carried-over progress", () => {
      const { c } = make();
      const a = feed(c, 0, n(0.5), kor);
      const j = feed(c, a.t, 1, jpn);
      expect(j.last.hover).toEqual({ kind: "country", code: "JPN" });
      expect(j.last.dwellProgress).toBeLessThan(0.1);
      const b = feed(c, j.t, n(0.5), jpn);
      expect([...a.events, ...j.events, ...b.events]).toEqual([]);
      const d = feed(c, b.t, n(0.4), jpn);
      expect(d.events).toEqual([{ type: "select", code: "JPN", via: "dwell" }]);
    });

    it("a poke that starts just after the tip slipped 30px onto the sea still selects the island", () => {
      const { c } = make();
      // 섬: x<200 KOR, 그 밖은 바다
      const island = (p: Vec2): PickHit => (p.x < 200 ? { kind: "country", code: "KOR" } : { kind: "ocean" });
      const warm = feed(c, 0, 6, () => hand("point", { tip: { x: 190, y: 400 }, depth: 0.5 }), island);
      // 바다로 살짝 빠진 채 2 프레임 (유예 안) → 그 자리에서 찌르기 시작
      const slip = feed(c, warm.t, 2, () => hand("point", { tip: { x: 220, y: 400 }, depth: 0.5 }), island);
      const push = feed(c, slip.t, 3, (i) => hand("point", { tip: { x: 220, y: 400 }, depth: 0.5 - 0.03 * (i + 1) }), island);
      const back = feed(c, push.t, 4, () => hand("point", { tip: { x: 220, y: 400 }, depth: 0.5 }), island);
      const all = [...warm.events, ...slip.events, ...push.events, ...back.events];
      expect(all).toEqual([{ type: "select", code: "KOR", via: "poke" }]);
    });
  });

  it("dwell over ocean never fires and never closes", () => {
    const { c } = make();
    const r = feed(c, 0, 60, () => hand("point", { tip: { x: 450, y: 400 } }));
    expect(r.events).toEqual([]);
    expect(r.last.dwellProgress).toBe(0);
  });

  /** 깊이를 줄여 찌르기: 손끝 x 는 시작 후 바뀔 수 있다. */
  function pokeSeq(c: GlobeControls, t0: number, x0: number, x1: number) {
    const warm = feed(c, t0, 6, () => hand("point", { tip: { x: x0, y: 400 }, depth: 0.5 }));
    const push = feed(c, warm.t, 3, (i) =>
      hand("point", { tip: { x: i === 0 ? x0 : x1, y: 400 }, depth: 0.5 - 0.03 * (i + 1) }),
    );
    const back = feed(c, push.t, 4, () => hand("point", { tip: { x: x1, y: 400 }, depth: 0.5 }));
    return { events: [...warm.events, ...push.events, ...back.events], t: back.t };
  }

  it("poke selects the country under the tip at poke start", () => {
    const { c } = make();
    const r = pokeSeq(c, 0, 180, 230);
    expect(r.events).toEqual([{ type: "select", code: "KOR", via: "poke" }]);
  });

  it("poke on ocean closes; poke on territory or space does nothing", () => {
    const o = make();
    expect(pokeSeq(o.c, 0, 450, 450).events).toEqual([{ type: "close" }]);
    const t = make();
    expect(pokeSeq(t.c, 0, 550, 550).events).toEqual([]);
    const s = make();
    expect(pokeSeq(s.c, 0, 700, 700).events).toEqual([]);
  });

  it("poke suppresses dwell on the same country", () => {
    const { c } = make();
    const r = pokeSeq(c, 0, 100, 100);
    expect(r.events).toHaveLength(1);
    const after = feed(c, r.t, 60, () => hand("point", { tip: { x: 100, y: 400 } }));
    expect(after.events).toEqual([]);
  });

  it("hand lost during drag flings", () => {
    const { orbit, c } = make();
    const r = feed(c, 0, 10, (i) => hand("open", { palm: { x: 500 + i * 30, y: 400 } }));
    c.update(null, pick, vp, r.t);
    expect(orbit.busy).toBe(true);
  });

  it("hand switch does not jump", () => {
    const { orbit, c } = make();
    const r = feed(c, 0, 10, (i) => hand("open", { palm: { x: 500 + i * 30, y: 400 } }));
    c.update(null, pick, vp, r.t);
    const lon0 = orbit.view.lon;
    // 다른 손이 멀리 떨어진 자리에서 편 손으로 들어온다
    c.update(hand("open", { handedness: "Left", palm: { x: 100, y: 100 } }), pick, vp, r.t + DT);
    orbit.step(DT, r.t + DT);
    const maxInertia = config.globe.orbit.maxFlingRadS * DT;
    expect(Math.abs(orbit.view.lon - lon0)).toBeLessThanOrEqual(maxInertia);
    // 새 손은 그 자리에서 시작: 옮기지 않으면 계속 가만히
    const lon1 = orbit.view.lon;
    feed(c, r.t + 2 * DT, 5, () => hand("open", { handedness: "Left", palm: { x: 100, y: 100 } }));
    expect(orbit.view.lon).toBe(lon1);
  });

  it("shape change ends drag as released and then selects without a stale drag", () => {
    const { orbit, c } = make();
    const r = feed(c, 0, 8, (i) => hand("open", { palm: { x: 500 + i * 20, y: 400 } }));
    feed(c, r.t, 1, () => hand("point", { tip: { x: 100, y: 400 } }));
    orbit.flyTo({ lat: 0.3, lon: 1, zoom: 2, offsetX: 0 }, r.t);
    for (let i = 0; i < 60; i++) orbit.step(1 / 60, r.t + i / 60);
    const lon = orbit.view.lon;
    orbit.step(1 / 60, r.t + 2);
    expect(orbit.view.lon).toBeCloseTo(lon, 6);
    expect(orbit.view.zoom).toBeCloseTo(2, 6);
  });

  it("poke confirms with a non-pointing frame mid-push and still selects the start country", () => {
    const { c } = make();
    const warm = feed(c, 0, 6, () => hand("point", { tip: { x: 100, y: 400 }, depth: 0.5 }));
    const push = feed(c, warm.t, 3, (i) =>
      hand(i === 1 ? "rest" : "point", { tip: { x: 100, y: 400 }, depth: 0.5 - 0.03 * (i + 1) }),
    );
    const back = feed(c, push.t, 5, (i) =>
      hand(i < 2 ? "rest" : "point", { tip: { x: 100, y: 400 }, depth: 0.5 }),
    );
    const all = [...warm.events, ...push.events, ...back.events];
    expect(all).toEqual([{ type: "select", code: "KOR", via: "poke" }]);
  });

  it("a shape change ends the drag at the moment the hand began changing (sinceS), not when it was confirmed", () => {
    const { orbit, c } = make();
    // 30 fps 로 10 프레임, 프레임마다 30 px: 900 px/s 로 오른쪽으로 쓴다
    const a = feed(c, 0, 10, (i) => hand("open", { palm: { x: 500 + 30 * i, y: 400 } }));
    const lonTurn = orbit.view.lon;
    expect(lonTurn).toBeLessThan(0);
    // a.t 에 주먹을 쥐기 시작하며 손이 되돌아오지만, 끈끈한 open 은 아직 유지된다
    const b = feed(c, a.t, 6, (i) => hand("open", { palm: { x: 770 - 30 * (i + 1), y: 400 } }));
    expect(orbit.view.lon).toBeGreaterThan(lonTurn);
    c.update(hand("rest", { changed: true, settling: true, sinceS: a.t }), pick, vp, b.t);
    expect(orbit.busy).toBe(true);
    const lonRel = orbit.view.lon;
    orbit.step(1 / 60, b.t + 1 / 60);
    expect(orbit.view.lon).toBeLessThan(lonRel); // 되돌아온 손짓이 아니라 쓸던 방향으로 이어 돈다
  });
});
