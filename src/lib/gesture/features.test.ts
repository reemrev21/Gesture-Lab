import { describe, expect, it } from "vitest";
import { LM, cursorAnchor, pinchRatio } from "./features";
import type { Vec3 } from "./types";

function hand(overrides: Partial<Record<number, Vec3>>): Vec3[] {
  const pts: Vec3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const [i, p] of Object.entries(overrides)) pts[Number(i)] = p!;
  return pts;
}

describe("pinchRatio", () => {
  const base = { [LM.WRIST]: { x: 0, y: 0, z: 0 }, [LM.MIDDLE_MCP]: { x: 0, y: 0.1, z: 0 } };

  it("손 크기가 달라도 비율은 같다", () => {
    const small = hand({ ...base, [LM.THUMB_TIP]: { x: 0, y: 0.1, z: 0 }, [LM.INDEX_TIP]: { x: 0.05, y: 0.1, z: 0 } });
    const big = hand({
      [LM.WRIST]: { x: 0, y: 0, z: 0 },
      [LM.MIDDLE_MCP]: { x: 0, y: 0.2, z: 0 },
      [LM.THUMB_TIP]: { x: 0, y: 0.2, z: 0 },
      [LM.INDEX_TIP]: { x: 0.1, y: 0.2, z: 0 },
    });
    expect(pinchRatio(small)).toBeCloseTo(0.5);
    expect(pinchRatio(big)).toBeCloseTo(0.5);
  });

  it("손바닥 크기가 0이면 Infinity", () => {
    expect(pinchRatio(hand({}))).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("cursorAnchor", () => {
  it("pinchMid 는 엄지와 검지 끝의 중점", () => {
    const lms = hand({ [LM.THUMB_TIP]: { x: 0.2, y: 0.4, z: 0 }, [LM.INDEX_TIP]: { x: 0.4, y: 0.2, z: 0 } });
    const p = cursorAnchor(lms, "pinchMid");
    expect(p.x).toBeCloseTo(0.3);
    expect(p.y).toBeCloseTo(0.3);
  });

  it("palmCenter 는 손목·검지 MCP·새끼 MCP 의 평균이고 손가락 끝에 영향받지 않는다", () => {
    const lms = hand({
      [LM.WRIST]: { x: 0.5, y: 0.8, z: 0 },
      [LM.INDEX_MCP]: { x: 0.4, y: 0.5, z: 0 },
      [LM.PINKY_MCP]: { x: 0.6, y: 0.5, z: 0 },
      [LM.INDEX_TIP]: { x: 0.1, y: 0.1, z: 0 },
    });
    const p = cursorAnchor(lms, "palmCenter");
    expect(p.x).toBeCloseTo(0.5);
    expect(p.y).toBeCloseTo(0.6);
  });
});
