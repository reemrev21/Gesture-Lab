import { describe, expect, it } from "vitest";
import { CURSOR_ANCHOR_CHOICES, cursorScreenPoint } from "./cursor";
import { LM, cursorAnchor } from "./gesture/features";
import { videoToScreen } from "./gesture/mapping";

const video = { width: 1280, height: 720 };
const viewport = { width: 1920, height: 1080 };

function hand(): { x: number; y: number }[] {
  const lms = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  lms[LM.WRIST] = { x: 0.5, y: 0.8 };
  lms[LM.INDEX_MCP] = { x: 0.45, y: 0.55 };
  lms[LM.PINKY_MCP] = { x: 0.6, y: 0.55 };
  lms[LM.THUMB_TIP] = { x: 0.35, y: 0.4 };
  lms[LM.INDEX_TIP] = { x: 0.4, y: 0.25 };
  return lms;
}

describe("cursorScreenPoint", () => {
  it("video 매핑에서는 기준점이 화면에 보이는 손 위치와 같다", () => {
    const lms = hand();
    for (const { anchor } of CURSOR_ANCHOR_CHOICES) {
      expect(cursorScreenPoint(lms, anchor, video, viewport)).toEqual(
        videoToScreen(cursorAnchor(lms, anchor), video, viewport),
      );
    }
  });

  it("기준점마다 다른 위치를 준다", () => {
    const lms = hand();
    const points = CURSOR_ANCHOR_CHOICES.map(({ anchor }) => cursorScreenPoint(lms, anchor, video, viewport));
    expect(new Set(points.map((p) => `${p.x},${p.y}`)).size).toBe(points.length);
  });
});
