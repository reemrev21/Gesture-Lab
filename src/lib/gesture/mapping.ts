import type { NormRect, Size, Vec2 } from "./types";

/**
 * 좌표계 정리
 * - MediaPipe 랜드마크: 원본(반전 안 된) 비디오 기준 정규화 좌표 0~1
 * - 화면의 비디오: CSS 로 좌우 반전 + object-fit: cover (가장자리가 잘림)
 */

export interface CoverTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

/** object-fit: cover 로 그려질 때 비디오가 차지하는 화면 영역 */
export function coverTransform(video: Size, viewport: Size): CoverTransform {
  const scale = Math.max(viewport.width / video.width, viewport.height / video.height);
  const width = video.width * scale;
  const height = video.height * scale;
  return {
    scale,
    offsetX: (viewport.width - width) / 2,
    offsetY: (viewport.height - height) / 2,
    width,
    height,
  };
}

/**
 * 랜드마크를 화면에 보이는 비디오 위 픽셀 좌표로 변환한다.
 * 디버그 오버레이(손 뼈대를 영상 위에 겹쳐 그리기)용.
 */
export function videoToScreen(p: Vec2, video: Size, viewport: Size, mirror = true): Vec2 {
  const t = coverTransform(video, viewport);
  const x = mirror ? 1 - p.x : p.x;
  return { x: t.offsetX + x * t.width, y: t.offsetY + p.y * t.height };
}

/**
 * 활성 영역(active zone)을 뷰포트 전체로 늘려서 매핑한다. 커서 위치 계산용.
 * 손이 프레임 끝까지 갈 필요 없이 편한 범위 안에서 화면 전체를 가리킬 수 있게 해 준다.
 * zone 은 거울 화면 기준 좌표.
 */
export function zoneToViewport(p: Vec2, zone: NormRect, viewport: Size, mirror = true): Vec2 {
  const x = mirror ? 1 - p.x : p.x;
  const u = clamp01((x - zone.x0) / (zone.x1 - zone.x0));
  const v = clamp01((p.y - zone.y0) / (zone.y1 - zone.y0));
  return { x: u * viewport.width, y: v * viewport.height };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
