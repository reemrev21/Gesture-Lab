import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import type { HandSample } from "@/lib/frame";
import { openHand, pointHand } from "@/lib/gesture/test-hands";
import { HandReader } from "./hand";
import { Orbit } from "./orbit";

const VIDEO = { width: 640, height: 480 };
const VIEW = { width: 640, height: 480 };

/** 결정적인 ±amp 균등 잡음 */
function noise(seed: number, amp: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return (x / 2147483648) * 2 * amp - amp;
  };
}

/**
 * 손바닥(손목·검지 MCP·새끼 MCP)이 cx,cy 근처, 폭이 width(정규화) 인 단순 2D 랜드마크.
 * pinch 를 주면 엄지 끝을 검지 끝 옆에 두어 pinchRatio2D 가 그 값이 되게 하고, 세계 좌표는 엄지를 편 검지 손(핀치 모양).
 */
function sample(handedness: "Left" | "Right", score: number, cx: number, width = 0.1, pinch?: number): HandSample {
  const lms = Array.from({ length: 21 }, () => ({ x: cx, y: 0.5, z: 0, visibility: 1 }));
  lms[0] = { x: cx, y: 0.6, z: 0, visibility: 1 };
  lms[5] = { x: cx - width / 2, y: 0.5, z: 0, visibility: 1 };
  lms[17] = { x: cx + width / 2, y: 0.5, z: 0, visibility: 1 };
  lms[9] = { x: cx, y: 0.5, z: 0, visibility: 1 };
  lms[8] = { x: cx, y: 0.3, z: 0, visibility: 1 };
  lms[4] = { x: cx + 0.05, y: 0.4, z: 0, visibility: 1 };
  if (pinch !== undefined) {
    // 손바닥 크기 = 검지 MCP~새끼 MCP = width·640px
    lms[4] = { x: cx + (pinch * width * VIDEO.width) / VIDEO.width, y: 0.3, z: 0, visibility: 1 };
  }
  const world = (pinch !== undefined ? pointHand("open") : openHand()).map((p) => ({ ...p, visibility: 1 }));
  return { landmarks: lms, world, handedness, score };
}

