import { config } from "@/lib/config";
import type { OneEuroParams } from "@/lib/gesture/one-euro";
import type { GestureSettings } from "./gestures";
import type { PullCloseSettings } from "./pull-close";

/** 조절판(T)에서 바꾸는 값 전부 */
export interface GallerySettings extends GestureSettings, PullCloseSettings {
  frictionMs: number;
  filter: OneEuroParams;
  /** 정보 패널이 밝아지기까지 편 손 커서가 머무는 시간(ms) */
  panelDwellMs: number;
}

const g = config.gallery;

export const DEFAULT_SETTINGS: GallerySettings = {
  pinch: { ...g.pinch },
  tapMaxMs: g.tapMaxMs,
  tapSlop: g.tapSlop,
  panGain: g.panGain,
  zoomGain: g.zoomGain,
  velocityWindowMs: g.velocityWindowMs,
  minFlingSpeed: g.minFlingSpeed,
  minZoomDistPx: g.minZoomDistPx,
  frictionMs: g.frictionMs,
  filter: { ...g.filter },
  panelDwellMs: g.panelDwellMs,
  pullCloseDistance: g.pullCloseDistance,
  pullCloseSpeed: g.pullCloseSpeed,
};

export const SETTINGS_KEY = "gesture-lab:air-gallery:settings";

function cloneDefaults(): GallerySettings {
  return { ...DEFAULT_SETTINGS, pinch: { ...DEFAULT_SETTINGS.pinch }, filter: { ...DEFAULT_SETTINGS.filter } };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** base 와 같은 모양의 숫자 필드만 받아들인다 (중첩 객체 한 단계 포함) */
function mergeNumbers<T extends object>(base: T, src: unknown): T {
  if (!isObj(src)) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(base)) {
    const s = src[k];
    if (typeof v === "number") {
      if (typeof s === "number" && Number.isFinite(s)) out[k] = s;
    } else if (isObj(v)) {
      out[k] = mergeNumbers(v, s);
    }
  }
  return out as T;
}

export function loadSettings(storage: Pick<Storage, "getItem"> | null): GallerySettings {
  const base = cloneDefaults();
  if (!storage) return base;
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    return mergeNumbers(base, JSON.parse(raw));
  } catch {
    return base;
  }
}

export function saveSettings(storage: Pick<Storage, "setItem"> | null, s: GallerySettings): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // 저장 못 해도 지금 값으로 계속 동작한다
  }
}
