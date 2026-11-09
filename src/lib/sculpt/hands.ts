import { LM } from "../gesture/features";
import type { Size, Vec2 } from "../gesture/types";

/**
 * 손 → 물레 입력 (011).
 * 빚기: 두 손 사이 간격이 그 높이의 굵기. 살펴보기: 한 손의 손목 기울기가 카메라 높이.
 */

export type SculptMode = "shape" | "look" | "none" | "duplicate";

/** 두 손이 다 보이면 빚기, 한 손이면 살펴보기. 같은 손 둘은 어느 쪽도 아니다 (안내만) */
export function sculptMode(leftVisible: boolean, rightVisible: boolean, duplicate: boolean): SculptMode {
  if (duplicate) return "duplicate";
  if (leftVisible && rightVisible) return "shape";
  if (leftVisible || rightVisible) return "look";
  return "none";
}

export interface TouchOptions {
  /** 손바닥 중심에서 점토 표면까지의 여유 (월드 단위). 간격의 절반에서 뺀다 */
  inset: number;
  minRadius: number;
  /** 두 손 높이 차가 이보다 크면 빚지 않는다 */
  maxLevel: number;
}

export interface Touch {
  /** 바닥 기준 높이 */
  y: number;
  radius: number;
}

/** 두 손의 월드 좌표(z=0 평면, y 위쪽)와 점토 바닥 높이로 "어느 높이를 얼마나 굵게" 를 만든다. 높이가 안 맞으면 null */
export function touchFrom(a: Vec2, b: Vec2, base: number, o: TouchOptions): Touch | null {
  if (Math.abs(a.y - b.y) > o.maxLevel) return null;
  return {
    y: (a.y + b.y) / 2 - base,
    radius: Math.max(o.minRadius, Math.abs(a.x - b.x) / 2 - o.inset),
  };
}

/**
 * 손목 → 중지 MCP 방향의 기울기 (라디안). 거울 화면 기준으로 손가락이 위를 보면 0, 오른쪽으로 기울면 +.
 * 정규화 좌표는 가로·세로 픽셀 크기가 달라 video 로 보정한다.
 */
export function handRoll(lms: Vec2[], video: Size): number {
  const w = lms[LM.WRIST];
  const m = lms[LM.MIDDLE_MCP];
  const dx = -(m.x - w.x) * video.width;
  const dy = (m.y - w.y) * video.height;
  return Math.atan2(dx, -dy);
}

export interface ElevationOptions {
  /** 이만큼 기울이면 최대 높이 (라디안) */
  rollMax: number;
  /** 카메라 고도 (도) */
  min: number;
  max: number;
}

/** 어느 쪽으로든 기울일수록 카메라가 올라가 작품을 내려다본다 */
export function elevationFromRoll(roll: number, o: ElevationOptions): number {
  const t = Math.min(Math.abs(roll) / o.rollMax, 1);
  return o.min + (o.max - o.min) * t;
}