describe("HandReader", () => {
  it("keeps the same hand while visible even if the other scores higher", () => {
    const r = new HandReader(config.globe);
    expect(r.update([sample("Left", 0.9, 0.3), sample("Right", 0.8, 0.7)], VIDEO, VIEW, 0)?.handedness).toBe("Left");
    expect(r.update([sample("Left", 0.6, 0.3), sample("Right", 0.99, 0.7)], VIDEO, VIEW, 0.03)?.handedness).toBe("Left");
  });

  it("switches to the other hand after the kept one leaves", () => {
    const r = new HandReader(config.globe);
    r.update([sample("Left", 0.9, 0.3), sample("Right", 0.8, 0.7)], VIDEO, VIEW, 0);
    expect(r.update([sample("Right", 0.8, 0.7)], VIDEO, VIEW, 0.03)).toBeNull();
    expect(r.update([sample("Right", 0.8, 0.7)], VIDEO, VIEW, 0.06)?.handedness).toBe("Right");
  });

  it("picks the higher score when the same hand appears twice", () => {
    const r = new HandReader(config.globe);
    const g = r.update([sample("Left", 0.5, 0.3), sample("Left", 0.9, 0.7)], VIDEO, VIEW, 0);
    expect(g!.palm.x).toBeLessThan(VIEW.width * 0.4); // 0.7 -> 거울 0.3
  });

  it("palm maps through videoToScreen mirrored", () => {
    const r = new HandReader(config.globe);
    const g = r.update([sample("Right", 0.9, 0.25)], VIDEO, VIEW, 0)!;
    expect(g.palm.x).toBeGreaterThan(VIEW.width / 2);
    expect(g.palm.x).toBeCloseTo(VIEW.width * 0.75, 0);
  });

  it("depth shrinks as the palm grows", () => {
    const a = new HandReader(config.globe).update([sample("Right", 0.9, 0.5, 0.1)], VIDEO, VIEW, 0)!;
    const b = new HandReader(config.globe).update([sample("Right", 0.9, 0.5, 0.2)], VIDEO, VIEW, 0)!;
    expect(b.depth).toBeCloseTo(a.depth / 2, 5);
  });

  describe("index tip filter", () => {
    const DT = 1 / 30;
    /** 손바닥은 가만히 두고 검지 끝만 dy(정규화) 만큼 옮긴 손 */
    function jitterTip(s: HandSample, dy: number): HandSample {
      const lms = s.landmarks.map((p) => ({ ...p }));
      lms[8] = { ...lms[8], y: lms[8].y + dy };
      return { ...s, landmarks: lms };
    }
    /** 검지 끝이 ±1% 떨리는 가만한 손을 3초 넣고, 자리 잡은 뒤(1초~) 손끝 y 의 폭(px) */
    function tipSpread(globe: typeof config.globe) {
      const r = new HandReader(globe);
      const n = noise(3, 0.01);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < 90; i++) {
        const g = r.update([jitterTip(sample("Right", 0.9, 0.5), n())], VIDEO, VIEW, i * DT)!;
        if (i < 30) continue;
        min = Math.min(min, g.tip.y);
        max = Math.max(max, g.tip.y);
      }
      return max - min;
    }

    it("the tip has its own filter (filter.tip): a lower minCutoff calms a jittering fingertip", () => {
      const calm = { ...config.globe, filter: { ...config.globe.filter, tip: { minCutoff: 0.3, beta: 0, dCutoff: 1 } } };
      const loose = { ...config.globe, filter: { ...config.globe.filter, tip: { minCutoff: 5, beta: 0, dCutoff: 1 } } };
      expect(tipSpread(calm)).toBeLessThan(tipSpread(loose) * 0.5);
    });
  });

  describe("pinch ratio filter", () => {
    const DT = 1 / 30;

    /** ratio(i) 로 n 프레임 핀치 손을 넣고, 핀치가 자리 잡은 뒤 Orbit 배율을 따른다 */
    function pinchRun(ratio: (i: number) => number, n: number) {
      const r = new HandReader(config.globe);
      const ob = new Orbit(config.globe.orbit);
      const zooms: number[] = [];
      let begun = false;
      let first: number | null = null;
      for (let i = 0; i < n; i++) {
        const t = i * DT;
        const g = r.update([sample("Right", 0.9, 0.5, 0.1, ratio(i))], VIDEO, VIEW, t)!;
        if (g.shape !== "pinch") continue;
        first ??= g.pinchRatio;
        if (g.settling) continue;
        if (!begun) {
          ob.beginPinch(g.pinchRatio, t);
          begun = true;
        }
        ob.pinch(g.pinchRatio, t);
        zooms.push(ob.view.zoom);
      }
      return { zooms, first, reader: r };
    }

    it("sample builder makes a pinch with the given ratio", () => {
      const r = new HandReader(config.globe);
      let g = null;
      for (let i = 0; i < 10; i++) g = r.update([sample("Right", 0.9, 0.5, 0.1, 0.5)], VIDEO, VIEW, i * DT);
      expect(g!.shape).toBe("pinch");
      expect(g!.features.pinchRatio).toBeCloseTo(0.5, 9);
    });

    it("±3% ratio noise with a still hand → zoom changes < 1% per frame", () => {
      const n = noise(7, 0.03);
      const { zooms } = pinchRun(() => 0.5 * (1 + n()), 90);
      expect(zooms.length).toBeGreaterThan(60);
      // 필터가 자리 잡은 뒤(0.3초)부터 본다
      const tail = zooms.slice(10);
      let maxStep = 0;
      for (let i = 1; i < tail.length; i++) maxStep = Math.max(maxStep, Math.abs(Math.log(tail[i] / tail[i - 1])));
      expect(maxStep).toBeLessThan(0.01);
      for (const z of tail) expect(Math.abs(Math.log(z))).toBeLessThan(0.03);
    });

    it("a real spread still zooms (×2 over 0.3 s, then hold)", () => {
      const ramp = (i: number) => (i < 15 ? 0.3 : i < 24 ? 0.3 * Math.pow(2, (i - 15) / 9) : 0.6);
      const { zooms } = pinchRun(ramp, 45);
      expect(zooms[zooms.length - 1]).toBeGreaterThan(1.9);
      expect(zooms[zooms.length - 1]).toBeLessThan(2.05);
    });

    it("filter restarts when the shape leaves pinch", () => {
      const r = new HandReader(config.globe);
      for (let i = 0; i < 20; i++) r.update([sample("Right", 0.9, 0.5, 0.1, 0.3)], VIDEO, VIEW, i * DT);
      let t = 20 * DT;
      let off = null;
      for (let i = 0; i < 10; i++, t += DT) off = r.update([sample("Right", 0.9, 0.5)], VIDEO, VIEW, t);
      expect(off!.shape).toBe("open");
      let g = null;
      for (let i = 0; i < 10 && g?.shape !== "pinch"; i++, t += DT) {
        g = r.update([sample("Right", 0.9, 0.5, 0.1, 0.8)], VIDEO, VIEW, t);
      }
      expect(g!.shape).toBe("pinch");
      expect(g!.pinchRatio).toBeCloseTo(0.8, 9);
    });
  });

  it("passes sinceS through: open -> pinch reports when the pinch began to be read", () => {
    const DT = 1 / 30;
    const r = new HandReader(config.globe);
    for (let i = 0; i < 20; i++) r.update([sample("Right", 0.9, 0.5)], VIDEO, VIEW, i * DT);
    const tP = 20 * DT;
    let t = tP;
    let g = r.update([sample("Right", 0.9, 0.5, 0.1, 0.8)], VIDEO, VIEW, t);
    while (!g!.changed) g = r.update([sample("Right", 0.9, 0.5, 0.1, 0.8)], VIDEO, VIEW, (t += DT));
    expect(g!.shape).toBe("pinch");
    expect(t - tP).toBeGreaterThan(0.15);
    expect(g!.sinceS).toBeGreaterThan(tP - 1e-9);
    expect(g!.sinceS).toBeLessThan(tP + 2 * DT);
  });
});
