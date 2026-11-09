import { videoToScreen } from "@/lib/gesture/mapping";
import type { NormRect, Size, Vec2 } from "@/lib/gesture/types";
import type { BeanMode } from "@/lib/rank/types";

/**
 * 콩·그릇 배치.
 *
 * 위치는 `config.activeZone`(거울 화면 기준 정규화 사각형) 안의 비율 좌표(0~1)로 두고
 * 화면 픽셀로 바꾼다. 창 비율이 달라져도 손이 편하게 닿는 범위에 남는다.
 */

export const MODE_RULES: Record<BeanMode, { beans: number; limitMs: number | null }> = {
  time10: { beans: 10, limitMs: null },
  count30: { beans: 40, limitMs: 30_000 },
};

/** activeZone 안 비율 좌표. 더미는 가운데에서 약간 왼쪽, 그릇은 오른쪽(오른손 기준) */
export const STAGE = {
  pile: { x: 0.3, y: 0.5, rx: 0.13, ry: 0.2 },
  bowl: { x: 0.76, y: 0.5 },
};

/** 짧은 변이 이 px 일 때 아래 크기가 그대로 쓰인다 */
const REFERENCE_SHORT_SIDE = 720;
const SIZES = { beanR: 12, grabR: 36, bowlR: 85, rollMin: 25, rollMax: 60 };

export interface Layout {
  /** 뷰포트 px */
  beans: Vec2[];
  /** px */
  bowl: { x: number; y: number; r: number };
  /** px */
  beanR: number;
  /** 집기 반경 px (콩 반지름의 3배). 손끝이 콩에 정확히 닿지 않아도 집히게 넉넉히 */
  grabR: number;
  /** 떨어진 콩이 굴러가는 거리 px */
  roll: { min: number; max: number };
  /** activeZone 의 px 사각형 */
  bounds: { x0: number; y0: number; x1: number; y1: number };
}

/** zone 비율 좌표(거울 화면 기준) → 뷰포트 px */
export function stageToScreen(s: Vec2, zone: NormRect, video: Size, viewport: Size): Vec2 {
  // zone 은 이미 거울 화면 기준이므로 다시 뒤집지 않는다 (커서의 videoToScreen(mirror=true) 와 같은 화면 위치)
  const mirrored = { x: zone.x0 + s.x * (zone.x1 - zone.x0), y: zone.y0 + s.y * (zone.y1 - zone.y0) };
  return videoToScreen(mirrored, video, viewport, false);
}

export function createLayout(
  mode: BeanMode,
  zone: NormRect,
  video: Size,
  viewport: Size,
  rng: () => number = Math.random,
): Layout {
  const unit = Math.min(viewport.width, viewport.height) / REFERENCE_SHORT_SIDE;
  const toScreen = (s: Vec2) => stageToScreen(s, zone, video, viewport);

  const topLeft = toScreen({ x: 0, y: 0 });
  const bottomRight = toScreen({ x: 1, y: 1 });
  const bowlCenter = toScreen(STAGE.bowl);

  const { pile } = STAGE;
  const beans: Vec2[] = Array.from({ length: MODE_RULES[mode].beans }, () => {
    const angle = 2 * Math.PI * rng();
    const radius = Math.sqrt(rng());
    return toScreen({ x: pile.x + radius * pile.rx * Math.cos(angle), y: pile.y + radius * pile.ry * Math.sin(angle) });
  });

  return {
    beans,
    bowl: { x: bowlCenter.x, y: bowlCenter.y, r: SIZES.bowlR * unit },
    beanR: SIZES.beanR * unit,
    grabR: SIZES.grabR * unit,
    roll: { min: SIZES.rollMin * unit, max: SIZES.rollMax * unit },
    bounds: { x0: topLeft.x, y0: topLeft.y, x1: bottomRight.x, y1: bottomRight.y },
  };
}
