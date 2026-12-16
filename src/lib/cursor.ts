import { config } from "./config";
import { cursorAnchor, type CursorAnchor } from "./gesture/features";
import { videoToScreen, zoneToViewport } from "./gesture/mapping";
import type { Size, Vec2 } from "./gesture/types";
import type { Localized } from "./i18n";

/** 실행 중에 고를 수 있는 커서 기준점. 순서가 단축키 1·2·3 이다. */
export const CURSOR_ANCHOR_CHOICES = [
  { anchor: "palmCenter", label: { ko: "손바닥", en: "Palm" } },
  { anchor: "pinchMid", label: { ko: "집게", en: "Pinch" } },
  { anchor: "indexTip", label: { ko: "검지 끝", en: "Index tip" } },
] as const satisfies readonly { anchor: CursorAnchor; label: Localized<string> }[];

/** 손 랜드마크의 기준점을 커서 좌표(뷰포트 픽셀)로 바꾼다. 필터 전 값. */
export function cursorScreenPoint(landmarks: Vec2[], anchor: CursorAnchor, video: Size, viewport: Size): Vec2 {
  const p = cursorAnchor(landmarks, anchor);
  return config.cursorMapping === "video" ? videoToScreen(p, video, viewport) : zoneToViewport(p, config.activeZone, viewport);
}
