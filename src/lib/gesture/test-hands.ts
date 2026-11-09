import type { FingerName } from "./fist";
import type { Vec3 } from "./types";

/**
 * 테스트용 합성 worldLandmarks.
 * 손목 원점, 손가락은 +y 방향, 손바닥은 -z 쪽을 향한다. 검지가 -x(엄지 쪽).
 */

/** 관절 굽힘 각도(도). 0 = 쭉 폄 */
export interface FingerPose {
  mcp: number;
  pip: number;
  dip: number;
}

export type ThumbPose = "wrapped" | "side" | "up" | "open";

export const STRAIGHT: FingerPose = { mcp: 0, pip: 0, dip: 0 };
export const CURLED: FingerPose = { mcp: 85, pip: 100, dip: 60 };
/** 갈고리 손: MCP 는 펴고 끝 두 마디만 굽힘 */
export const CLAW: FingerPose = { mcp: 0, pip: 90, dip: 70 };
/** 손가락은 편 채로 MCP 만 90° 꺾음 (오리 손) */
export const FLAT_BENT: FingerPose = { mcp: 90, pip: 0, dip: 0 };

const MCP_X: Record<FingerName, number> = { index: -0.03, middle: -0.01, ring: 0.01, pinky: 0.03 };
const BASE: Record<FingerName, number> = { index: 5, middle: 9, ring: 13, pinky: 17 };
const SEGMENTS = [0.045, 0.025, 0.02] as const;
const DEG = Math.PI / 180;

export function buildHand(
  fingers: Partial<Record<FingerName, FingerPose>> = {},
  thumb: ThumbPose = "wrapped",
): Vec3[] {
  const pts: Vec3[] = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));

  for (const name of Object.keys(MCP_X) as FingerName[]) {
    const pose = fingers[name] ?? STRAIGHT;
    const base = BASE[name];
    let p: Vec3 = { x: MCP_X[name], y: 0.09, z: 0 };
    pts[base] = p;
    let theta = 0;
    [pose.mcp, pose.pip, pose.dip].forEach((bend, i) => {
      theta += bend * DEG;
      p = { x: p.x, y: p.y + SEGMENTS[i] * Math.cos(theta), z: p.z - SEGMENTS[i] * Math.sin(theta) };
      pts[base + 1 + i] = p;
    });
  }

  const cmc = { x: -0.025, y: 0.025, z: -0.01 };
  const mcp = { x: -0.04, y: 0.05, z: -0.015 };
  pts[1] = cmc;
  pts[2] = mcp;
  let tip: Vec3;
  switch (thumb) {
    case "wrapped": {
      const m = pts[10];
      tip = { x: m.x, y: m.y - 0.01, z: m.z - 0.012 };
      break;
    }
    case "side": {
      const ip = pts[6];
      tip = { x: ip.x - 0.015, y: ip.y - 0.012, z: ip.z };
      break;
    }
    case "up":
      tip = { x: mcp.x - 0.065 * 0.6, y: mcp.y + 0.065 * 0.8, z: mcp.z };
      break;
    case "open":
      tip = { x: mcp.x - 0.065 * 0.8, y: mcp.y + 0.065 * 0.6, z: mcp.z };
      break;
  }
  pts[4] = tip;
  pts[3] = { x: (mcp.x + tip.x) / 2, y: (mcp.y + tip.y) / 2, z: (mcp.z + tip.z) / 2 };
  return pts;
}

export const allFingers = (pose: FingerPose): Record<FingerName, FingerPose> => ({
  index: pose,
  middle: pose,
  ring: pose,
  pinky: pose,
});

export const fistHand = (thumb: ThumbPose = "wrapped") => buildHand(allFingers(CURLED), thumb);
export const openHand = () => buildHand({}, "open");

/** 검지만 편 손 (중지·약지·새끼는 접음). 엄지는 판정에서 무시하므로 자세만 바꿔 쓴다 */
export const pointHand = (thumb: ThumbPose = "side") =>
  buildHand({ middle: CURLED, ring: CURLED, pinky: CURLED }, thumb);
