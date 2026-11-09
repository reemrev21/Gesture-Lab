import type { HandSample } from "@/lib/frame";
import { cursorAnchor } from "@/lib/gesture/features";
import { analyzeFist } from "@/lib/gesture/fist";
import { videoToScreen } from "@/lib/gesture/mapping";
import type { Curls } from "@/lib/gesture/point";
import type { Hand } from "@/lib/gesture/two-hand";
import type { Size, Vec2 } from "@/lib/gesture/types";

/** 손 하나에서 게임이 쓰는 값 */
export interface HandInput {
  handedness: Hand;
  score: number;
  /** 검지 끝, 뷰포트 픽셀(거울), 필터 전 */
  tip: Vec2;
  curls: Curls;
}

/** frame.hands → 손별 입력. 랜드마크가 모자란 손은 버린다 */
export function readHandInputs(hands: readonly HandSample[], video: Size, viewport: Size): HandInput[] {
  const out: HandInput[] = [];
  for (const h of hands) {
    if (h.landmarks.length < 21 || !h.world || h.world.length < 21) continue;
    out.push({
      handedness: h.handedness,
      score: h.score,
      tip: videoToScreen(cursorAnchor(h.landmarks, "indexTip"), video, viewport),
      curls: analyzeFist(h.world).curls,
    });
  }
  return out;
}

/**
 * 손 자리 배정. src/lib/gesture/two-pen.ts 의 비공개 assignSlots 와 같은 규칙이다 (나중에 합칠 수 있게 따로 둔다).
 * 손이 하나만 보이고 직전에 혼자 보이던 자리(soloSlot)가 있으면 그 자리를 이어 간다
 * (한 프레임짜리 좌우 오인식으로 스윙이 끊기지 않도록). 그 밖에는 라벨대로, 같은 손이 둘이면 점수가 높은 쪽 + duplicate.
 */
export function assignSlots<T extends { handedness: Hand; score: number }>(
  inputs: readonly T[],
  soloSlot: Hand | null,
): { picked: Record<Hand, T | null>; duplicate: boolean } {
  const picked: Record<Hand, T | null> = { Left: null, Right: null };
  if (inputs.length === 1 && soloSlot !== null) {
    picked[soloSlot] = inputs[0];
    return { picked, duplicate: false };
  }
  let duplicate = false;
  for (const h of inputs) {
    const cur = picked[h.handedness];
    if (cur) duplicate = true;
    if (!cur || h.score > cur.score) picked[h.handedness] = h;
  }
  return { picked, duplicate };
}
